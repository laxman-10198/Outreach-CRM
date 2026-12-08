"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2 } from "lucide-react";
import type { z } from "zod";
import { Field } from "@/components/common/field";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { markActive } from "@/components/session/idle-logout";
import { api } from "@/lib/api-client";
import { loginSchema } from "@/lib/schemas";

export function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const [error, setError] = useState<string | null>(null);
  const form = useForm<z.infer<typeof loginSchema>>({ resolver: zodResolver(loginSchema), defaultValues: { email: params.get("email") ?? "", password: "" } });
  const typedEmail = useWatch({ control: form.control, name: "email" });

  const onSubmit = form.handleSubmit(async (values) => {
    setError(null);
    try {
      await api.post("/api/auth/login", values);
      markActive();
      const next = params.get("next");
      router.replace(next && next.startsWith("/") && !next.startsWith("//") ? next : "/dashboard");
    } catch (e) {
      setError((e as Error).message);
    }
  });

  return (
    <form onSubmit={onSubmit} className="grid gap-4" noValidate>
      {!error && params.get("reason") === "reset" && (
        <Alert>
          <AlertDescription>Your password was changed and you were signed out on every device. Sign in with your new password.</AlertDescription>
        </Alert>
      )}
      {!error && params.get("reason") === "idle" && (
        <Alert>
          <AlertDescription>You were signed out after 15 minutes of inactivity. Please sign in again.</AlertDescription>
        </Alert>
      )}
      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      <Field label="Email" htmlFor="email" error={form.formState.errors.email?.message}>
        <Input id="email" type="email" autoComplete="email" className="h-10" {...form.register("email")} />
      </Field>
      <Field label="Password" htmlFor="password" error={form.formState.errors.password?.message}>
        <Input id="password" type="password" autoComplete="current-password" className="h-10" {...form.register("password")} />
      </Field>
      <Link
        href={`/forgot-password${typedEmail ? `?email=${encodeURIComponent(typedEmail)}` : ""}`}
        className="-mt-2 w-fit justify-self-end text-sm font-medium text-teal-700 hover:underline"
      >
        Forgot password?
      </Link>
      <Button type="submit" size="lg" className="h-10" disabled={form.formState.isSubmitting}>
        {form.formState.isSubmitting && <Loader2 className="animate-spin" />}
        Sign in
      </Button>
    </form>
  );
}
