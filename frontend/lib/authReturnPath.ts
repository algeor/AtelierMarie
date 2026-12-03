const RETURN_PATH_ORIGIN = "https://atelier.invalid";

export function isAuthCallbackPath(pathname: string): boolean {
  return /^\/(?:en\/|bg\/)?auth\/callback(?:\/|$)/.test(pathname);
}

export function safeAuthReturnPath(path: string | null): string | null {
  if (
    !path ||
    !path.startsWith("/") ||
    path.startsWith("//") ||
    /[\\\u0000-\u001f\u007f]/.test(path)
  ) {
    return null;
  }

  try {
    const url = new URL(path, RETURN_PATH_ORIGIN);
    const pathname = decodeURIComponent(url.pathname);
    if (url.origin !== RETURN_PATH_ORIGIN || isAuthCallbackPath(pathname)) {
      return null;
    }
    return path;
  } catch {
    return null;
  }
}

export function authAccountFallback(pathname: string): string {
  return /^\/bg(?:\/|$)/.test(pathname) ? "/bg/account" : "/en/account";
}

export function loginReturnPath(
  location: Pick<Location, "pathname" | "search" | "hash">,
  storedPath: string | null,
): string {
  const fallback = authAccountFallback(location.pathname);
  if (isAuthCallbackPath(location.pathname)) {
    return (
      safeAuthReturnPath(storedPath) ??
      safeAuthReturnPath(new URLSearchParams(location.search).get("redirect_to")) ??
      fallback
    );
  }
  return (
    safeAuthReturnPath(location.pathname + location.search + location.hash) ??
    fallback
  );
}

export function callbackReturnPath(
  redirectPath: string | null,
  storedPath: string | null,
  locale: string,
): string {
  return (
    safeAuthReturnPath(redirectPath) ??
    safeAuthReturnPath(storedPath) ??
    authAccountFallback("/" + locale)
  );
}
