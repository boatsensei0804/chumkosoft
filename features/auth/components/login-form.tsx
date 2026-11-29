"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { loginAction, type LoginFormState } from "@/features/auth/actions";
import type { Dictionary } from "@/lib/i18n/dictionaries";

const initialState: LoginFormState = {};

export default function LoginForm({ t, display = false, displayDeviceId }: { display?: boolean; t: Dictionary["login"]; displayDeviceId?: string }): React.ReactNode {
  const [state, formAction, isPending] = useActionState(loginAction, initialState);

  return (
    <form action={formAction} className="flex flex-col gap-4" noValidate>
      {display && <input type="hidden" name="mode" value="display" />}
      {display && displayDeviceId && <input type="hidden" name="displayDeviceId" value={displayDeviceId} />}
      {state.error && (
        <p role="alert" className="rounded-md border border-destructive/30 bg-danger-soft px-3 py-2 text-sm font-medium text-ink-strong">
          {state.error}
        </p>
      )}

      <div className="flex flex-col gap-1.5">
        <Label htmlFor="login-identifier">{t.identifier}</Label>
        <Input id="login-identifier" name="identifier" type="text" autoComplete="username" className="h-11 rounded-lg" defaultValue={state.identifier} required autoFocus disabled={isPending} />
      </div>

      <div className="flex flex-col gap-1.5">
        <Label htmlFor="login-password">{t.password}</Label>
        <Input id="login-password" name="password" type="password" autoComplete="current-password" className="h-11 rounded-lg" required disabled={isPending} />
      </div>

      <Button type="submit" size="lg" className="h-11 w-full" disabled={isPending}>
        {isPending ? t.submitting : t.submit}
      </Button>
    </form>
  );
}
