"""Auth endpoints — Google OAuth login, callback, profile, logout."""

import uuid
from datetime import UTC, datetime, timedelta
from typing import Annotated
from urllib.parse import urlencode

import structlog
from fastapi import APIRouter, Depends, Query, Request
from fastapi.responses import JSONResponse, RedirectResponse, Response

from app.config import get_settings
from app.database import get_db, lock_session_for_write
from app.dependencies.auth import get_current_user
from app.dependencies.session import require_session
from app.middleware.session import rotate_session_in_transaction
from app.models.users import UserResponse
from app.responses import error_response
from app.services import auth_service

logger = structlog.get_logger(__name__)

router = APIRouter()

_CANONICAL_DT_FMT = "%Y-%m-%d %H:%M:%S"


@router.get("/login", summary="Start Google OAuth login")
async def login(
    request: Request,
    session_id: Annotated[str, Depends(require_session)],
    redirect_to: str = Query(default="/"),
) -> Response:
    """Initiate Google OAuth login flow.

    Builds a signed state JWT (PKCE + session binding) and redirects
    the user to Google's authorization endpoint.
    """
    settings = get_settings()

    if not settings.google_client_id or not settings.google_redirect_uri:
        return error_response(503, "AUTH_NOT_CONFIGURED", "Google OAuth is not configured")

    validated_path = auth_service.validate_redirect_path(redirect_to)
    auth_url = auth_service.build_google_auth_url(session_id, return_to=validated_path)
    return RedirectResponse(url=auth_url, status_code=302)


@router.get("/callback", summary="Google OAuth callback")
async def callback(
    request: Request,
    session_id: Annotated[str, Depends(require_session)],
    code: str | None = Query(default=None),
    state: str | None = Query(default=None),
    error: str | None = Query(default=None),
) -> Response:
    """Handle Google OAuth callback.

    Validates state, exchanges code for tokens, verifies the ID token,
    upserts the user, links the session, and redirects to the frontend.
    """
    settings = get_settings()
    frontend_base = settings.frontend_url

    if error:
        logger.info("OAuth callback returned error %s for session %s", error, session_id[:8])
        frontend_error = "oauth_cancelled" if error == "access_denied" else "oauth_error"
        return RedirectResponse(
            f"{frontend_base}/auth/callback?error={frontend_error}", status_code=302
        )

    if not code or not state:
        return RedirectResponse(
            f"{frontend_base}/auth/callback?error=oauth_missing_params", status_code=302
        )

    try:
        # Validate state (CSRF + session binding)
        state_claims = auth_service.validate_state(state, session_id)
        code_verifier = state_claims["code_verifier"]
        return_to = auth_service.validate_redirect_path(state_claims.get("return_to"))

        # Exchange code for tokens
        id_token = await auth_service.exchange_code_for_tokens(code, code_verifier)

        # Verify Google ID token (signature, aud, iss, email_verified)
        google_claims = await auth_service.verify_google_id_token(id_token)

        # Upsert user, rotate the anonymous session, and backfill anonymous orders.
        with get_db() as conn:
            lock_session_for_write(conn, session_id)
            user = auth_service.upsert_user(
                conn,
                google_claims["sub"],
                google_claims["email"],
                google_claims.get("name"),
                google_claims.get("picture"),
            )
            new_session_id = rotate_session_in_transaction(conn, session_id, user.id)
            # Backfill anonymous orders to this user
            conn.execute(
                "UPDATE orders SET user_id = %s WHERE session_id = %s AND user_id IS NULL",
                (user.id, session_id),
            )
        request.state.session_id = new_session_id

        # Create JWT for cookie
        jwt_token = auth_service.create_jwt(user, new_session_id)

        # Redirect to frontend callback handler
        callback_query = urlencode({"success": "true", "redirect_to": return_to})
        redirect_url = f"{frontend_base}/auth/callback?{callback_query}"
        response = RedirectResponse(url=redirect_url, status_code=302)

        # Set JWT as HttpOnly cookie
        response.set_cookie(
            key=settings.jwt_cookie_name,
            value=jwt_token,
            max_age=settings.jwt_expiry_hours * 3600,
            httponly=True,
            secure=settings.session_cookie_secure and settings.environment != "development",
            samesite="lax",
            path="/",
        )
        response.set_cookie(
            key=settings.session_cookie_name,
            value=new_session_id,
            max_age=settings.session_max_age,
            httponly=True,
            secure=settings.session_cookie_secure and settings.environment != "development",
            samesite="lax",
        )
        response.headers["X-Session-Rotated"] = "true"
        return response

    except auth_service.InvalidStateError:
        logger.warning("OAuth callback: invalid state from session %s", session_id[:8])
        return error_response(400, "invalid_state", "Invalid OAuth state")

    except auth_service.TokenExchangeError:
        logger.error("OAuth callback: token exchange failed for session %s", session_id[:8])
        return error_response(400, "token_exchange_failed", "Token exchange failed")

    except auth_service.EmailNotVerifiedError:
        return error_response(400, "email_not_verified", "Email is not verified")

    except auth_service.AuthServiceUnavailableError:
        logger.error("OAuth callback: auth service unavailable (JWKS fetch failed)")
        return error_response(
            503,
            "authentication_service_unavailable",
            "Authentication service unavailable",
        )

    except Exception:
        logger.exception("OAuth callback: unexpected error")
        return RedirectResponse(
            f"{frontend_base}/auth/callback?error=internal_error", status_code=302
        )


@router.get(
    "/me",
    summary="Get current authenticated user",
    response_model=None,
    responses={
        200: {"model": UserResponse, "description": "Authenticated user profile"},
        204: {"description": "No authenticated user cookie is present"},
        401: {"description": "Authentication cookie is present but invalid"},
    },
)
async def get_me(
    request: Request,
    session_id: Annotated[str, Depends(require_session)],
    current_user: Annotated[UserResponse | None, Depends(get_current_user)],
) -> Response:
    """Get the current authenticated user's profile.

    Reads the JWT cookie, validates it, and confirms the session still
    belongs to that user in the database.
    """
    jwt_cookie_name = get_settings().jwt_cookie_name
    if request.cookies.get(jwt_cookie_name) is None:
        return Response(status_code=204)

    if current_user is None:
        return error_response(401, "NOT_AUTHENTICATED", "User not found")

    return JSONResponse(status_code=200, content=current_user.model_dump())


@router.post("/logout", summary="Log out and rotate session")
async def logout(
    request: Request,
    session_id: Annotated[str, Depends(require_session)],
) -> JSONResponse:
    """Log out the current user.

    Unlinks the session from the user, creates a fresh anonymous session,
    and clears the JWT cookie. Cart items stay with the old session
    (intentionally not transferred on logout).
    """
    settings = get_settings()

    session_is_new = bool(getattr(request.state, "session_is_new", False))
    preferred_locale = getattr(request.state, "preferred_locale", "en")

    # Middleware-created sessions have no meaningful prior identity to rotate.
    if session_is_new:
        has_existing_session = False
        new_session_id = session_id
    else:
        has_existing_session = True

    with get_db() as conn:
        if not session_is_new:
            row = conn.execute(
                "SELECT user_id, preferred_locale FROM sessions WHERE id = %s", (session_id,)
            ).fetchone()
            has_existing_session = row is not None
            if row and row["preferred_locale"]:
                preferred_locale = row["preferred_locale"]

        if has_existing_session and not session_is_new:
            # Unlink user from the old session and create a fresh session.
            conn.execute("UPDATE sessions SET user_id = NULL WHERE id = %s", (session_id,))

            new_session_id = str(uuid.uuid4())
            now = datetime.now(UTC)
            expires_at = now + timedelta(seconds=settings.session_max_age)
            conn.execute(
                "INSERT INTO sessions (id, created_at, expires_at, preferred_locale) "
                "VALUES (%s, %s, %s, %s)",
                (
                    new_session_id,
                    now.strftime(_CANONICAL_DT_FMT),
                    expires_at.strftime(_CANONICAL_DT_FMT),
                    preferred_locale,
                ),
            )

    response = JSONResponse(status_code=200, content={"message": "Logged out"})

    # Clear JWT cookie
    response.delete_cookie(
        key=settings.jwt_cookie_name,
        httponly=True,
        secure=settings.session_cookie_secure and settings.environment != "development",
        samesite="lax",
        path="/",
    )

    # Set new session cookie if rotated
    if has_existing_session and not session_is_new:
        response.set_cookie(
            key=settings.session_cookie_name,
            value=new_session_id,
            max_age=settings.session_max_age,
            httponly=True,
            secure=settings.session_cookie_secure and settings.environment != "development",
            samesite="lax",
        )
        response.headers["X-Session-Rotated"] = "true"

    return response
