"use client";

import { useActionState } from "react";
import { login } from "./actions";
import { Brand } from "@/components/Brand";

const initialState: { error?: string } = {};

export default function LoginPage() {
  const [state, formAction, pending] = useActionState(login, initialState);

  return (
    <main className="min-h-screen grid grid-cols-1 lg:grid-cols-[1.05fr_1fr]">
      {/* Left: editorial brand panel */}
      <section className="relative hidden lg:flex flex-col justify-between p-14 overflow-hidden bg-[#1a1510] text-[#f4f1ea]">
        <div
          aria-hidden
          className="absolute inset-0 opacity-[0.06]"
          style={{
            backgroundImage:
              "repeating-linear-gradient(90deg,#fff 0 1px,transparent 1px 56px)",
          }}
        />
        <div
          aria-hidden
          className="absolute -right-40 -top-40 w-[460px] h-[460px] rounded-full"
          style={{
            background:
              "radial-gradient(circle, rgba(255,255,255,0.06), transparent 70%)",
          }}
        />

        <div className="relative animate-rise">
          <Brand size="lg" tone="light" tagline />
        </div>

        <div className="relative max-w-md animate-rise delay-1">
          <p className="font-[family-name:var(--font-display)] text-[2rem] leading-tight font-medium">
            Every order, read by AI and confirmed by you.
          </p>
          <p className="mt-4 text-[#cabfb0] leading-relaxed">
            Upload a scanned form, let the system read the customer and items,
            check the few uncertain fields against the original, and save — no
            more typing orders by hand.
          </p>
        </div>

        <div className="relative animate-rise delay-2 font-mono text-[0.7rem] tracking-[0.18em] text-[#9a8f7e] border-l border-white/15 pl-4">
          <div>SCAN → READ → REVIEW → SAVE</div>
          <div className="mt-1.5 text-[#7d7363] tracking-[0.12em]">
            Bank &amp; contact details stay behind login.
          </div>
        </div>
      </section>

      {/* Right: sign-in form */}
      <section className="flex items-center justify-center p-6 sm:p-12">
        <div className="w-full max-w-sm animate-rise">
          <div className="lg:hidden mb-10">
            <Brand size="md" tagline />
          </div>

          <h2 className="font-[family-name:var(--font-display)] text-2xl font-semibold">
            Sign in
          </h2>
          <p className="text-ink-soft mt-1 text-sm">
            Use the account your administrator set up.
          </p>

          <form action={formAction} className="mt-8 space-y-5">
            <label className="block">
              <span className="eyebrow">Email</span>
              <input
                name="email"
                type="email"
                autoComplete="email"
                required
                className="mt-1.5 w-full rounded-lg border border-line-strong bg-surface px-3.5 py-3 text-ink outline-none transition-colors focus:border-teal"
                placeholder="you@especiallyyours.in"
              />
            </label>

            <label className="block">
              <span className="eyebrow">Password</span>
              <input
                name="password"
                type="password"
                autoComplete="current-password"
                required
                className="mt-1.5 w-full rounded-lg border border-line-strong bg-surface px-3.5 py-3 text-ink outline-none transition-colors focus:border-teal"
                placeholder="••••••••"
              />
            </label>

            {state?.error && (
              <p
                role="alert"
                className="text-sm text-postal bg-postal-tint border border-postal/30 rounded-lg px-3 py-2.5"
              >
                {state.error}
              </p>
            )}

            <button
              type="submit"
              disabled={pending}
              className="group w-full rounded-lg bg-teal px-4 py-3 text-white font-medium hover:bg-teal-hover disabled:opacity-60 transition-all"
            >
              {pending ? "Signing in…" : "Sign in"}
              <span className="inline-block ml-1.5 transition-transform group-hover:translate-x-0.5">
                →
              </span>
            </button>
          </form>

          <p className="mt-8 text-xs text-ink-faint leading-relaxed">
            Trouble signing in? Your administrator creates accounts in Supabase
            (Authentication → Users). See SETUP.md.
          </p>
        </div>
      </section>
    </main>
  );
}
