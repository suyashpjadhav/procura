"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { authClient } from "@/lib/auth-client";
import {
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
} from "@/lib/password-rules";

interface SignupFieldErrors {
  name?: string;
  email?: string;
  password?: string;
  emailAlreadyExists?: boolean;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function LoginClient({
  initialMode = "signin",
}: {
  initialMode?: "signin" | "signup";
}) {
  const router = useRouter();
  const [mode, setMode] = useState<"signin" | "signup">(initialMode);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<SignupFieldErrors>({});
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setShowPassword(false);
    setError(null);
    setFieldErrors({});

    if (mode === "signup") {
      const nextErrors: SignupFieldErrors = {};
      if (!name.trim()) {
        nextErrors.name = "Enter your name.";
      }
      if (!EMAIL_PATTERN.test(email.trim())) {
        nextErrors.email = "Enter a valid email address.";
      }
      if (password.length < PASSWORD_MIN_LENGTH) {
        nextErrors.password = `Use at least ${PASSWORD_MIN_LENGTH} characters.`;
      } else if (password.length > PASSWORD_MAX_LENGTH) {
        nextErrors.password = `Use ${PASSWORD_MAX_LENGTH} characters or fewer.`;
      }

      if (Object.keys(nextErrors).length > 0) {
        setFieldErrors(nextErrors);
        return;
      }
    }

    setSubmitting(true);

    try {
      if (mode === "signin") {
        const result = await authClient.signIn.email({
          email,
          password,
        });
        if (result.error) {
          if (result.error.status === 401) {
            setError("Check your email and password.");
          } else if (result.error.status === 429) {
            setError("Too many attempts. Try again in 15 minutes.");
          } else {
            setError("Something went wrong on our side. Try again in a moment.");
          }
          return;
        }
      } else {
        const result = await authClient.signUp.email({
          name,
          email,
          password,
        });
        if (result.error) {
          const code = result.error.code;
          if (
            code === "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL" ||
            code === "USER_ALREADY_EXISTS"
          ) {
            setFieldErrors({
              email: "This email already has an account.",
              emailAlreadyExists: true,
            });
          } else if (code === "PASSWORD_TOO_SHORT") {
            setFieldErrors({
              password: `Use at least ${PASSWORD_MIN_LENGTH} characters.`,
            });
          } else if (code === "PASSWORD_TOO_LONG") {
            setFieldErrors({
              password: `Use ${PASSWORD_MAX_LENGTH} characters or fewer.`,
            });
          } else if (code === "VALIDATION_ERROR") {
            setError("Check your name and email address.");
          } else if (result.error.status === 429) {
            setError("Too many attempts. Try again in 15 minutes.");
          } else {
            setError("Something went wrong on our side. Try again in a moment.");
          }
          return;
        }
      }

      router.push("/app");
      router.refresh();
    } catch {
      setError("Something went wrong on our side. Try again in a moment.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="min-h-screen bg-[var(--bg)] px-5 py-12 text-[var(--ink)] md:px-10">
      <div className="mx-auto max-w-[400px]">
        <Link href="/" className="mb-10 inline-flex items-center gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo.svg" alt="Procura" width={32} height={32} />
          <span className="text-[20px] font-semibold tracking-tight">
            Procura
          </span>
        </Link>

        <h1 className="mb-2 text-[32px] font-semibold leading-tight tracking-tight">
          {mode === "signin" ? "Sign in" : "Create account"}
        </h1>
        <p className="mb-8 text-[16px] text-[var(--soft)]">
          {mode === "signin"
            ? "Sign in to view and manage your quote requests."
            : "Create a workspace to start collecting vendor quotes."}
        </p>

        <form
          onSubmit={handleSubmit}
          noValidate={mode === "signup"}
          className="space-y-5"
        >
          {mode === "signup" && (
            <div>
              <label
                htmlFor="name"
                className="mb-1.5 block text-[14px] font-medium text-[var(--ink)]"
              >
                Name
              </label>
              <input
                id="name"
                name="name"
                type="text"
                required
                autoComplete="name"
                aria-invalid={Boolean(fieldErrors.name)}
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  if (fieldErrors.name) {
                    setFieldErrors((prev) => ({ ...prev, name: undefined }));
                  }
                }}
                className={`h-[44px] w-full rounded-[6px] border bg-[var(--bg)] px-3 text-[16px] text-[var(--ink)] focus:outline-2 focus:outline-offset-2 focus:outline-[var(--brand)] ${
                  fieldErrors.name
                    ? "border-[var(--error)]"
                    : "border-[var(--control)]"
                }`}
              />
              {fieldErrors.name && (
                <p
                  role="alert"
                  className="mt-1.5 text-[14px] font-medium text-[var(--error)]"
                >
                  {fieldErrors.name}
                </p>
              )}
            </div>
          )}

          <div>
            <label
              htmlFor="email"
              className="mb-1.5 block text-[14px] font-medium text-[var(--ink)]"
            >
              Email
            </label>
            <input
              id="email"
              name="email"
              type="email"
              required
              autoComplete="email"
              aria-invalid={Boolean(fieldErrors.email)}
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                if (fieldErrors.email || fieldErrors.emailAlreadyExists) {
                  setFieldErrors((prev) => ({
                    ...prev,
                    email: undefined,
                    emailAlreadyExists: false,
                  }));
                }
              }}
              className={`h-[44px] w-full rounded-[6px] border bg-[var(--bg)] px-3 text-[16px] text-[var(--ink)] focus:outline-2 focus:outline-offset-2 focus:outline-[var(--brand)] ${
                fieldErrors.email
                  ? "border-[var(--error)]"
                  : "border-[var(--control)]"
              }`}
            />
            {fieldErrors.email && (
              <p
                role="alert"
                className="mt-1.5 text-[14px] font-medium text-[var(--error)]"
              >
                {fieldErrors.email}
                {fieldErrors.emailAlreadyExists && (
                  <>
                    {" "}
                    <button
                      type="button"
                      onClick={() => {
                        setMode("signin");
                        setShowPassword(false);
                        setError(null);
                        setFieldErrors({});
                      }}
                      className="font-medium text-[var(--brand)] underline focus:outline-2 focus:outline-offset-2 focus:outline-[var(--brand)]"
                    >
                      Sign in instead
                    </button>
                  </>
                )}
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="password"
              className="mb-1.5 block text-[14px] font-medium text-[var(--ink)]"
            >
              Password
            </label>
            <div className="relative">
              <input
                id="password"
                name="password"
                type={showPassword ? "text" : "password"}
                required
                minLength={PASSWORD_MIN_LENGTH}
                maxLength={
                  mode === "signup" ? PASSWORD_MAX_LENGTH : undefined
                }
                autoComplete={
                  mode === "signin" ? "current-password" : "new-password"
                }
                aria-invalid={Boolean(fieldErrors.password)}
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (fieldErrors.password) {
                    setFieldErrors((prev) => ({
                      ...prev,
                      password: undefined,
                    }));
                  }
                }}
                className={`h-[44px] w-full rounded-[6px] border bg-[var(--bg)] pl-3 pr-12 text-[16px] text-[var(--ink)] focus:outline-2 focus:outline-offset-2 focus:outline-[var(--brand)] ${
                  fieldErrors.password
                    ? "border-[var(--error)]"
                    : "border-[var(--control)]"
                }`}
              />
              <button
                type="button"
                aria-label={showPassword ? "Hide password" : "Show password"}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => setShowPassword((prev) => !prev)}
                className="absolute top-0 right-0 flex h-[44px] w-[44px] items-center justify-center rounded-[6px] text-[var(--soft)] hover:text-[var(--ink)] focus:outline-2 focus:outline-offset-2 focus:outline-[var(--brand)]"
              >
                {showPassword ? (
                  <svg
                    width="20"
                    height="20"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.75"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="M10.733 5.076a10.744 10.744 0 0 1 11.205 6.575 1 1 0 0 1 0 .696 10.747 10.747 0 0 1-1.444 2.49" />
                    <path d="M14.084 14.158a3 3 0 0 1-4.242-4.242" />
                    <path d="M17.479 17.499a10.75 10.75 0 0 1-15.417-5.151 1 1 0 0 1 0-.696 10.75 10.75 0 0 1 4.446-5.143" />
                    <path d="m2 2 20 20" />
                  </svg>
                ) : (
                  <svg
                    width="20"
                    height="20"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.75"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0" />
                    <circle cx="12" cy="12" r="3" />
                  </svg>
                )}
              </button>
            </div>
            {mode === "signup" && (
              <p
                className={`mt-1.5 flex items-center gap-1.5 text-[14px] ${
                  password.length >= PASSWORD_MIN_LENGTH
                    ? "font-medium text-[var(--best-text)]"
                    : "text-[var(--muted)]"
                }`}
              >
                {password.length >= PASSWORD_MIN_LENGTH && (
                  <svg
                    width="16"
                    height="16"
                    viewBox="0 0 16 16"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="M3.5 8.5 6.5 11.5 12.5 4.5" />
                  </svg>
                )}
                At least {PASSWORD_MIN_LENGTH} characters
              </p>
            )}
            {fieldErrors.password && (
              <p
                role="alert"
                className="mt-1.5 text-[14px] font-medium text-[var(--error)]"
              >
                {fieldErrors.password}
              </p>
            )}
          </div>

          {error && (
            <p
              role="alert"
              className="text-[14px] font-medium text-[var(--error)]"
            >
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="h-[44px] w-full rounded-[6px] bg-[var(--brand)] px-4 text-[16px] font-medium text-white transition-opacity hover:opacity-95 disabled:opacity-60 focus:outline-2 focus:outline-offset-2 focus:outline-[var(--brand)]"
          >
            {submitting
              ? mode === "signin"
                ? "Signing in..."
                : "Creating account..."
              : mode === "signin"
                ? "Sign in"
                : "Create account"}
          </button>
        </form>

        <div className="mt-6 border-t border-[var(--line)] pt-5 text-[14px] text-[var(--soft)]">
          {mode === "signin" ? (
            <>
              New to Procura?{" "}
              <button
                type="button"
                onClick={() => {
                  setMode("signup");
                  setShowPassword(false);
                  setError(null);
                  setFieldErrors({});
                }}
                className="font-medium text-[var(--brand)] underline focus:outline-2 focus:outline-offset-2 focus:outline-[var(--brand)]"
              >
                Create an account
              </button>
            </>
          ) : (
            <>
              Already have an account?{" "}
              <button
                type="button"
                onClick={() => {
                  setMode("signin");
                  setShowPassword(false);
                  setError(null);
                  setFieldErrors({});
                }}
                className="font-medium text-[var(--brand)] underline focus:outline-2 focus:outline-offset-2 focus:outline-[var(--brand)]"
              >
                Sign in
              </button>
            </>
          )}
        </div>
      </div>
    </main>
  );
}
