"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Tags, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { Field } from "@/components/common/field";
import { SimpleSelect } from "@/components/common/simple-select";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { api } from "@/lib/api-client";

type Employee = { _id: string; name: string; email: string; role: string; active: boolean; company?: { _id: string; name: string } | null };

export function useEmployees(enabled: boolean) {
  return useQuery({
    queryKey: ["users-min"],
    queryFn: () => api.get<{ items: Employee[] }>("/api/users").then((r) => r.items.filter((u) => u.active && u.role !== "SUPER_ADMIN")),
    enabled,
    staleTime: 60_000,
  });
}

/**
 * Assign / reassign leads (admins). One employee gets all of them, or "round-robin" deals them out in turn across
 * the employees picked, continuing the company's rotation. History, follow-ups and WhatsApp chats move with each lead.
 */
export function AssignLeadsDialog({
  open,
  onOpenChange,
  leadIds,
  onDone,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  leadIds: string[];
  onDone?: () => void;
}) {
  const qc = useQueryClient();
  const employees = useEmployees(open);
  const [mode, setMode] = useState<"single" | "round_robin">("single");
  const [one, setOne] = useState("");
  const [many, setMany] = useState<string[]>([]);

  const save = useMutation({
    mutationFn: () =>
      api.post<{ assigned: number; unchanged: number; skipped: number; perUser?: Record<string, number> }>("/api/leads/assign", {
        ids: leadIds,
        userIds: mode === "single" ? [one] : many,
        mode,
      }),
    onSuccess: (r) => {
      const per = r.perUser && Object.keys(r.perUser).length > 1 ? ` (${Object.entries(r.perUser).map(([n, c]) => `${n}: ${c}`).join(", ")})` : "";
      toast.success(`${r.assigned} lead(s) assigned${per}`, {
        description: [r.unchanged && `${r.unchanged} already with that employee`, r.skipped && `${r.skipped} skipped: the employee already has a lead for that business`].filter(Boolean).join(" · ") || undefined,
      });
      qc.invalidateQueries({ queryKey: ["leads"] });
      qc.invalidateQueries({ queryKey: ["lead"] });
      qc.invalidateQueries({ queryKey: ["wa-conversations"] });
      onOpenChange(false);
      onDone?.();
    },
    onError: (e) => toast.error(e.message),
  });

  // The Super Admin sees everyone: group labels by company so the right people are picked.
  const label = (u: Employee) => `${u.name}${u.role === "COMPANY_ADMIN" ? " (admin)" : ""}${u.company ? ` · ${u.company.name}` : ""}`;
  const list = employees.data ?? [];
  const ready = mode === "single" ? !!one : many.length >= 1;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Assign {leadIds.length === 1 ? "lead" : `${leadIds.length} leads`}</DialogTitle>
          <DialogDescription>The employee gets the lead&apos;s history, follow-ups and WhatsApp chats, and is notified.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3">
          {leadIds.length > 1 && (
            <div className="inline-flex rounded-lg bg-muted p-1 text-sm">
              {(
                [
                  ["single", "One employee"],
                  ["round_robin", "Round-robin"],
                ] as const
              ).map(([k, l]) => (
                <button key={k} type="button" onClick={() => setMode(k)} className={`flex-1 rounded-md px-3 py-1.5 ${mode === k ? "bg-white font-medium shadow-sm" : "text-muted-foreground"}`}>
                  {l}
                </button>
              ))}
            </div>
          )}
          {mode === "single" ? (
            <Field label="Employee">
              <SimpleSelect value={one} onChange={setOne} placeholder={employees.isLoading ? "Loading…" : "Pick an employee"} options={list.map((u) => ({ value: u._id, label: label(u) }))} />
            </Field>
          ) : (
            <Field label="Share between" hint="Leads are dealt out in turn, continuing from where the last round-robin stopped.">
              <ul className="max-h-60 divide-y overflow-y-auto rounded-lg border">
                {list.map((u) => (
                  <li key={u._id}>
                    <label className="flex cursor-pointer items-center gap-2 px-3 py-2 text-sm hover:bg-muted">
                      <Checkbox checked={many.includes(u._id)} onCheckedChange={(v) => setMany((m) => (v ? [...m, u._id] : m.filter((id) => id !== u._id)))} />
                      {label(u)}
                    </label>
                  </li>
                ))}
              </ul>
            </Field>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button disabled={!ready || save.isPending} onClick={() => save.mutate()}>
            {save.isPending ? <Loader2 className="animate-spin" /> : <UserPlus />} Assign
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Adds tags to the selected leads. */
export function BulkTagButton({ leadIds, onDone }: { leadIds: string[]; onDone?: () => void }) {
  const qc = useQueryClient();
  const [value, setValue] = useState("");
  const [open, setOpen] = useState(false);
  const save = useMutation({
    mutationFn: () => api.post<{ changed: number }>("/api/leads/bulk", { ids: leadIds, action: "tag", tags: value.split(",").map((t) => t.trim()).filter(Boolean) }),
    onSuccess: (r) => {
      toast.success(`Tagged ${r.changed} lead(s)`);
      setValue("");
      setOpen(false);
      qc.invalidateQueries({ queryKey: ["leads"] });
      onDone?.();
    },
    onError: (e) => toast.error(e.message),
  });
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger render={<Button size="sm" variant="outline" />}>
        <Tags /> Tag
      </PopoverTrigger>
      <PopoverContent align="end" className="w-72 space-y-2">
        <Input autoFocus placeholder="hot, expo-2026" value={value} onChange={(e) => setValue(e.target.value)} onKeyDown={(e) => e.key === "Enter" && value.trim() && save.mutate()} />
        <p className="text-xs text-muted-foreground">Comma-separated. Existing tags are kept.</p>
        <Button size="sm" className="w-full" disabled={!value.trim() || save.isPending} onClick={() => save.mutate()}>
          {save.isPending && <Loader2 className="animate-spin" />} Add tags to {leadIds.length} lead(s)
        </Button>
      </PopoverContent>
    </Popover>
  );
}
