"use client";

import { useActionState } from "react";
import { signInAction, type SignInState } from "@/app/login/actions";
import { Button } from "@/components/ui/button";
import { FieldError, FieldLabel, inputClass } from "@/components/ui/field";

export function LoginForm({ next }: { next: string }) {
  const [state, formAction, pending] = useActionState<SignInState, FormData>(signInAction, { error: null, email: "" });
  const invalid = state.error !== null;

  return (
    <form action={formAction} className="flex flex-col gap-6" noValidate>
      <input type="hidden" name="next" value={next} />
      <div className="flex flex-col gap-2">
        <FieldLabel htmlFor="email">Email</FieldLabel>
        <input
          id="email"
          name="email"
          type="email"
          autoComplete="email"
          required
          defaultValue={state.email}
          aria-invalid={invalid}
          aria-describedby={invalid ? "login-error" : undefined}
          className={inputClass({ invalid })}
        />
      </div>
      <div className="flex flex-col gap-2">
        <FieldLabel htmlFor="password">Password</FieldLabel>
        <input
          id="password"
          name="password"
          type="password"
          autoComplete="current-password"
          required
          aria-invalid={invalid}
          aria-describedby={invalid ? "login-error" : undefined}
          className={inputClass({ invalid })}
        />
      </div>
      <div role="alert" aria-live="polite">
        <FieldError id="login-error" messages={state.error ? [state.error] : undefined} />
      </div>
      <Button type="submit" variant="primary" disabled={pending} className="self-start">
        {pending ? "Signing in…" : "Sign in"}
      </Button>
    </form>
  );
}
