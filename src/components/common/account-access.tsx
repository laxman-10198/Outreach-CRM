"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Users } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { useMe } from "@/hooks/use-me";
import { api, qs } from "@/lib/api-client";
import type { UserRow } from "@/lib/types";
import { cn } from "@/lib/utils";

type Account = { _id: string; access?: "ALL" | "SELECTED"; allowedUsers?: string[]; company?: string | null };

/**
 * "Who can use this sender" for a company email address or WhatsApp number: all employees, or only those picked.
 * Shown to the Company Admin (and the Super Admin) on senders the Company Admin added.
 */
export function AccountAccessButton({ kind, account, label }: { kind: "email" | "whatsapp"; account: Account; label: string }) {
  const [open, setOpen] = useState(false);
  const selected = account.access === "SELECTED";
  const n = account.allowedUsers?.length ?? 0;
  return (
    <>
      <Button variant="outline" size="sm" onClick={() => setOpen(true)} title="Choose which employees can use this sender">
        <Users /> {selected ? (n ? `${n} employee${n === 1 ? "" : "s"}` : "No employees") : "All employees"}
      </Button>
      {open && <AccessDialog kind={kind} account={account} label={label} onClose={() => setOpen(false)} />}
    </>
  );
}

function AccessDialog({ kind, account, label, onClose }: { kind: "email" | "whatsapp"; account: Account; label: string; onClose: () => void }) {
  const qc = useQueryClient();
  const { isSuperAdmin } = useMe();
  const [access, setAccess] = useState<"ALL" | "SELECTED">(account.access ?? "ALL");
  const [picked, setPicked] = useState<Set<string>>(new Set(account.allowedUsers ?? []));

  const users = useQuery({
    queryKey: ["users", isSuperAdmin ? account.company : "mine"],
    queryFn: () => api.get<{ items: UserRow[] }>(`/api/users${qs({ company: isSuperAdmin ? account.company : undefined })}`).then((r) => r.items),
  });
  const employees = (users.data ?? []).filter((u) => u.role === "USER");
  const feature = kind === "email" ? "email" : "whatsapp";

  const save = useMutation({
    mutationFn: () => api.put(`/api/${kind}-accounts/${account._id}/access`, { access, allowedUsers: access === "SELECTED" ? [...picked] : [] }),
    onSuccess: () => {
      toast.success("Access updated");
      qc.invalidateQueries({ queryKey: [`${kind}-accounts`] });
      onClose();
    },
    onError: (e) => toast.error(e.message),
  });

  const toggle = (id: string, on: boolean) =>
    setPicked((s) => {
      const next = new Set(s);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Who can use {label}?</DialogTitle>
          <DialogDescription>
            Employees you allow can pick this {kind === "email" ? "address" : "number"} to message leads and run campaigns. They also need the{" "}
            {kind === "email" ? "Email" : "WhatsApp"} or Campaigns feature.
          </DialogDescription>
        </DialogHeader>

        <RadioGroup value={access} onValueChange={(v) => setAccess(v as "ALL" | "SELECTED")} className="grid gap-2">
          <label className={cn("flex items-start gap-2 rounded-lg border px-3 py-2 text-sm", access === "ALL" && "border-primary bg-teal-50/60")}>
            <RadioGroupItem value="ALL" className="mt-0.5" />
            <span>
              <span className="font-medium">All employees</span>
              <span className="block text-xs text-muted-foreground">Everyone on “Company&apos;s keys”.</span>
            </span>
          </label>
          <label className={cn("flex items-start gap-2 rounded-lg border px-3 py-2 text-sm", access === "SELECTED" && "border-primary bg-teal-50/60")}>
            <RadioGroupItem value="SELECTED" className="mt-0.5" />
            <span>
              <span className="font-medium">Only the employees I pick</span>
              <span className="block text-xs text-muted-foreground">Works for employees on their own keys too.</span>
            </span>
          </label>
        </RadioGroup>

        {access === "SELECTED" && (
          <div className="max-h-72 overflow-y-auto rounded-lg border">
            {users.isLoading ? (
              <p className="flex items-center gap-2 p-3 text-sm text-muted-foreground">
                <Loader2 className="size-4 animate-spin" /> Loading employees…
              </p>
            ) : !employees.length ? (
              <p className="p-3 text-sm text-muted-foreground">No employees yet. Add them on the Users page.</p>
            ) : (
              <ul className="divide-y">
                {employees.map((u) => {
                  const lacksFeature = !u.features.includes(feature) && !u.features.includes("campaigns");
                  return (
                    <li key={u._id}>
                      <label className="flex cursor-pointer items-center gap-3 px-3 py-2 text-sm hover:bg-muted/50">
                        <Checkbox checked={picked.has(u._id)} onCheckedChange={(v) => toggle(u._id, Boolean(v))} />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-medium text-slate-800">{u.name}</span>
                          <span className="block truncate text-xs text-muted-foreground">{u.email}</span>
                        </span>
                        {!u.active && <span className="text-xs text-rose-700">Blocked</span>}
                        {u.active && lacksFeature && <span className="text-xs text-amber-700">No {kind === "email" ? "Email" : "WhatsApp"} feature</span>}
                      </label>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={() => save.mutate()} disabled={save.isPending}>
            {save.isPending && <Loader2 className="animate-spin" />} Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
