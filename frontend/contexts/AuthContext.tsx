"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useReducer,
  useRef,
} from "react";
import type { UserResponse } from "@/lib/types";
import { getCurrentUser, logout as apiLogout } from "@/lib/api";
import { loginReturnPath } from "@/lib/authReturnPath";
import enMessages from "@/messages/en.json";
import bgMessages from "@/messages/bg.json";

// --- State ---

interface AuthState {
  user: UserResponse | null;
  isLoading: boolean;
  error: string | null;
  isLoggingOut: boolean;
  logoutError: string | null;
}

const INITIAL_STATE: AuthState = {
  user: null,
  isLoading: true,
  error: null,
  isLoggingOut: false,
  logoutError: null,
};

// --- Actions ---

type AuthAction =
  | { type: "HYDRATE_START" }
  | { type: "HYDRATE_SUCCESS"; user: UserResponse }
  | { type: "HYDRATE_FAILURE"; error: string }
  | { type: "LOGIN_COMPLETE"; user: UserResponse }
  | { type: "LOGOUT_START" }
  | { type: "LOGOUT_SUCCESS" }
  | { type: "LOGOUT_FAILURE"; error: string }
  | { type: "SESSION_REFRESH"; user: UserResponse | null }
  | { type: "CLEAR_ERROR" };

// --- Reducer ---

function authReducer(state: AuthState, action: AuthAction): AuthState {
  switch (action.type) {
    case "HYDRATE_START":
      return { ...state, isLoading: true, error: null };

    case "HYDRATE_SUCCESS":
      return { ...state, user: action.user, isLoading: false, error: null };

    case "HYDRATE_FAILURE":
      return { ...state, user: null, isLoading: false, error: action.error };

    case "LOGIN_COMPLETE":
      return { ...INITIAL_STATE, user: action.user, isLoading: false };

    case "LOGOUT_START":
      return { ...state, isLoggingOut: true, logoutError: null };

    case "LOGOUT_SUCCESS":
      return { ...INITIAL_STATE, isLoading: false };

    case "LOGOUT_FAILURE":
      return { ...state, isLoggingOut: false, logoutError: action.error };

    case "SESSION_REFRESH":
      return { ...state, user: action.user };

    case "CLEAR_ERROR":
      return { ...state, error: null };

    default:
      return state;
  }
}

// --- Context ---

interface AuthContextValue {
  user: UserResponse | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  error: string | null;
  isLoggingOut: boolean;
  logoutError: string | null;
  login: () => void;
  logout: () => Promise<boolean>;
  loginComplete: (user: UserResponse) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

// --- Provider ---

const API_URL =
  process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

function getAuthCheckFailedMessage(): string {
  if (typeof window !== "undefined" && window.location.pathname.startsWith("/bg")) {
    return bgMessages.auth.authCheckFailed;
  }
  return enMessages.auth.authCheckFailed;
}

function getLogoutFailedMessage(): string {
  if (typeof window !== "undefined" && /^\/bg(?:\/|$)/.test(window.location.pathname)) {
    return bgMessages.auth.logoutFailed;
  }
  return enMessages.auth.logoutFailed;
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [state, dispatch] = useReducer(authReducer, INITIAL_STATE);
  const errorTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const requestVersionRef = useRef(0);
  const logoutRequestRef = useRef<Promise<boolean> | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      requestVersionRef.current += 1;
    };
  }, []);

  // Auto-clear error after 5 seconds
  useEffect(() => {
    if (state.error) {
      if (errorTimerRef.current) {
        clearTimeout(errorTimerRef.current);
      }
      errorTimerRef.current = setTimeout(() => {
        dispatch({ type: "CLEAR_ERROR" });
        errorTimerRef.current = null;
      }, 5000);
    }
    return () => {
      if (errorTimerRef.current) {
        clearTimeout(errorTimerRef.current);
        errorTimerRef.current = null;
      }
    };
  }, [state.error]);

  // Hydrate on mount
  useEffect(() => {
    let cancelled = false;

    async function hydrate() {
      const version = ++requestVersionRef.current;
      dispatch({ type: "HYDRATE_START" });
      try {
        const user = await getCurrentUser();
        if (!cancelled && version === requestVersionRef.current) {
          if (user) {
            dispatch({ type: "HYDRATE_SUCCESS", user });
          } else {
            dispatch({ type: "HYDRATE_FAILURE", error: "" });
          }
        }
      } catch {
        if (!cancelled && version === requestVersionRef.current) {
          dispatch({
            type: "HYDRATE_FAILURE",
            error: getAuthCheckFailedMessage(),
          });
        }
      }
    }

    hydrate();
    return () => {
      cancelled = true;
    };
  }, []);

  // Listen for session-rotated events to re-fetch auth state
  useEffect(() => {
    async function handleSessionRotated() {
      // The logout response owns its result; an event must not invalidate it early.
      if (logoutRequestRef.current || state.isLoading) return;
      const version = ++requestVersionRef.current;
      try {
        const user = await getCurrentUser();
        if (mountedRef.current && version === requestVersionRef.current) {
          dispatch({ type: "SESSION_REFRESH", user });
        }
      } catch {
        // A failed check does not establish that an existing session is anonymous.
      }
    }

    window.addEventListener("session-rotated", handleSessionRotated);
    return () => {
      window.removeEventListener("session-rotated", handleSessionRotated);
    };
  }, [state.isLoading]);

  const login = useCallback(() => {
    const validatedPath = loginReturnPath(
      window.location,
      sessionStorage.getItem("auth_redirect_to"),
    );
    sessionStorage.setItem("auth_redirect_to", validatedPath);
    window.location.href = `${API_URL}/v1/auth/login?redirect_to=${encodeURIComponent(validatedPath)}`;
  }, []);

  const logout = useCallback((): Promise<boolean> => {
    if (logoutRequestRef.current) return logoutRequestRef.current;
    const version = ++requestVersionRef.current;
    dispatch({ type: "LOGOUT_START" });
    const request = (async () => {
      try {
        await apiLogout();
        if (!mountedRef.current || version !== requestVersionRef.current) {
          return false;
        }
        dispatch({ type: "LOGOUT_SUCCESS" });
        return true;
      } catch {
        if (mountedRef.current && version === requestVersionRef.current) {
          dispatch({ type: "LOGOUT_FAILURE", error: getLogoutFailedMessage() });
        }
        return false;
      }
    })();
    logoutRequestRef.current = request;
    void request.finally(() => {
      if (logoutRequestRef.current === request) logoutRequestRef.current = null;
    });
    return request;
  }, []);

  const loginComplete = useCallback((user: UserResponse) => {
    requestVersionRef.current += 1;
    dispatch({ type: "LOGIN_COMPLETE", user });
  }, []);

  const value: AuthContextValue = {
    user: state.user,
    isLoading: state.isLoading,
    isAuthenticated: state.user !== null,
    error: state.error,
    isLoggingOut: state.isLoggingOut,
    logoutError: state.logoutError,
    login,
    logout,
    loginComplete,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

// --- Hook ---

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (context === null) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
}
