"use client";

import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Eye, EyeOff, Loader2, MailCheck } from "lucide-react";
import type { z } from "zod";
import { Field } from "@/components/common/field";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/api-client";
import { forgotPasswordSchema, resetPasswordSchema } from "@/lib/schemas";

type Sent = { sent: true; expiresInMinutes: number; resendInSeconds: number };

/** Step 1: email → a 6-digit code is emailed. Step 2: code + new password. */
export function ForgotPasswordForm() {
  const params = useSearchParams();
  const [email, setEmail] = useState<string | null>(null);
  const [info, setInfo] = useState<Sent | null>(null);
  return email && info ? (
    <ResetStep email={email} info={info} onResent={setInfo} onChangeEmail={() => (setEmail(null), setInfo(null))} />
  ) : (
    <EmailStep defaultEmail={params.get("email") ?? ""} onSent={(e, i) => (setEmail(e), setInfo(i))} />
  );
}

function EmailStep({ defaultEmail, onSent }: { defaultEmail: string; onSent: (email: string, info: Sent) => void }) {
  const [error, setError] = useState<string | null>(null);
  const form = useForm<z.infer<typeof forgotPasswordSchema>>({ resolver: zodResolver(forgotPasswordSchema), defaultValues: { email: defaultEmail } });
  const onSubmit = form.handleSubmit(async (v) => {
    setError(null);
    try {
      onSent(v.email.trim().toLowerCase(), await api.post<Sent>("/api/auth/forgot-password", v));
    } catch (e) {
      setError((e as Error).message);
    }
  });
  return (
    <form onSubmit={onSubmit} className="grid gap-4" noValidate>
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-[#0f2a4a]">Forgot your password?</h1>
        <p className="mt-1 text-sm text-muted-foreground">Enter the email you sign in with. We&apos;ll email you a 6-digit code to set a new password.</p>
      </div>
      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      <Field label="Email" htmlFor="email" error={form.formState.errors.email?.message}>
        <Input id="email" type="email" autoComplete="email" autoFocus className="h-10" {...form.register("email")} />
      </Field>
      <Button type="submit" size="lg" className="h-10" disabled={form.formState.isSubmitting}>
        {form.formState.isSubmitting && <Loader2 className="animate-spin" />} Send code
      </Button>
    </form>
  );
}

function ResetStep({ email, info, onResent, onChangeEmail }: { email: string; info: Sent; onResent: (i: Sent) => void; onChangeEmail: () => void }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [show, setShow] = useState(false);
  const [wait, setWait] = useState(info.resendInSeconds);
  const [resending, setResending] = useState(false);
  const form = useForm<z.infer<typeof resetPasswordSchema>>({ resolver: zodResolver(resetPasswordSchema), defaultValues: { email, code: "", password: "" } });

  useEffect(() => {
    if (wait <= 0) return;
    const t = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  const onSubmit = form.handleSubmit(async (v) => {
    setError(null);
    try {
      await api.post("/api/auth/reset-password", v);
      router.replace(`/login?reason=reset&email=${encodeURIComponent(email)}`);
    } catch (e) {
      setError((e as Error).message);
    }
  });

  async function resend() {
    setError(null);
    setResending(true);
    try {
      const i = await api.post<Sent>("/api/auth/forgot-password", { email });
      onResent(i);
      setWait(i.resendInSeconds);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setResending(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="grid gap-4" noValidate>
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-[#0f2a4a]">Check your email</h1>
        <p className="mt-1 flex items-start gap-2 text-sm text-muted-foreground">
          <MailCheck className="mt-0.5 size-4 shrink-0 text-teal-600" />
          <span>
            If <span className="font-medium text-slate-700">{email}</span> has an account, we&apos;ve sent it a 6-digit code. It works for {info.expiresInMinutes} minutes. Check
            spam if you don&apos;t see it.
          </span>
        </p>
      </div>
      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      <Field label="Code" htmlFor="code" error={form.formState.errors.code?.message}>
        <Input
          id="code"
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={6}
          autoFocus
          placeholder="••••••"
          className="h-10 text-center font-mono text-lg tracking-[0.5em]"
          {...form.register("code")}
        />
      </Field>
      <Field label="New password" htmlFor="password" error={form.formState.errors.password?.message} hint="At least 10 characters.">
        <div className="relative">
          <Input id="password" type={show ? "text" : "password"} autoComplete="new-password" className="h-10 pr-10" {...form.register("password")} />
          <button
            type="button"
            onClick={() => setShow((s) => !s)}
            className="absolute inset-y-0 right-0 flex w-10 items-center justify-center text-muted-foreground hover:text-slate-700"
            aria-label={show ? "Hide password" : "Show password"}
          >
            {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
          </button>
        </div>
      </Field>
      <Button type="submit" size="lg" className="h-10" disabled={form.formState.isSubmitting}>
        {form.formState.isSubmitting && <Loader2 className="animate-spin" />} Set new password
      </Button>
      <div className="flex items-center justify-between text-sm">
        <button type="button" onClick={onChangeEmail} className="text-muted-foreground hover:text-teal-700">
          Use a different email
        </button>
        <button type="button" onClick={resend} disabled={wait > 0 || resending} className="font-medium text-teal-700 hover:underline disabled:text-muted-foreground disabled:no-underline">
          {resending ? "Sending…" : wait > 0 ? `Resend in ${wait}s` : "Resend code"}
        </button>
      </div>
    </form>
  );
}
