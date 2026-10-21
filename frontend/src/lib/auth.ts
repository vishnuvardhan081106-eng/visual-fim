import { createAuthClient } from "@neondatabase/auth";
import { BetterAuthReactAdapter } from "@neondatabase/auth/react/adapters";

const configuredAuthUrl = import.meta.env.VITE_NEON_AUTH_URL as string | undefined;

// Keep the module buildable when a fresh clone has not created frontend/.env
// yet. The auth screen explains the missing configuration at runtime.
export const NEON_AUTH_URL = configuredAuthUrl ?? "https://auth-not-configured.invalid";
export const isAuthConfigured = Boolean(configuredAuthUrl);

export const authClient = createAuthClient(NEON_AUTH_URL, {
  adapter: BetterAuthReactAdapter(),
});

export async function getAuthToken(): Promise<string> {
  if (!isAuthConfigured) {
    throw new Error("VITE_NEON_AUTH_URL is not configured.");
  }
  // The beta SDK's token helper can resolve to the session payload in some
  // client/Better Auth version combinations. Call the managed JWT endpoint
  // directly so the browser always receives the bearer token required by the
  // FastAPI service. The auth session cookie is sent cross-origin explicitly.
  const tokenUrl = `${NEON_AUTH_URL.replace(/\/+$/, "")}/token`;
  const response = await fetch(tokenUrl, {
    method: "GET",
    credentials: "include",
    headers: { Accept: "application/json" },
  });
  const result = (await response.json().catch(() => ({}))) as {
    token?: string;
    message?: string;
    code?: string;
  };
  if (!response.ok || !result.token) {
    const details = [result.code, response.status, result.message].filter(Boolean).join(" — ");
    throw new Error(details || "Your session has expired. Please sign in again.");
  }
  return result.token;
}
