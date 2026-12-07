"use client";

import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { KeyRound, Loader2, UserRound } from "lucide-react";
import { toast } from "sonner";
import type { z } from "zod";
import { Field } from "@/components/common/field";
import { SimpleSelect } from "@/components/common/simple-select";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/api-client";
import { CREDENTIAL_MODES, CREDENTIAL_MODE_META, DEFAULT_FEATURES, FEATURES, FEATURE_META, ROLE_LABEL, type CredentialMode, type Feature, type Role } from "@/lib/constants";
import { ASSIGNABLE_ROLES, userCreateSchema, userUpdateSchema } from "@/lib/schemas";
import type { CompanyRow } from "@/lib/types";
import { useMe } from "@/hooks/use-me";
import { cn } from "@/lib/utils";

/** Refreshes every view that shows user data after a change. */
function invalidateUsers(qc: ReturnType<typeof useQueryClient>) {
  qc.invalidateQueries({ queryKey: ["users"] });
  qc.invalidateQueries({ queryKey: ["user"] });
  qc.invalidateQueries({ queryKey: ["admin-overview"] });
  qc.invalidateQueries({ queryKey: ["companies"] });
}

/** All companies (Super Admin only). */
export function useCompanies(enabled = true) {
  return useQuery({ queryKey: ["companies"], queryFn: () => api.get<{ items: CompanyRow[] }>("/api/companies").then((r) => r.items), enabled });
}

export function useUpdateUser(successMessage = "User updated") {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: z.infer<typeof userUpdateSchema> }) => api.patch(`/api/users/${id}`, body),
    onSuccess: (_d, v) => {
      toast.success(v.body.active === false ? "User blocked — they've been signed out" : v.body.active === true ? "User unblocked" : successMessage);
      invalidateUsers(qc);
    },
    onError: (e) => toast.error(e.message),
  });
}

export function UserStatusBadge({ active }: { active: boolean }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-xs font-medium ring-1 ring-inset",
        active ? "bg-emerald-50 text-emerald-700 ring-emerald-200" : "bg-rose-50 text-rose-700 ring-rose-200",
      )}
    >
      <span className={cn("size-1.5 rounded-full", active ? "bg-emerald-500" : "bg-rose-500")} />
      {active ? "Active" : "Blocked"}
    </span>
  );
}

export function RoleBadge({ role }: { role: Role }) {
  return (
    <span
      className={cn(
        "inline-flex rounded-md px-2 py-0.5 text-xs font-medium",
        role === "SUPER_ADMIN" ? "bg-violet-100 text-violet-700" : role === "COMPANY_ADMIN" ? "bg-amber-100 text-amber-800" : "bg-slate-100 text-slate-700",
      )}
    >
      {ROLE_LABEL[role]}
    </span>
  );
}

/** Feature names as small chips; "All features" for admins. */
export function FeatureChips({ role, features, max = 4 }: { role: Role; features: Feature[]; max?: number }) {
  if (role !== "USER") return <span className="text-xs text-muted-foreground">All features</span>;
  if (!features.length) return <span className="text-xs text-amber-700">No features</span>;
  const shown = features.slice(0, max);
  return (
    <div className="flex flex-wrap gap-1">
      {shown.map((f) => (
        <span key={f} className="rounded bg-teal-50 px-1.5 py-0.5 text-[11px] font-medium text-teal-700">
          {FEATURE_META[f].label}
        </span>
      ))}
      {features.length > max && <span className="px-1 text-[11px] text-muted-foreground">+{features.length - max}</span>}
    </div>
  );
}

/** Checkbox grid of features. */
export function FeaturePicker({ value, onChange, disabled }: { value: Feature[]; onChange: (v: Feature[]) => void; disabled?: boolean }) {
  const toggle = (f: Feature, on: boolean) => onChange(on ? FEATURES.filter((x) => x === f || value.includes(x)) : value.filter((x) => x !== f));
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between text-xs">
        <span className="text-muted-foreground">
          {value.length} of {FEATURES.length} enabled
        </span>
        <span className="flex gap-3">
          <button type="button" className="font-medium text-primary hover:underline disabled:opacity-50" disabled={disabled} onClick={() => onChange([...FEATURES])}>
            Select all
          </button>
          <button type="button" className="font-medium text-primary hover:underline disabled:opacity-50" disabled={disabled} onClick={() => onChange([])}>
            Clear
          </button>
        </span>
      </div>
      <ul className="grid gap-2 sm:grid-cols-2">
        {FEATURES.map((f) => {
          const on = value.includes(f);
          return (
            <li key={f}>
              <label
                className={cn(
                  "flex cursor-pointer items-start gap-2.5 rounded-lg border p-2.5 transition-colors",
                  on ? "border-teal-300 bg-teal-50/60" : "hover:bg-muted/60",
                  disabled && "cursor-not-allowed opacity-60",
                )}
              >
                <Checkbox className="mt-0.5" checked={on} disabled={disabled} onCheckedChange={(v) => toggle(f, Boolean(v))} />
                <span className="leading-tight">
                  <span className="block text-sm font-medium text-slate-800">{FEATURE_META[f].label}</span>
                  <span className="block text-xs text-muted-foreground">{FEATURE_META[f].description}</span>
                </span>
              </label>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** Whether a user works with the company's keys & senders or must bring their own. */
export function CredentialModePicker({ value, onChange, disabled }: { value: CredentialMode; onChange: (v: CredentialMode) => void; disabled?: boolean }) {
  return (
    <div role="radiogroup" className="grid gap-2 sm:grid-cols-2">
      {CREDENTIAL_MODES.map((m) => {
        const on = value === m;
        const Icon = m === "SHARED" ? KeyRound : UserRound;
        return (
          <button
            key={m}
            type="button"
            role="radio"
            aria-checked={on}
            disabled={disabled}
            onClick={() => onChange(m)}
            className={cn(
              "flex items-start gap-2.5 rounded-lg border p-2.5 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-60",
              on ? "border-teal-400 bg-teal-50/70 ring-1 ring-teal-300" : "hover:bg-muted/60",
            )}
          >
            <Icon className={cn("mt-0.5 size-4 shrink-0", on ? "text-teal-700" : "text-muted-foreground")} />
            <span className="leading-tight">
              <span className="block text-sm font-medium text-slate-800">{CREDENTIAL_MODE_META[m].label}</span>
              <span className="block text-xs text-muted-foreground">{CREDENTIAL_MODE_META[m].description}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}

export function CredentialModeBadge({ role, mode }: { role: Role; mode?: CredentialMode }) {
  if (role !== "USER") return null;
  const own = mode === "OWN";
  return (
    <span className={cn("inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-medium", own ? "bg-amber-50 text-amber-800" : "bg-sky-50 text-sky-700")}>
      {own ? <UserRound className="size-3" /> : <KeyRound className="size-3" />}
      {own ? "Own keys" : "Shared keys"}
    </span>
  );
}

type CreateInput = z.infer<typeof userCreateSchema>;

/**
 * Company Admins add Users to their own company. The Super Admin picks the company, and can add its
 * Company Admin if it doesn't have one yet.
 */
export function AddUserDialog({ open, onOpenChange, companyId }: { open: boolean; onOpenChange: (o: boolean) => void; companyId?: string }) {
  const qc = useQueryClient();
  const { isSuperAdmin, me } = useMe();
  const companies = useCompanies(isSuperAdmin && open);
  const form = useForm<CreateInput>({
    resolver: zodResolver(userCreateSchema),
    defaultValues: { name: "", email: "", password: "", role: "USER", company: companyId, features: DEFAULT_FEATURES, credentialMode: "SHARED" },
  });
  const save = useMutation({
    mutationFn: (v: CreateInput) => api.post("/api/users", v),
    onSuccess: () => {
      toast.success("User created");
      invalidateUsers(qc);
      onOpenChange(false);
      form.reset();
    },
    onError: (e) => toast.error(e.message),
  });
  const e = form.formState.errors;
  const role = form.watch("role");
  const company = form.watch("company");
  const picked = companies.data?.find((c) => c._id === company);
  const roleOptions = ASSIGNABLE_ROLES.filter((r) => r === "USER" || (isSuperAdmin && !picked?.admin)).map((r) => ({ value: r, label: ROLE_LABEL[r] }));

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Add user</DialogTitle>
          <DialogDescription>
            {isSuperAdmin
              ? "Add a user to a company. Each company has one Company Admin, who manages its users and keys."
              : `They join ${me?.companyName ?? "your company"}, sign in with this email and password, and only see their own leads and the features you enable.`}
          </DialogDescription>
        </DialogHeader>
        <form id="add-user" className="grid max-h-[65vh] gap-3 overflow-y-auto pr-1" onSubmit={form.handleSubmit((v) => save.mutate(v))} noValidate>
          <div className="grid gap-3 sm:grid-cols-2">
            {isSuperAdmin && (
              <Field label="Company" error={e.company?.message} required>
                <SimpleSelect
                  value={company ?? ""}
                  placeholder={companies.isLoading ? "Loading…" : "Pick a company"}
                  onChange={(v) => {
                    form.setValue("company", v, { shouldValidate: true });
                    if (companies.data?.find((c) => c._id === v)?.admin) form.setValue("role", "USER");
                  }}
                  options={(companies.data ?? []).map((c) => ({ value: c._id, label: c.name }))}
                />
              </Field>
            )}
            {isSuperAdmin && (
              <Field label="Role" hint={picked?.admin ? `${picked.name} already has a Company Admin (${picked.admin.name}).` : undefined}>
                <SimpleSelect value={role} onChange={(v) => form.setValue("role", v as CreateInput["role"])} options={roleOptions} />
              </Field>
            )}
            <Field label="Name" error={e.name?.message} required>
              <Input {...form.register("name")} />
            </Field>
            <Field label="Email" error={e.email?.message} required>
              <Input type="email" autoComplete="off" {...form.register("email")} />
            </Field>
            <Field label="Temporary password" error={e.password?.message} hint="At least 10 characters. They can change it in Settings." required>
              <Input type="password" autoComplete="new-password" {...form.register("password")} />
            </Field>
          </div>
          <Field label="Features">
            {role === "COMPANY_ADMIN" ? (
              <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
                Company Admins can use every feature, see all of their company&apos;s data, add its users and set up its keys.
              </p>
            ) : (
              <FeaturePicker value={form.watch("features")} onChange={(v) => form.setValue("features", v, { shouldDirty: true })} />
            )}
          </Field>
          {role === "USER" && (
            <Field label="API keys & senders">
              <CredentialModePicker value={form.watch("credentialMode")} onChange={(v) => form.setValue("credentialMode", v, { shouldDirty: true })} />
            </Field>
          )}
        </form>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="submit" form="add-user" disabled={save.isPending}>
            {save.isPending && <Loader2 className="animate-spin" />} Create user
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function EditFeaturesDialog({
  user,
  onOpenChange,
}: {
  user: { _id: string; name: string; features: Feature[] } | null;
  onOpenChange: (o: boolean) => void;
}) {
  return (
    <Dialog open={!!user} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Features for {user?.name}</DialogTitle>
          <DialogDescription>Turned-off features disappear from their menu and are blocked on the server. Changes apply on their next click — no sign-out needed.</DialogDescription>
        </DialogHeader>
        {/* Keyed so the picker starts from this user's current features each time it opens. */}
        {user && <EditFeaturesBody key={user._id} user={user} onDone={() => onOpenChange(false)} />}
      </DialogContent>
    </Dialog>
  );
}

function EditFeaturesBody({ user, onDone }: { user: { _id: string; features: Feature[] }; onDone: () => void }) {
  const [value, setValue] = useState<Feature[]>(user.features);
  const update = useUpdateUser("Features updated — applies right away");
  return (
    <>
      <FeaturePicker value={value} onChange={setValue} />
      <DialogFooter>
        <Button variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button disabled={update.isPending} onClick={() => update.mutate({ id: user._id, body: { features: value } }, { onSuccess: onDone })}>
          {update.isPending && <Loader2 className="animate-spin" />} Save features
        </Button>
      </DialogFooter>
    </>
  );
}

export function ResetPasswordDialog({ user, onOpenChange }: { user: { _id: string; name: string } | null; onOpenChange: (o: boolean) => void }) {
  const [password, setPassword] = useState("");
  const update = useUpdateUser("Password reset — they've been signed out");
  const tooShort = password.length > 0 && password.length < 10;
  return (
    <Dialog
      open={!!user}
      onOpenChange={(o) => {
        if (!o) setPassword("");
        onOpenChange(o);
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Reset password for {user?.name}</DialogTitle>
          <DialogDescription>They&apos;ll be signed out everywhere and must use the new password.</DialogDescription>
        </DialogHeader>
        <Field label="New password" error={tooShort ? "Use at least 10 characters" : undefined}>
          <Input type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        </Field>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            disabled={password.length < 10 || update.isPending}
            onClick={() => user && update.mutate({ id: user._id, body: { password } }, { onSuccess: () => (setPassword(""), onOpenChange(false)) })}
          >
            {update.isPending && <Loader2 className="animate-spin" />} Reset password
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
