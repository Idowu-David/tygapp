// src/app/join/page.tsx
"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { apiRequest, ApiError } from "@/lib/apiClient";
import { useUser } from "@/context/UserContext";

type Step = "profile" | "promise";

// Matches the server's rule for new passwords.
const MIN_PASSWORD = 8;
type AgeGroup = "U18" | "18+";

export default function JoinPage() {
  const router = useRouter();
  const { setUser } = useUser();
  const [step, setStep] = useState<Step>("profile");

  // profile fields
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [joinCode, setJoinCode] = useState("");
  const [ageGroup, setAgeGroup] = useState<AgeGroup>("18+");
  const [guardianName, setGuardianName] = useState("");
  const [guardianContact, setGuardianContact] = useState("");
  const [guardianConfirmed, setGuardianConfirmed] = useState(false);

  // promise step
  const [promiseAgreed, setPromiseAgreed] = useState(false);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isUnder18 = ageGroup === "U18";

  const passwordShort = Math.max(0, MIN_PASSWORD - password.length);

  // What still blocks Continue, in form order, so the disabled button is
  // never a mystery.
  const missing = [
    !firstName.trim() && "first name",
    !lastName.trim() && "last name",
    !email.trim() && "email",
    passwordShort > 0 &&
      (password.length === 0
        ? "password"
        : `password (${passwordShort} more character${passwordShort === 1 ? "" : "s"})`),
    !joinCode.trim() && "club code",
    isUnder18 && !guardianName.trim() && "guardian's name",
    isUnder18 && !guardianContact.trim() && "guardian's contact",
    isUnder18 && !guardianConfirmed && "guardian confirmation",
  ].filter(Boolean) as string[];

  const profileValid = missing.length === 0;

  function goToPromise(e: React.FormEvent) {
    e.preventDefault();
    setStep("promise");
  }

  async function handleJoin() {
    setError(null);
    setLoading(true);

    try {
      const result = await apiRequest<{
        id: string;
        firstName: string;
        lastName: string;
        email: string;
        role: string;
      }>("/auth/register", {
        method: "POST",
        body: JSON.stringify({
          firstName: firstName.trim(),
          lastName: lastName.trim(),
          email: email.trim().toLowerCase(),
          password,
          joinCode: joinCode.trim(),
          ageGroup,
        }),
      });

      // Verify backend registration response
      if (!result?.id) {
        throw new Error("Registration response is incomplete.");
      }

      console.log("Registration successful:", result);

      // Make this user's data available everywhere else in the app
      // (Home, Review, Profile, etc.) via useUser(), without refetching.
      setUser(result);

      router.push("/home");
    } catch (err) {
      console.error("Registration failed:", err);

      if (err instanceof ApiError) {
        switch (err.code) {
          case "INCOMPLETE":
            setError("Please complete all required fields.");
            break;

          case "CONFLICT":
            setError("An account with this email already exists.");
            break;

          case "VALIDATION_ERROR":
            setError("Your club code is invalid.");
            break;

          default:
            setError(err.message);
        }
      } else {
        setError(
          err instanceof Error ? err.message : "An unexpected error occurred.",
        );
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950 px-4 py-10 transition-colors">
      <div className="w-full max-w-sm py-6">
        {/* step indicator */}
        <div className="flex gap-1.5 mb-6">
          <span className="h-1.5 flex-1 rounded-full bg-amber-400" />
          <span
            className={`h-1.5 flex-1 rounded-full ${step === "promise" ? "bg-amber-400" : "bg-slate-200 dark:bg-slate-700"}`}
          />
        </div>

        {step === "profile" && (
          <form onSubmit={goToPromise} className="space-y-4">
            <div className="text-center mb-6">
              <h1 className="font-heading text-2xl font-bold text-indigo-950 dark:text-indigo-100">
                Create your profile
              </h1>
              <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
                Ask your youth leader for the club code.
              </p>
            </div>

            <Field label="Firstname">
              <input
                required
                value={firstName}
                onChange={(e) => setFirstName(e.target.value)}
                placeholder="First Name"
                className={inputClass}
              />
            </Field>
            <Field label="Last Name">
              <input
                required
                value={lastName}
                onChange={(e) => setLastName(e.target.value)}
                placeholder="Last Name"
                className={inputClass}
              />
            </Field>

            <Field label="Email">
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className={inputClass}
              />
            </Field>

            <Field label="Password">
              <input
                type="password"
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="At least 8 characters"
                aria-describedby="password-hint"
                aria-invalid={password.length > 0 && passwordShort > 0}
                className={`${inputClass} ${
                  password.length > 0 && passwordShort > 0
                    ? "border-amber-400 dark:border-amber-500"
                    : ""
                }`}
              />
              <p
                id="password-hint"
                aria-live="polite"
                className={`mt-1 text-xs ${
                  password.length === 0
                    ? "text-slate-500 dark:text-slate-400"
                    : passwordShort > 0
                      ? "text-amber-700 dark:text-amber-300"
                      : "text-emerald-700 dark:text-emerald-400"
                }`}
              >
                {password.length === 0
                  ? `Must be at least ${MIN_PASSWORD} characters.`
                  : passwordShort > 0
                    ? `${passwordShort} more character${passwordShort === 1 ? "" : "s"} needed (${password.length}/${MIN_PASSWORD})`
                    : "✓ Password is long enough"}
              </p>
            </Field>

            <Field label="Club code">
              <input
                required
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value)}
                placeholder="TYG-2026"
                className={inputClass}
              />
            </Field>

            <Field label="Age group">
              <select
                value={ageGroup}
                onChange={(e) => setAgeGroup(e.target.value as AgeGroup)}
                className={inputClass}
              >
                <option value="U18">13 to 17</option>
                <option value="18+">18 to 25</option>
              </select>
            </Field>

            {isUnder18 && (
              <div className="rounded-xl border-2 border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/30 p-3 space-y-3">
                <p className="text-sm font-semibold text-amber-900 dark:text-amber-200">
                  Since you're under 18, a parent or guardian needs to know
                  you're joining.
                </p>
                <Field label="Guardian's name">
                  <input
                    required
                    value={guardianName}
                    onChange={(e) => setGuardianName(e.target.value)}
                    className={inputClass}
                  />
                </Field>
                <Field label="Guardian's phone or email">
                  <input
                    required
                    value={guardianContact}
                    onChange={(e) => setGuardianContact(e.target.value)}
                    className={inputClass}
                  />
                </Field>
                <label className="flex gap-2 items-start text-sm text-slate-700 dark:text-slate-200">
                  <input
                    type="checkbox"
                    checked={guardianConfirmed}
                    onChange={(e) => setGuardianConfirmed(e.target.checked)}
                    className="mt-0.5 w-5 h-5 accent-amber-500 flex-none"
                  />
                  My parent or guardian knows I'm joining and agrees.
                </label>
              </div>
            )}

            {!profileValid && (
              <p
                aria-live="polite"
                className="text-xs text-slate-500 dark:text-slate-400 text-center"
              >
                To continue, fill in: {missing.join(", ")}
              </p>
            )}

            <button
              type="submit"
              disabled={!profileValid}
              className="font-heading w-full rounded-xl bg-amber-400 dark:bg-amber-500 text-amber-950 font-bold py-3 text-sm disabled:opacity-40"
            >
              Continue
            </button>

            <p className="text-center text-sm text-slate-500 dark:text-slate-400">
              Already have an account?{" "}
              <a
                href="/login"
                className="font-semibold text-indigo-700 dark:text-indigo-400 underline"
              >
                Log in
              </a>
            </p>
          </form>
        )}

        {step === "promise" && (
          <div className="space-y-4">
            <div className="text-center mb-6">
              <h1 className="font-heading text-2xl font-bold text-indigo-950 dark:text-indigo-100">
                Our club promise
              </h1>
              <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
                Short and simple. Leaders help keep this a safe place.
              </p>
            </div>

            <ul className="rounded-xl border-2 border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-4 space-y-2 text-sm text-slate-700 dark:text-slate-200">
              <li>🤝 Encourage others and speak kindly</li>
              <li>✍️ Write your own takeaways, honestly</li>
              <li>🔒 No private messages — chat stays in group rooms</li>
              <li>🚩 Tap Report if something feels wrong</li>
            </ul>

            <label className="flex gap-2 items-start text-sm text-slate-700 dark:text-slate-200">
              <input
                type="checkbox"
                checked={promiseAgreed}
                onChange={(e) => setPromiseAgreed(e.target.checked)}
                className="mt-0.5 w-5 h-5 accent-amber-500 flex-none"
              />
              I agree to the club promise
            </label>

            {error && (
              <p
                className="text-sm text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/50
                             border border-red-200 dark:border-red-900 rounded-lg px-3 py-2"
              >
                {error}
              </p>
            )}

            <button
              type="button"
              disabled={!promiseAgreed || loading}
              onClick={handleJoin}
              className="font-heading w-full rounded-xl bg-amber-400 dark:bg-amber-500 text-amber-950 font-bold py-3 text-sm disabled:opacity-40"
            >
              {loading ? "Joining…" : "Start reading"}
            </button>

            <button
              type="button"
              onClick={() => setStep("profile")}
              className="w-full text-center text-sm text-slate-500 dark:text-slate-400 underline"
            >
              Back
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

const inputClass =
  "w-full rounded-xl border-2 border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 " +
  "text-slate-900 dark:text-slate-100 px-3 py-2.5 text-sm focus:border-indigo-500 focus:outline-none";

function Field({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <label className="block text-sm font-semibold text-slate-700 dark:text-slate-200 mb-1">
        {label}
      </label>
      {children}
    </div>
  );
}
