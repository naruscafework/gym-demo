import { useRef, useState, type FormEvent } from "react";
import { Navigate, useLocation, useNavigate } from "react-router";
import { Eye, EyeOff, Lock, Moon, Sun } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { clientEnv } from "@/config/env";
import { useAuth } from "@/context/AuthContext";
import { ApiClientError } from "@/lib/api";
import { createMotionContext, gsap, useGSAP } from "@/lib/gsap";
import { useTheme } from "@/theme/ThemeProvider";

type AuthMode = "login" | "register";

interface ValidationIssue {
  location?: string;
  path?: string;
  message: string;
}

export function LoginPage() {
  const containerRef = useRef<HTMLDivElement>(null);
  const { isAuthenticated, status, login, registerMember, error, clearError } = useAuth();
  const { resolvedTheme, setTheme } = useTheme();
  const navigate = useNavigate();
  const location = useLocation();

  const [mode, setMode] = useState<AuthMode>("login");
  const [identifier, setIdentifier] = useState("");
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<string[]>([]);

  const redirectTo =
    (location.state as { from?: { pathname?: string } } | null)?.from?.pathname || "/";

  useGSAP(
    () => {
      const mm = createMotionContext();
      mm.add("(prefers-reduced-motion: no-preference)", () => {
        gsap.from("[data-auth-card]", {
          y: 16,
          autoAlpha: 0,
          duration: 0.45,
          ease: "power3.out",
          clearProps: "transform",
        });
      });
      return () => mm.revert();
    },
    { scope: containerRef },
  );

  if (status === "authenticated" && isAuthenticated) {
    return <Navigate to={redirectTo} replace />;
  }

  function handleModeSwitch(nextMode: AuthMode) {
    setMode(nextMode);
    clearError();
    setFieldErrors([]);
    setPassword("");
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    clearError();
    setFieldErrors([]);
    setSubmitting(true);

    try {
      if (mode === "login") {
        await login({
          identifier: identifier.trim(),
          password,
        });
      } else {
        await registerMember({
          fullName: fullName.trim(),
          phone: phone.trim(),
          ...(email.trim() ? { email: email.trim() } : {}),
          password,
        });
      }
      navigate(redirectTo, { replace: true });
    } catch (err: unknown) {
      if (err instanceof ApiClientError && Array.isArray(err.details)) {
        const messages = (err.details as ValidationIssue[])
          .map((item) => item.message)
          .filter(Boolean);
        if (messages.length > 0) {
          setFieldErrors(messages);
        }
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main
      ref={containerRef}
      className="wg-container flex min-h-dvh flex-col justify-between py-8 sm:py-12"
    >
      <header className="flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <span className="inline-block h-2.5 w-2.5 rounded-xs bg-primary" aria-hidden="true" />
          <span className="font-mono text-xs uppercase tracking-[0.18em] text-foreground">
            {clientEnv.appName}
          </span>
        </div>

        <Button
          variant="secondary"
          size="sm"
          onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
          aria-label={`Switch to ${resolvedTheme === "dark" ? "light" : "dark"} theme`}
        >
          {resolvedTheme === "dark" ? (
            <Sun className="h-4 w-4" aria-hidden="true" />
          ) : (
            <Moon className="h-4 w-4" aria-hidden="true" />
          )}
          <span>{resolvedTheme === "dark" ? "Light" : "Dark"}</span>
        </Button>
      </header>

      <section className="mx-auto my-auto w-full max-w-md py-8">
        <Card data-auth-card className="border-border bg-card">
          <CardHeader className="space-y-2 pb-4">
            <p className="font-mono text-xs uppercase tracking-[0.16em] text-muted-foreground">
              Stage 2 · Access Control
            </p>
            <CardTitle className="text-2xl font-semibold">
              {mode === "login" ? "Sign in to your account" : "Create a member account"}
            </CardTitle>
            <p className="text-sm text-muted-foreground">
              {mode === "login"
                ? "Sign in with your phone number or email address."
                : "Public self-registration creates a Member account."}
            </p>
          </CardHeader>

          <CardContent className="space-y-5">
            <div
              role="tablist"
              aria-label="Authentication mode"
              className="grid grid-cols-2 gap-1 rounded-md border border-border bg-secondary p-1"
            >
              <button
                type="button"
                role="tab"
                aria-selected={mode === "login"}
                onClick={() => handleModeSwitch("login")}
                className={`min-h-10 cursor-pointer rounded-sm text-sm font-medium transition-colors ${
                  mode === "login"
                    ? "bg-card text-foreground"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === "register"}
                onClick={() => handleModeSwitch("register")}
                className={`min-h-10 cursor-pointer rounded-sm text-sm font-medium transition-colors ${
                  mode === "register"
                    ? "bg-card text-foreground"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                Member Sign Up
              </button>
            </div>

            {(error || fieldErrors.length > 0) && (
              <div
                role="alert"
                className="rounded-md border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-foreground"
              >
                {error && <p className="font-medium">{error}</p>}
                {fieldErrors.length > 0 && (
                  <ul className="mt-1 list-disc pl-4 text-xs text-muted-foreground">
                    {fieldErrors.map((msg) => (
                      <li key={msg}>{msg}</li>
                    ))}
                  </ul>
                )}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              {mode === "login" ? (
                <div className="space-y-1.5">
                  <Label htmlFor="auth-identifier">Phone or Email</Label>
                  <Input
                    id="auth-identifier"
                    name="identifier"
                    autoComplete="username"
                    required
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    disabled={submitting}
                  />
                </div>
              ) : (
                <>
                  <div className="space-y-1.5">
                    <Label htmlFor="register-name">Full Name</Label>
                    <Input
                      id="register-name"
                      name="fullName"
                      autoComplete="name"
                      required
                      minLength={2}
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      disabled={submitting}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="register-phone">Phone Number</Label>
                    <Input
                      id="register-phone"
                      name="phone"
                      type="tel"
                      autoComplete="tel"
                      required
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      disabled={submitting}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="register-email">Email (Optional)</Label>
                    <Input
                      id="register-email"
                      name="email"
                      type="email"
                      autoComplete="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      disabled={submitting}
                    />
                  </div>
                </>
              )}

              <div className="space-y-1.5">
                <Label htmlFor="auth-password">Password</Label>
                <div className="relative">
                  <Input
                    id="auth-password"
                    name="password"
                    type={showPassword ? "text" : "password"}
                    autoComplete={mode === "login" ? "current-password" : "new-password"}
                    required
                    minLength={mode === "register" ? 8 : 1}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    disabled={submitting}
                    className="pr-11"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    className="absolute inset-y-0 right-0 flex w-11 cursor-pointer items-center justify-center text-muted-foreground hover:text-foreground"
                  >
                    {showPassword ? (
                      <EyeOff className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <Eye className="h-4 w-4" aria-hidden="true" />
                    )}
                  </button>
                </div>
                {mode === "register" && (
                  <p className="text-xs text-muted-foreground">
                    Use 8+ characters with uppercase, lowercase, number, and symbol.
                  </p>
                )}
              </div>

              <Button type="submit" className="w-full" disabled={submitting}>
                <Lock className="h-4 w-4" aria-hidden="true" />
                <span>
                  {submitting
                    ? "Please wait..."
                    : mode === "login"
                      ? "Sign In"
                      : "Register Member Account"}
                </span>
              </Button>
            </form>
          </CardContent>
        </Card>
      </section>

      <footer className="text-center font-mono text-xs text-muted-foreground">
        Cookie-backed refresh rotation · Memory-only access token
      </footer>
    </main>
  );
}
