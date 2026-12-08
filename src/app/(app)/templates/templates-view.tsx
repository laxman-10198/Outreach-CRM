"use client";

import { useEffect, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { formatDistanceToNow } from "date-fns";
import {
  Copy,
  Eye,
  Layers,
  Loader2,
  Mail,
  MessageCircle,
  Pencil,
  Plus,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import type { z } from "zod";
import { EmptyState } from "@/components/common/empty-state";
import { Field } from "@/components/common/field";
import { PageHeader } from "@/components/common/page-header";
import { SimpleSelect } from "@/components/common/simple-select";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { useMe } from "@/hooks/use-me";
import { useTemplates } from "@/hooks/use-resources";
import { api } from "@/lib/api-client";
import { TEMPLATE_VARIABLES } from "@/lib/constants";
import { emailTemplateSchema } from "@/lib/schemas";
import type { TemplateRow } from "@/lib/types";

const SAMPLE: Record<string, string> = {
  business_name: "Indian Flavors",
  category: "Restaurant",
  city: "New York",
  country: "United States",
  website: "www.indianflavors.com",
  phone: "+1 212 555 0147",
  contact_name: "Indian Flavors",
  sender_name: "Sales Team",
  sender_email: "sales@yourcompany.com",
  unsubscribe_url: "#",
};
const preview = (s?: string) =>
  (s ?? "").replace(
    /\{\{\s*([a-z_]+)\s*\}\}/gi,
    (_, k: string) => SAMPLE[k.toLowerCase()] ?? `{{${k}}}`,
  );

export function TemplatesView() {
  const { has } = useMe();
  const qc = useQueryClient();
  const email = useTemplates("EMAIL");
  const wa = useTemplates("WHATSAPP");
  const [editing, setEditing] = useState<TemplateRow | "new" | null>(null);
  /** Editing a copy: the dialog opens prefilled but saves as a new template of this company. */
  const [copying, setCopying] = useState(false);
  const [viewing, setViewing] = useState<TemplateRow | null>(null);
  const [category, setCategory] = useState("");
  const categories = [
    ...new Set(
      (email.data ?? [])
        .map((t) => t.category)
        .filter((c): c is string => Boolean(c)),
    ),
  ].sort((a, b) =>
    a === "Any business" ? -1 : b === "Any business" ? 1 : a.localeCompare(b),
  );
  const shown = (email.data ?? []).filter(
    (t) => !category || t.category === category,
  );
  const edit = (t: TemplateRow | "new", copy = false) => {
    setCopying(copy);
    setEditing(t);
  };
  const [mapping, setMapping] = useState<TemplateRow | null>(null);
  const remove = useMutation({
    mutationFn: (id: string) => api.del(`/api/templates/${id}`),
    onSuccess: () => (
      toast.success("Template deleted"),
      qc.invalidateQueries({ queryKey: ["templates"] })
    ),
    onError: (e) => toast.error(e.message),
  });
  const manage = has("templates");

  return (
    <div className="space-y-5">
      <PageHeader
        title="Templates"
        description="Reusable messages with personalisation variables."
        actions={
          manage && (
            <Button size="lg" onClick={() => edit("new")}>
              <Plus /> New email template
            </Button>
          )
        }
      />
      <Tabs defaultValue="email">
        <TabsList>
          <TabsTrigger value="email">
            <Mail /> Email ({email.data?.length ?? 0})
          </TabsTrigger>
          <TabsTrigger value="whatsapp">
            <MessageCircle /> WhatsApp ({wa.data?.length ?? 0})
          </TabsTrigger>
        </TabsList>
        <TabsContent value="email" className="mt-4">
          {email.isLoading ? (
            <Skeleton className="h-40" />
          ) : !email.data?.length ? (
            <EmptyState
              icon={Layers}
              title="No email templates"
              description="Create one to use in one-to-one emails and campaigns."
            />
          ) : (
            <div className="space-y-4">
              {categories.length > 1 && (
                <div className="flex flex-wrap gap-1.5">
                  {["", ...categories].map((c) => (
                    <button
                      key={c || "all"}
                      type="button"
                      onClick={() => setCategory(c)}
                      className={`rounded-full border px-3 py-1 text-xs font-medium ${category === c ? "border-primary bg-primary text-primary-foreground" : "bg-white text-slate-700 hover:bg-muted"}`}
                    >
                      {c || `All (${email.data.length})`}
                    </button>
                  ))}
                </div>
              )}
              <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                {shown.map((t) => (
                  <article
                    key={t._id}
                    className="flex flex-col rounded-xl border bg-card p-4 shadow-xs"
                  >
                    <div className="mb-1 flex items-start justify-between gap-2">
                      <h3 className="font-semibold text-slate-900">{t.name}</h3>
                      {t.category && (
                        <span className="rounded bg-slate-100 px-1.5 py-0.5 text-xs">
                          {t.category}
                        </span>
                      )}
                    </div>
                    <p className="text-sm font-medium text-slate-700">
                      {preview(t.subject)}
                    </p>
                    <p className="mt-1 line-clamp-3 flex-1 text-sm text-muted-foreground">
                      {preview(t.html?.replace(/<[^>]+>/g, " "))}
                    </p>
                    <div className="mt-3 flex items-center justify-between gap-2 text-xs text-muted-foreground">
                      <span className="flex items-center gap-1">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => setViewing(t)}
                        >
                          <Eye /> Preview
                        </Button>
                        {manage && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => edit(t, true)}
                            title="Make your own copy to edit"
                          >
                            <Copy /> Make a copy
                          </Button>
                        )}
                      </span>
                      {manage && t.canEdit !== false ? (
                        <span className="flex gap-1">
                          <Button
                            size="icon-sm"
                            variant="ghost"
                            aria-label="Edit"
                            onClick={() => edit(t)}
                          >
                            <Pencil />
                          </Button>
                          <Button
                            size="icon-sm"
                            variant="ghost"
                            aria-label="Delete"
                            onClick={() =>
                              confirm(`Delete “${t.name}”?`) &&
                              remove.mutate(t._id)
                            }
                          >
                            <Trash2 />
                          </Button>
                        </span>
                      ) : (
                        t.platform && (
                          <span className="rounded bg-sky-50 px-1.5 py-0.5 font-medium text-sky-700">
                            Platform template
                          </span>
                        )
                      )}
                    </div>
                  </article>
                ))}
              </div>
            </div>
          )}
        </TabsContent>
        <TabsContent value="whatsapp" className="mt-4">
          {wa.isLoading ? (
            <Skeleton className="h-40" />
          ) : !wa.data?.length ? (
            <EmptyState
              icon={MessageCircle}
              title="No WhatsApp templates"
              description="Create templates in Meta WhatsApp Manager, then sync them from the WhatsApp page."
            />
          ) : (
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {wa.data.map((t) => (
                <article
                  key={t._id}
                  className="flex flex-col rounded-xl border bg-card p-4 shadow-xs"
                >
                  <div className="mb-2 flex items-start justify-between gap-2">
                    <h3 className="font-semibold text-slate-900">{t.name}</h3>
                    <span
                      className={`rounded px-1.5 py-0.5 text-xs font-medium ${t.waStatus === "APPROVED" ? "bg-emerald-100 text-emerald-700" : t.waStatus === "REJECTED" ? "bg-rose-100 text-rose-700" : "bg-amber-100 text-amber-800"}`}
                    >
                      {t.waStatus}
                    </span>
                  </div>
                  <p className="flex-1 rounded-lg bg-green-50 p-3 text-sm whitespace-pre-wrap text-slate-700">
                    {t.waBodyText ?? "(no body text)"}
                  </p>
                  <div className="mt-3 flex items-center justify-between text-xs text-muted-foreground">
                    <span>
                      {t.waCategory} · {t.bodyParams?.length ?? 0} variable(s)
                    </span>
                    {manage &&
                      t.canEdit !== false &&
                      !!t.bodyParams?.length && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => setMapping(t)}
                        >
                          Map variables
                        </Button>
                      )}
                  </div>
                </article>
              ))}
            </div>
          )}
        </TabsContent>
      </Tabs>

      <EmailTemplateDialog
        template={editing}
        copy={copying}
        onClose={() => setEditing(null)}
      />
      <PreviewDialog
        template={viewing}
        onClose={() => setViewing(null)}
        onCopy={
          manage
            ? (t) => {
                setViewing(null);
                edit(t, true);
              }
            : undefined
        }
      />
      <MappingDialog template={mapping} onClose={() => setMapping(null)} />
    </div>
  );
}

type EmailForm = z.input<typeof emailTemplateSchema>;

function PreviewDialog({
  template,
  onClose,
  onCopy,
}: {
  template: TemplateRow | null;
  onClose: () => void;
  onCopy?: (t: TemplateRow) => void;
}) {
  return (
    <Dialog open={!!template} onOpenChange={(o) => !o && onClose()}>
      {template && (
        <DialogContent className="sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>{template.name}</DialogTitle>
            <DialogDescription>
              Subject:{" "}
              <span className="font-medium text-slate-800">
                {preview(template.subject)}
              </span>
              <span className="block text-xs">
                Shown with sample details. When you send, each lead&apos;s own
                name, city and your sender details are filled in.
              </span>
            </DialogDescription>
          </DialogHeader>
          {/* Sandboxed: template HTML never runs scripts. */}
          <iframe
            title="Email preview"
            sandbox=""
            className="h-[60vh] w-full rounded-lg border bg-white"
            srcDoc={preview(template.html)}
          />
          <DialogFooter>
            <Button variant="outline" onClick={onClose}>
              Close
            </Button>
            {onCopy && (
              <Button onClick={() => onCopy(template)}>
                <Copy /> Make a copy to edit
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      )}
    </Dialog>
  );
}

function EmailTemplateDialog({
  template,
  copy,
  onClose,
}: {
  template: TemplateRow | "new" | null;
  copy?: boolean;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const bodyRef = useRef<HTMLTextAreaElement | null>(null);
  const form = useForm<EmailForm>({
    resolver: zodResolver(emailTemplateSchema),
    defaultValues: { name: "", subject: "", html: "" },
  });
  const [tab, setTab] = useState<"edit" | "preview">("edit");

  useEffect(() => {
    if (template === "new")
      form.reset({
        name: "",
        category: "",
        subject: "",
        html: "<p>Hi {{contact_name}},</p>\n<p></p>\n<p>Best regards,<br/>{{sender_name}}</p>",
      });
    else if (template)
      form.reset({
        name: copy ? `${template.name} (my copy)` : template.name,
        category: template.category ?? "",
        subject: template.subject ?? "",
        html: template.html ?? "",
      });
  }, [template, copy, form]);

  const save = useMutation({
    mutationFn: (v: EmailForm) =>
      template && template !== "new" && !copy
        ? api.patch(`/api/templates/${template._id}`, v)
        : api.post("/api/templates", v),
    onSuccess: () => (
      toast.success("Template saved"),
      qc.invalidateQueries({ queryKey: ["templates"] }),
      onClose()
    ),
    onError: (e) => toast.error(e.message),
  });

  function insertVar(key: string) {
    const el = bodyRef.current;
    const token = `{{${key}}}`;
    const current = form.getValues("html") ?? "";
    if (!el) return form.setValue("html", current + token);
    const start = el.selectionStart ?? current.length;
    const next =
      current.slice(0, start) + token + current.slice(el.selectionEnd ?? start);
    form.setValue("html", next, { shouldDirty: true });
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(start + token.length, start + token.length);
    });
  }

  const { ref: htmlRef, ...htmlReg } = form.register("html");
  const e = form.formState.errors;
  return (
    <Dialog open={template !== null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>
            {template === "new"
              ? "New email template"
              : copy
                ? "Make your own copy"
                : "Edit email template"}
          </DialogTitle>
          <DialogDescription>
            HTML is supported. Values are escaped automatically. An unsubscribe
            footer is added if you don&apos;t include one.
          </DialogDescription>
        </DialogHeader>
        <form
          id="tpl"
          className="grid gap-3"
          onSubmit={form.handleSubmit((v) => save.mutate(v))}
          noValidate
        >
          <div className="grid gap-3 sm:grid-cols-[2fr_1fr]">
            <Field label="Name" required error={e.name?.message}>
              <Input
                {...form.register("name")}
                placeholder="Restaurant Introduction"
              />
            </Field>
            <Field label="Category">
              <Input
                {...form.register("category")}
                placeholder="Introduction"
              />
            </Field>
          </div>
          <Field label="Subject" required error={e.subject?.message}>
            <Input {...form.register("subject")} />
          </Field>
          <div className="flex flex-wrap gap-1.5">
            {TEMPLATE_VARIABLES.map((v) => (
              <button
                key={v.key}
                type="button"
                onClick={() => insertVar(v.key)}
                className="rounded-md border bg-muted/50 px-2 py-0.5 text-xs text-slate-700 hover:bg-accent"
                title={v.label}
              >
                {`{{${v.key}}}`}
              </button>
            ))}
          </div>
          <div className="inline-flex w-fit rounded-lg bg-muted p-1 text-sm">
            {(["edit", "preview"] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTab(t)}
                className={`rounded-md px-3 py-1 capitalize ${tab === t ? "bg-white font-medium shadow-sm" : "text-muted-foreground"}`}
              >
                {t}
              </button>
            ))}
          </div>
          {tab === "edit" ? (
            <Field label="Body" required error={e.html?.message}>
              <Textarea
                rows={12}
                className="font-mono text-xs"
                {...htmlReg}
                ref={(el) => {
                  htmlRef(el);
                  bodyRef.current = el;
                }}
              />
            </Field>
          ) : (
            <div className="rounded-lg border bg-white p-4">
              <p className="mb-3 border-b pb-2 text-sm font-semibold">
                {preview(form.watch("subject"))}
              </p>
              {/* Preview of the admin's own template, rendered in a sandboxed frame. */}
              <iframe
                title="Preview"
                sandbox=""
                className="h-96 w-full"
                srcDoc={`<div style="font-family:system-ui;font-size:14px;line-height:1.5">${preview(form.watch("html"))}</div>`}
              />
            </div>
          )}
        </form>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="tpl" disabled={save.isPending}>
            {save.isPending && <Loader2 className="animate-spin" />} Save
            template
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function MappingDialog({
  template,
  onClose,
}: {
  template: TemplateRow | null;
  onClose: () => void;
}) {
  return (
    <Dialog open={!!template} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        {template && (
          <MappingBody
            key={template._id}
            template={template}
            onClose={onClose}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function MappingBody({
  template,
  onClose,
}: {
  template: TemplateRow;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const [params, setParams] = useState<string[]>(template.bodyParams ?? []);
  const save = useMutation({
    mutationFn: () =>
      api.patch(`/api/templates/${template._id}`, { bodyParams: params }),
    onSuccess: () => (
      toast.success("Variables mapped"),
      qc.invalidateQueries({ queryKey: ["templates"] }),
      onClose()
    ),
    onError: (e) => toast.error(e.message),
  });
  const options = TEMPLATE_VARIABLES.filter(
    (v) => v.key !== "unsubscribe_url",
  ).map((v) => ({ value: `{{${v.key}}}`, label: v.label }));
  return (
    <>
      <DialogHeader>
        <DialogTitle>Map template variables</DialogTitle>
        <DialogDescription>
          Choose which lead field fills each numbered placeholder in “
          {template.name}”.
        </DialogDescription>
      </DialogHeader>
      {template.waBodyText && (
        <p className="rounded-lg bg-green-50 p-3 text-sm whitespace-pre-wrap">
          {template.waBodyText}
        </p>
      )}
      <div className="grid gap-2">
        {params.map((p, i) => (
          <label
            key={i}
            className="grid grid-cols-[3rem_1fr] items-center gap-2 text-sm"
          >
            <code className="text-muted-foreground">{`{{${i + 1}}}`}</code>
            <SimpleSelect
              value={p}
              onChange={(v) =>
                setParams((ps) => ps.map((x, j) => (j === i ? v : x)))
              }
              options={options}
            />
          </label>
        ))}
      </div>
      <DialogFooter>
        <Button variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button
          onClick={() => save.mutate()}
          disabled={save.isPending || params.some((p) => !p)}
        >
          {save.isPending && <Loader2 className="animate-spin" />} Save
        </Button>
      </DialogFooter>
    </>
  );
}
