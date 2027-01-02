"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";
import { useRouter } from "next/navigation";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { FileSpreadsheet, Loader2, Upload } from "lucide-react";
import { toast } from "sonner";
import type { z } from "zod";
import { Field } from "@/components/common/field";
import { isPhoneOk, PhoneInput } from "@/components/common/phone-input";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/api-client";
import { leadCreateSchema } from "@/lib/schemas";

type LeadForm = z.input<typeof leadCreateSchema>;

export function AddLeadDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const router = useRouter();
  const qc = useQueryClient();
  const form = useForm<LeadForm>({ resolver: zodResolver(leadCreateSchema), defaultValues: { name: "" } });
  const create = useMutation({
    mutationFn: (v: LeadForm) => api.post<{ leadId: string; outcome: string }>("/api/leads", v),
    onSuccess: (r) => {
      toast.success(r.outcome === "created" ? "Lead created" : "This business was already in the CRM — details merged");
      qc.invalidateQueries({ queryKey: ["leads"] });
      qc.invalidateQueries({ queryKey: ["nav-counts"] });
      onOpenChange(false);
      form.reset();
      router.push(`/leads/${r.leadId}`);
    },
    onError: (e) => toast.error(e.message),
  });
  const err = form.formState.errors;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Add lead</DialogTitle>
          <DialogDescription>Add at least one of phone, email or website. Duplicates are detected by phone, email and website domain.</DialogDescription>
        </DialogHeader>
        <form id="add-lead" onSubmit={form.handleSubmit((v) => {
          if (!isPhoneOk(v.phone)) return form.setError("phone", { message: "Enter a valid phone number" });
          create.mutate(v);
        })} className="grid gap-3 sm:grid-cols-2" noValidate>
          <Field label="Business name" required error={err.name?.message} className="sm:col-span-2">
            <Input {...form.register("name")} />
          </Field>
          <Field label="Category" error={err.category?.message}>
            <Input {...form.register("category")} placeholder="Restaurant" />
          </Field>
          <Field label="Phone" error={err.phone?.message}>
            <Controller control={form.control} name="phone" render={({ field }) => <PhoneInput value={field.value} onChange={field.onChange} showError={false} />} />
          </Field>
          <Field label="Email" error={err.email?.message}>
            <Input type="email" {...form.register("email")} />
          </Field>
          <Field label="Website" error={err.website?.message}>
            <Input {...form.register("website")} placeholder="https://" />
          </Field>
          <Field label="Address" error={err.address?.message} className="sm:col-span-2">
            <Input {...form.register("address")} />
          </Field>
          <Field label="City">
            <Input {...form.register("city")} />
          </Field>
          <Field label="Country">
            <Input {...form.register("country")} />
          </Field>
        </form>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="submit" form="add-lead" disabled={create.isPending}>
            {create.isPending && <Loader2 className="animate-spin" />} Add lead
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

type ImportResult = { created: number; merged: number; alreadyInCrm: number; skipped: number; errors: string[] };

export function ImportLeadsDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const qc = useQueryClient();
  const [file, setFile] = useState<File | null>(null);
  const [result, setResult] = useState<ImportResult | null>(null);
  const upload = useMutation({
    mutationFn: () => {
      const fd = new FormData();
      fd.append("file", file!);
      return api.post<ImportResult>("/api/leads/import", fd);
    },
    onSuccess: (r) => {
      setResult(r);
      qc.invalidateQueries({ queryKey: ["leads"] });
      qc.invalidateQueries({ queryKey: ["nav-counts"] });
      qc.invalidateQueries({ queryKey: ["lead-facets"] });
    },
    onError: (e) => toast.error(e.message),
  });

  function downloadSample() {
    const csv = "Business Name,Category,Address,City,State,Country,Phone,Email,Website\nSample Bistro,Restaurant,1 Main St,New York,NY,United States,+1 212 555 0100,hello@samplebistro.com,https://samplebistro.com\n";
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    a.download = "leads-sample.csv";
    a.click();
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        onOpenChange(o);
        if (!o) {
          setFile(null);
          setResult(null);
        }
      }}
    >
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Import leads</DialogTitle>
          <DialogDescription>Upload .xlsx or .csv (max 5 MB, 5,000 rows). Duplicate phones, emails, websites and Place IDs are merged, not duplicated.</DialogDescription>
        </DialogHeader>
        {result ? (
          <div className="grid gap-2 text-sm">
            <div className="grid grid-cols-2 gap-2">
              <Stat label="New leads" value={result.created} tone="text-emerald-700" />
              <Stat label="Merged" value={result.merged} tone="text-sky-700" />
              <Stat label="Already in CRM" value={result.alreadyInCrm} tone="text-violet-700" />
              <Stat label="Skipped" value={result.skipped} tone="text-amber-700" />
            </div>
            {result.errors.length > 0 && <ul className="list-disc rounded-lg bg-rose-50 py-2 pr-2 pl-6 text-xs text-rose-800">{result.errors.map((e) => <li key={e}>{e}</li>)}</ul>}
          </div>
        ) : (
          <label className="flex cursor-pointer flex-col items-center gap-2 rounded-xl border-2 border-dashed px-4 py-8 text-center hover:bg-muted/50">
            <FileSpreadsheet className="size-8 text-green-700" />
            <span className="text-sm font-medium">{file ? file.name : "Choose a spreadsheet"}</span>
            <span className="text-xs text-muted-foreground">Needs a “Business Name” column. Other columns match the export format.</span>
            <input type="file" accept=".xlsx,.csv" className="sr-only" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
          </label>
        )}
        <DialogFooter className="sm:justify-between">
          <Button variant="ghost" onClick={downloadSample}>
            Download sample
          </Button>
          {result ? (
            <Button onClick={() => onOpenChange(false)}>Done</Button>
          ) : (
            <Button onClick={() => upload.mutate()} disabled={!file || upload.isPending}>
              {upload.isPending ? <Loader2 className="animate-spin" /> : <Upload />} Import
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Stat({ label, value, tone }: { label: string; value: number; tone: string }) {
  return (
    <div className="rounded-lg border px-3 py-2">
      <div className={`text-xl font-semibold tabular-nums ${tone}`}>{value}</div>
      <div className="text-xs text-muted-foreground">{label}</div>
    </div>
  );
}

/** The business's Google photo (or its initial when there isn't one). */
export function LeadThumb({ name, photoName, className }: { name: string; photoName?: string | null; className?: string }) {
  return (
    <span className={cn("flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-slate-100 font-semibold text-slate-400", className)}>
      {photoName ? (
        // eslint-disable-next-line @next/next/no-img-element -- redirected Google photo URL, not optimisable
        <img src={`/api/places/photo?name=${encodeURIComponent(photoName)}&w=160`} alt="" loading="lazy" className="size-full object-cover" />
      ) : (
        name.charAt(0).toUpperCase()
      )}
    </span>
  );
}
