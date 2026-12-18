"use client";

import { useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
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
  Share2,
  UserRound,
  Users,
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
import { useMe } from "@/hooks/use-me";
import { useTemplates } from "@/hooks/use-resources";
import { api } from "@/lib/api-client";
import { TEMPLATE_VARIABLES } from "@/lib/constants";
import { cn } from "@/lib/utils";
import { emailTemplateSchema } from "@/lib/schemas";
import { EmailEditor, STARTER_LAYOUTS, fillSample } from "@/components/templates/email-editor";
import type { TemplateRow } from "@/lib/types";

const preview = fillSample;

export function TemplatesView() {
  const { has, isAdmin, isCompanyAdmin } = useMe();
  const [owner, setOwner] = useState<"all" | "team" | "mine" | "employees">("all");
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
    (t) =>
      (!category || t.category === category) &&
      (owner === "all" ||
        (owner === "team" && !t.personal) ||
        (owner === "mine" && t.mine) ||
        (owner === "employees" && t.personal && !t.mine)),
  );
  const share = useMutation({
    mutationFn: ({ id, shared }: { id: string; shared: boolean }) =>
      api.patch(`/api/templates/${id}`, { shared }),
    onSuccess: (_, v) => (
      toast.success(v.shared ? "Shared with the whole team" : "Made personal again"),
      qc.invalidateQueries({ queryKey: ["templates"] })
    ),
    onError: (e) => toast.error(e.message),
  });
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
        description={
          isCompanyAdmin
            ? "Team templates are shared with everyone in your company. Employees you allow (Templates switch on Users) can make their own; you see theirs and can share them with the team."
            : manage
              ? "Use your team's templates, or make your own: only you (and your Company Admin) see templates you create."
              : "Reusable messages with personalisation variables."
        }
        actions={
          manage && (
            <Button size="lg" onClick={() => edit("new")}>
              <Plus /> {isAdmin ? "New team template" : "New template"}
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
              <div className="inline-flex rounded-lg bg-muted p-1 text-sm">
                {(
                  [
                    ["all", "All"],
                    ["team", "Team"],
                    ...(isAdmin ? [["employees", "Employees'"]] : manage ? [["mine", "Mine"]] : []),
                  ] as [typeof owner, string][]
                ).map(([k, l]) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setOwner(k)}
                    className={cn("rounded-md px-3 py-1", owner === k ? "bg-white font-medium shadow-sm" : "text-muted-foreground")}
                  >
                    {l}
                  </button>
                ))}
              </div>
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
                    <p className="mb-1 text-xs">
                      {t.platform ? (
                        <span className="rounded bg-sky-50 px-1.5 py-0.5 font-medium text-sky-700">Platform</span>
                      ) : t.personal ? (
                        <span className="inline-flex items-center gap-1 rounded bg-violet-50 px-1.5 py-0.5 font-medium text-violet-700">
                          <UserRound className="size-3" /> {t.mine ? "My template" : `${t.owner?.name}'s template`}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded bg-emerald-50 px-1.5 py-0.5 font-medium text-emerald-700">
                          <Users className="size-3" /> Team template
                        </span>
                      )}
                    </p>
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
                          {isAdmin && !t.platform && (
                            <Button
                              size="icon-sm"
                              variant="ghost"
                              aria-label={t.personal ? "Share with team" : "Make personal"}
                              title={t.personal ? "Share with the whole team" : "Give back to its author as a personal template"}
                              disabled={share.isPending}
                              onClick={() => share.mutate({ id: t._id, shared: !!t.personal })}
                            >
                              <Share2 className={t.personal ? "" : "text-emerald-600"} />
                            </Button>
                          )}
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
  return (
    <Dialog open={template !== null} onOpenChange={(o) => !o && onClose()}>
      {template !== null && (
        <EmailTemplateForm key={`${template === "new" ? "new" : template._id}-${copy ? "copy" : "edit"}`} template={template} copy={copy} onClose={onClose} />
      )}
    </Dialog>
  );
}

function EmailTemplateForm({
  template,
  copy,
  onClose,
}: {
  template: TemplateRow | "new";
  copy?: boolean;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const { isAdmin } = useMe();
  const form = useForm<EmailForm>({
    resolver: zodResolver(emailTemplateSchema),
    defaultValues:
      template === "new"
        ? { name: "", category: "", subject: "", html: STARTER_LAYOUTS[1].html }
        : {
            name: copy ? `${template.name} (my copy)` : template.name,
            category: template.category ?? "",
            subject: template.subject ?? "",
            html: template.html ?? "",
          },
  });
  const html = useWatch({ control: form.control, name: "html" }) ?? "";
  // Remounts the editor when a starter layout replaces its content.
  const [editorKey, setEditorKey] = useState(0);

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

  const startFrom = (key: string) => {
    const layout = STARTER_LAYOUTS.find((l) => l.key === key);
    if (!layout) return;
    if (html.replace(/<[^>]+>/g, "").trim() && !confirm("Replace the current content with this layout?")) return;
    form.setValue("html", layout.html, { shouldDirty: true });
    setEditorKey((k) => k + 1);
  };

  const e = form.formState.errors;
  const isNew = template === "new" || copy;
  const editingOthers = template !== "new" && !copy && template.personal && !template.mine;
  return (
      <DialogContent className="sm:max-w-5xl">
        <DialogHeader>
          <DialogTitle>
            {template === "new"
              ? isAdmin
                ? "New team template"
                : "New template"
              : copy
                ? "Make your own copy"
                : "Edit email template"}
          </DialogTitle>
          <DialogDescription>
            {isNew
              ? isAdmin
                ? "Shared with everyone in your company. "
                : "Personal: only you and your Company Admin see it. "
              : editingOthers
                ? `${template.owner?.name}'s personal template. `
                : ""}
            Write it in the visual editor, or paste ready-made HTML in the HTML tab. Variables like {"{{name}}"} are
            filled per recipient; an unsubscribe footer is added if you don&apos;t include one.
          </DialogDescription>
        </DialogHeader>
        <form
          id="tpl"
          className="grid gap-3"
          onSubmit={form.handleSubmit((v) => save.mutate(v))}
          noValidate
        >
          <div className="grid gap-3 sm:grid-cols-[2fr_1fr_1fr]">
            <Field label="Name" required error={e.name?.message}>
              <Input {...form.register("name")} placeholder="Restaurant introduction" />
            </Field>
            <Field label="Category">
              <Input {...form.register("category")} placeholder="Introduction" />
            </Field>
            <Field label="Start from">
              <SimpleSelect
                value=""
                placeholder="Pick a layout…"
                onChange={startFrom}
                options={STARTER_LAYOUTS.map((l) => ({ value: l.key, label: l.label }))}
              />
            </Field>
          </div>
          <Field label="Subject" required error={e.subject?.message} hint="Variables work here too, e.g. A quick idea for {{company}}">
            <Input {...form.register("subject")} />
          </Field>
          <Field label="Body" required error={e.html?.message}>
            <EmailEditor
              key={editorKey}
              value={html}
              onChange={(v) => form.setValue("html", v, { shouldDirty: true, shouldValidate: form.formState.isSubmitted })}
              height={380}
            />
          </Field>
        </form>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="tpl" disabled={save.isPending}>
            {save.isPending && <Loader2 className="animate-spin" />} Save template
          </Button>
        </DialogFooter>
      </DialogContent>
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
