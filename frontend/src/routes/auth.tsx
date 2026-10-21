import { useState, type FormEvent } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { Fingerprint, Loader2 } from "lucide-react";

import { authClient, isAuthConfigured } from "@/lib/auth";

export const Route = createFileRoute("/auth")({
  head: () => ({
    meta: [
      { title: "Sign in — Visual FIM" },
      { name: "description", content: "Secure access to the Visual FIM workspace." },
    ],
  }),
  component: AuthPage,
});

function AuthPage() {
  const navigate = useNavigate();
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setPending(true);
    try {
      const result =
        mode === "signin"
          ? await authClient.signIn.email({ email, password })
          : await authClient.signUp.email({ name: name.trim(), email, password });

      if (result.error) {
        throw new Error(result.error.message || "Authentication failed.");
      }
      await navigate({ to: "/dashboard", replace: true });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Authentication failed.");
    } finally {
      setPending(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-background px-4 py-10">
      <section className="w-full max-w-md rounded-[1.7rem] border border-popover/70 bg-popover/70 p-6 shadow-shell backdrop-blur-sm sm:p-9">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-blue-61 to-mint-14 text-blue-4">
            <Fingerprint className="h-5 w-5" />
          </span>
          <div>
            <p className="serif text-2xl text-ink-5">Visual FIM</p>
            <p className="mono text-[9px] uppercase tracking-[0.18em] text-blue-41">
              Secure workspace
            </p>
          </div>
        </div>

        <div className="mt-10">
          <p className="eyebrow">{mode === "signin" ? "Welcome back" : "Create access"}</p>
          <h1 className="serif mt-2 text-4xl text-ink-6">
            {mode === "signin" ? "Sign in to Visual FIM." : "Protect your workspace."}
          </h1>
          <p className="mt-3 text-sm leading-6 text-blue-32">
            {mode === "signin"
              ? "Use your Neon Auth account to continue to the integrity monitoring console."
              : "Create an account to access the protected integrity monitoring console."}
          </p>
        </div>

        {!isAuthConfigured ? (
          <div className="mt-7 rounded-xl border border-rose-5/30 bg-rose-2/20 p-4 text-sm text-rose-8">
            Neon Auth is not configured for this frontend. Set VITE_NEON_AUTH_URL in frontend/.env,
            then restart the dev server.
          </div>
        ) : (
          <form className="mt-7 space-y-4" onSubmit={submit}>
            {mode === "signup" && (
              <label className="block text-xs font-semibold text-blue-19">
                Name
                <input
                  required
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  className="mt-2 w-full rounded-xl border border-blue-62 bg-background/60 px-3 py-3 text-sm text-ink-6 outline-none ring-blue-10 transition focus:ring-2"
                  autoComplete="name"
                />
              </label>
            )}
            <label className="block text-xs font-semibold text-blue-19">
              Email
              <input
                required
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                className="mt-2 w-full rounded-xl border border-blue-62 bg-background/60 px-3 py-3 text-sm text-ink-6 outline-none ring-blue-10 transition focus:ring-2"
                autoComplete="email"
              />
            </label>
            <label className="block text-xs font-semibold text-blue-19">
              Password
              <input
                required
                minLength={8}
                type="password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                className="mt-2 w-full rounded-xl border border-blue-62 bg-background/60 px-3 py-3 text-sm text-ink-6 outline-none ring-blue-10 transition focus:ring-2"
                autoComplete={mode === "signin" ? "current-password" : "new-password"}
              />
            </label>
            {error && (
              <p role="alert" className="rounded-xl bg-rose-2/30 px-3 py-3 text-sm text-rose-8">
                {error}
              </p>
            )}
            <button
              type="submit"
              disabled={pending}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-blue-10 px-4 py-3 text-sm font-semibold text-primary-foreground transition hover:bg-blue-11 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {pending && <Loader2 className="h-4 w-4 animate-spin" />}
              {mode === "signin" ? "Sign in" : "Create account"}
            </button>
          </form>
        )}

        {isAuthConfigured && (
          <button
            type="button"
            onClick={() => {
              setMode((current) => (current === "signin" ? "signup" : "signin"));
              setError(null);
            }}
            className="mt-6 w-full text-center text-xs font-semibold text-blue-12 hover:underline"
          >
            {mode === "signin" ? "Need an account? Create one" : "Already have an account? Sign in"}
          </button>
        )}
      </section>
    </main>
  );
}
