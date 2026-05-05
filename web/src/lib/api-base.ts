/** Same-origin API path when Next rewrites proxy to the Go server (dev default). */
export const API_PATH_PREFIX = "/api/v1";

function trimApiUrl(u: string): string {
  return u.replace(/\/$/, "");
}

/** Client + shared: base for fetch / WS. Env = direct to Go; unset = proxied path. */
export function getApiBase(): string {
  const fromEnv = process.env.NEXT_PUBLIC_API_URL?.trim();
  if (fromEnv) return trimApiUrl(fromEnv);
  return API_PATH_PREFIX;
}

/** Sidebar ODBC string on the server (uses request host when proxied). */
export function getPublicApiUrlForDisplay(host: string | null, forwardedProto: string | null): string {
  const fromEnv = process.env.NEXT_PUBLIC_API_URL?.trim();
  if (fromEnv) return trimApiUrl(fromEnv);
  const h = host || "localhost:3001";
  const proto = forwardedProto === "https" ? "https" : "http";
  return `${proto}://${h}${API_PATH_PREFIX}`;
}
