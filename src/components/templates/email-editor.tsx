"use client";

import { useRef, useState } from "react";
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Bold,
  Code2,
  Eye,
  FileUp,
  Image as ImageIcon,
  Italic,
  Link as LinkIcon,
  List,
  ListOrdered,
  Minus,
  Monitor,
  MousePointerClick,
  PenLine,
  Redo2,
  RemoveFormatting,
  Smartphone,
  Strikethrough,
  Type,
  Underline,
  Undo2,
  Unlink,
} from "lucide-react";
import { toast } from "sonner";
import { SimpleSelect } from "@/components/common/simple-select";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { TEMPLATE_VARIABLES } from "@/lib/constants";
import { cn } from "@/lib/utils";

/** Sample values used in previews. */
export const SAMPLE_VARS: Record<string, string> = {
  name: "Priya Sharma",
  company: "Indian Flavors",
  employee_name: "Rahul (Sales)",
  business_name: "Indian Flavors",
  category: "Restaurant",
  city: "New York",
  country: "United States",
  website: "www.indianflavors.com",
  phone: "+1 212 555 0147",
  contact_name: "Priya Sharma",
  sender_name: "Sales Team",
  sender_email: "sales@yourcompany.com",
  unsubscribe_url: "#",
};
export const fillSample = (s?: string) => (s ?? "").replace(/\{\{\s*([a-z_]+)\s*\}\}/gi, (_, k: string) => SAMPLE_VARS[k.toLowerCase()] ?? `{{${k}}}`);

const isFullDocument = (html: string) => /<html[\s>]|<!doctype/i.test(html);
/** Fragments are shown in a simple email-like page; full documents (pasted HTML emails) are shown as they are. */
const asDocument = (html: string, editable = false) =>
  isFullDocument(html)
    ? html
    : `<!DOCTYPE html><html><head><meta charset="utf-8"><style>body{margin:0;padding:16px;font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.55;color:#1f2937}img{max-width:100%}${editable ? "body{min-height:calc(100vh - 32px);outline:none}" : ""}</style></head><body>${html}</body></html>`;

const SAFE_URL = /^(https?:\/\/|mailto:|tel:|\{\{)/i;
const escapeAttr = (s: string) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");

type Mode = "simple" | "visual" | "html" | "preview";
const inFrame = (m: Mode) => m === "simple" || m === "visual";

/** The few tools of the simple (Gmail-like) editor. */
const SIMPLE_TOOLS: ToolId[] = ["bold", "italic", "underline", "insertUnorderedList", "insertOrderedList", "link", "removeFormat"];

type ToolId =
  | "undo" | "redo" | "bold" | "italic" | "underline" | "strikeThrough"
  | "justifyLeft" | "justifyCenter" | "justifyRight" | "insertUnorderedList" | "insertOrderedList"
  | "link" | "unlink" | "image" | "button" | "insertHorizontalRule" | "removeFormat";

const TOOLS: { icon: typeof Bold; label: string; id: ToolId }[][] = [
  [
    { icon: Undo2, label: "Undo", id: "undo" },
    { icon: Redo2, label: "Redo", id: "redo" },
  ],
  [
    { icon: Bold, label: "Bold", id: "bold" },
    { icon: Italic, label: "Italic", id: "italic" },
    { icon: Underline, label: "Underline", id: "underline" },
    { icon: Strikethrough, label: "Strikethrough", id: "strikeThrough" },
  ],
  [
    { icon: AlignLeft, label: "Align left", id: "justifyLeft" },
    { icon: AlignCenter, label: "Center", id: "justifyCenter" },
    { icon: AlignRight, label: "Align right", id: "justifyRight" },
    { icon: List, label: "Bulleted list", id: "insertUnorderedList" },
    { icon: ListOrdered, label: "Numbered list", id: "insertOrderedList" },
  ],
  [
    { icon: LinkIcon, label: "Link", id: "link" },
    { icon: Unlink, label: "Remove link", id: "unlink" },
    { icon: ImageIcon, label: "Image (from a link)", id: "image" },
    { icon: MousePointerClick, label: "Button", id: "button" },
    { icon: Minus, label: "Divider", id: "insertHorizontalRule" },
    { icon: RemoveFormatting, label: "Clear formatting", id: "removeFormat" },
  ],
];

/**
 * Email body editor: a visual (rich text) editor, a raw HTML box for pasting ready-made HTML, and a preview.
 * With `simple`, it opens as a plain writing box with a few tools (like Gmail's), and can be switched to the
 * full visual editor or HTML for a designed email.
 * The visual editor edits the email inside a sandboxed frame with scripts disabled, so pasted HTML can never
 * run code in the CRM; the saved HTML is also cleaned on the server.
 * To replace the content from outside (e.g. a starter layout), remount it with a new `key`.
 */
export function EmailEditor({
  value,
  onChange,
  height = 420,
  className,
  simple = false,
  start,
  fill = false,
}: {
  value: string;
  onChange: (html: string) => void;
  height?: number;
  className?: string;
  /** Start as a simple writing box (compose window), with the full editor one click away. */
  simple?: boolean;
  /** Open in this mode instead (e.g. the visual editor once a designed template is loaded). */
  start?: Mode;
  /** The simple editor grows to fill its (flex) parent, like Gmail's compose window. */
  fill?: boolean;
}) {
  const [mode, setMode] = useState<Mode>(start ?? (simple ? "simple" : "visual"));
  // The visual frame is (re)loaded from this snapshot only when entering visual mode, so typing never resets it.
  const [seed, setSeed] = useState(() => value);
  const [seedKey, setSeedKey] = useState(0);
  const frame = useRef<HTMLIFrameElement>(null);
  const full = useRef(isFullDocument(value));
  const fileInput = useRef<HTMLInputElement>(null);
  const [device, setDevice] = useState<"desktop" | "mobile">("desktop");

  const switchTo = (m: Mode) => {
    // Entering an editable frame (or moving between the simple and full one): load it with the current text.
    if (inFrame(m) && m !== mode) {
      full.current = isFullDocument(value);
      setSeed(value);
      setSeedKey((k) => k + 1);
    }
    setMode(m);
  };

  const doc = () => frame.current?.contentDocument ?? null;
  const serialize = () => {
    const d = doc();
    if (!d) return value;
    return full.current ? `<!DOCTYPE html>\n${d.documentElement.outerHTML}` : d.body.innerHTML;
  };
  const emit = () => onChange(serialize());

  const onFrameLoad = () => {
    const d = doc();
    if (!d) return;
    d.designMode = "on";
    try {
      d.execCommand("styleWithCSS", false, "true"); // inline styles: what email clients understand
      d.execCommand("defaultParagraphSeparator", false, "p");
    } catch {
      // older browsers
    }
    d.addEventListener("input", emit);
    // Links inside the editor must not navigate.
    d.addEventListener("click", (e) => (e.target as HTMLElement)?.closest?.("a") && e.preventDefault());
  };

  const exec = (cmd: string, arg?: string) => {
    const d = doc();
    if (!d) return;
    frame.current?.contentWindow?.focus();
    d.execCommand(cmd, false, arg);
    emit();
  };

  const askUrl = (label: string, initial = "https://") => {
    const url = window.prompt(label, initial)?.trim();
    if (!url) return null;
    if (!SAFE_URL.test(url)) {
      toast.error("Use a full link starting with https://, mailto: or tel:");
      return null;
    }
    return url;
  };

  const runTool = (id: ToolId) => {
    switch (id) {
      case "link": {
        const url = askUrl("Link address");
        if (url) exec("createLink", url);
        return;
      }
      case "image": {
        const url = askUrl("Image address (a public https:// link)");
        if (url) exec("insertHTML", `<img src="${escapeAttr(url)}" alt="" style="max-width:100%;height:auto" />`);
        return;
      }
      case "button": {
        const url = askUrl("Where should the button go?");
        if (!url) return;
        const text = window.prompt("Button text", "Book a call")?.trim() || "Learn more";
        exec(
          "insertHTML",
          `<p><a href="${escapeAttr(url)}" style="display:inline-block;padding:11px 20px;background:#2563eb;color:#ffffff;border-radius:6px;text-decoration:none;font-weight:600">${escapeAttr(text)}</a></p><p></p>`,
        );
        return;
      }
      default:
        exec(id);
    }
  };

  const insertVariable = (key: string) => {
    if (!key) return;
    const token = `{{${key}}}`;
    if (inFrame(mode)) return exec("insertText", token);
    onChange(value + token);
  };

  const loadFile = async (f: File | undefined) => {
    if (!f) return;
    if (f.size > 190_000) return toast.error("That file is too large for a template (max ~190 KB of HTML)");
    onChange(await f.text());
    toast.success(`Loaded ${f.name}`);
  };

  const modes = (
    <div className="inline-flex rounded-md bg-muted p-0.5 text-xs" role="tablist" aria-label="Editor">
      {(
        [
          ...(simple ? ([["simple", "Simple", Type]] as const) : []),
          ["visual", "Visual editor", PenLine],
          ["html", "HTML", Code2],
          ["preview", "Preview", Eye],
        ] as const
      ).map(([m, label, Icon]) => (
        <button
          key={m}
          type="button"
          role="tab"
          aria-selected={mode === m}
          onClick={() => switchTo(m)}
          className={cn("flex items-center gap-1 rounded px-2.5 py-1 font-medium", mode === m ? "bg-white shadow-xs" : "text-muted-foreground hover:text-foreground")}
        >
          <Icon className="size-3.5" /> {label}
        </button>
      ))}
    </div>
  );
  const toolButton = (id: ToolId) => {
    const t = TOOLS.flat().find((x) => x.id === id)!;
    return (
      <button
        key={t.id}
        type="button"
        title={t.label}
        aria-label={t.label}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => runTool(t.id)}
        className="rounded p-1.5 text-slate-600 hover:bg-muted hover:text-slate-900"
      >
        <t.icon className="size-4" />
      </button>
    );
  };
  const grow = fill && mode === "simple";
  const editFrame = (
    // allow-same-origin without allow-scripts: we can edit the document, nothing inside it can run.
    <iframe
      key={seedKey}
      ref={frame}
      title="Email editor"
      sandbox="allow-same-origin"
      srcDoc={asDocument(seed, true)}
      onLoad={onFrameLoad}
      className={cn("block w-full bg-white", grow && "min-h-0 flex-1")}
      style={grow ? undefined : { height }}
    />
  );

  if (mode === "simple") {
    return (
      <div className={cn("overflow-hidden bg-white", grow && "flex min-h-40 flex-col", className)}>
        {editFrame}
        <div className="flex flex-wrap items-center gap-0.5 border-t px-1 py-1">
          {SIMPLE_TOOLS.map(toolButton)}
          <span className="ml-auto">{modes}</span>
        </div>
      </div>
    );
  }

  return (
    <div className={cn("overflow-hidden rounded-lg border bg-white", className)}>
      <div className="flex flex-wrap items-center gap-2 border-b bg-muted/40 px-2 py-1.5">
        {modes}
        <SimpleSelect
          className="h-7 w-48 text-xs"
          aria-label="Insert a variable"
          value=""
          placeholder="Insert variable…"
          onChange={insertVariable}
          options={TEMPLATE_VARIABLES.map((v) => ({ value: v.key, label: `{{${v.key}}} · ${v.label}` }))}
        />
        {mode === "html" && (
          <>
            <Button type="button" size="sm" variant="outline" className="h-7" onClick={() => fileInput.current?.click()}>
              <FileUp /> Upload .html
            </Button>
            <input ref={fileInput} type="file" accept=".html,.htm,text/html" className="hidden" onChange={(e) => (loadFile(e.target.files?.[0]), (e.target.value = ""))} />
          </>
        )}
        {mode === "preview" && (
          <div className="ml-auto inline-flex rounded-md bg-muted p-0.5">
            {(
              [
                ["desktop", Monitor],
                ["mobile", Smartphone],
              ] as const
            ).map(([d, Icon]) => (
              <button key={d} type="button" aria-label={d} onClick={() => setDevice(d)} className={cn("rounded px-2 py-1", device === d ? "bg-white shadow-xs" : "text-muted-foreground")}>
                <Icon className="size-3.5" />
              </button>
            ))}
          </div>
        )}
      </div>

      {mode === "visual" && (
        <>
          <div className="flex flex-wrap items-center gap-0.5 border-b px-1.5 py-1">
            <SimpleSelect
              className="h-7 w-32 text-xs"
              aria-label="Text style"
              value=""
              placeholder="Text style"
              onChange={(v) => v && exec("formatBlock", v)}
              options={[
                { value: "p", label: "Paragraph" },
                { value: "h1", label: "Heading 1" },
                { value: "h2", label: "Heading 2" },
                { value: "h3", label: "Heading 3" },
                { value: "blockquote", label: "Quote" },
              ]}
            />
            <SimpleSelect
              className="h-7 w-24 text-xs"
              aria-label="Text size"
              value=""
              placeholder="Size"
              onChange={(v) => v && exec("fontSize", v)}
              options={[
                { value: "2", label: "Small" },
                { value: "3", label: "Normal" },
                { value: "4", label: "Large" },
                { value: "5", label: "Larger" },
                { value: "6", label: "Huge" },
              ]}
            />
            <label className="flex h-7 cursor-pointer items-center gap-1 rounded px-1.5 text-xs text-muted-foreground hover:bg-muted" title="Text colour">
              A
              <input type="color" className="size-4 cursor-pointer border-0 bg-transparent p-0" defaultValue="#1f2937" onChange={(e) => exec("foreColor", e.target.value)} />
            </label>
            <label className="flex h-7 cursor-pointer items-center gap-1 rounded px-1.5 text-xs text-muted-foreground hover:bg-muted" title="Highlight">
              <span className="rounded bg-yellow-200 px-0.5 text-slate-800">A</span>
              <input type="color" className="size-4 cursor-pointer border-0 bg-transparent p-0" defaultValue="#fef08a" onChange={(e) => exec("hiliteColor", e.target.value)} />
            </label>
            {TOOLS.map((group, i) => (
              <span key={i} className="flex items-center gap-0.5 border-l pl-1">
                {group.map((t) => toolButton(t.id))}
              </span>
            ))}
          </div>
          {editFrame}
        </>
      )}

      {mode === "html" && (
        <div className="grid md:grid-cols-2">
          <Textarea
            value={value}
            onChange={(e) => onChange(e.target.value)}
            spellCheck={false}
            placeholder="Paste your HTML email here: a full document (e.g. exported from Mailchimp, Stripo or Canva) or just the body content."
            className="rounded-none border-0 border-r font-mono text-xs focus-visible:ring-0"
            style={{ height, resize: "none" }}
          />
          <iframe title="Live preview" sandbox="" srcDoc={asDocument(fillSample(value))} className="hidden w-full bg-white md:block" style={{ height }} />
        </div>
      )}

      {mode === "preview" && (
        <div className="flex justify-center bg-slate-100 p-3">
          <iframe
            title="Email preview"
            sandbox=""
            srcDoc={asDocument(fillSample(value))}
            className="rounded-md border bg-white shadow-sm transition-all"
            style={{ height, width: device === "mobile" ? 390 : "100%" }}
          />
        </div>
      )}
    </div>
  );
}

/** Starting layouts for a new template. */
export const STARTER_LAYOUTS: { key: string; label: string; html: string }[] = [
  { key: "blank", label: "Blank", html: "<p></p>" },
  {
    key: "letter",
    label: "Simple letter",
    html: "<p>Hi {{name}},</p><p>I'm {{employee_name}} from our team. I came across {{company}} in {{city}} and wanted to reach out.</p><p></p><p>Best regards,<br>{{employee_name}}</p>",
  },
  {
    key: "offer",
    label: "Offer with button",
    html: `<div style="max-width:600px;margin:0 auto;font-family:Arial,Helvetica,sans-serif;color:#1f2937"><h2 style="color:#0f2a4a">A quick idea for {{company}}</h2><p>Hi {{name}},</p><p>We help businesses in {{city}} get more customers online. Here's what we can do for you:</p><ul><li>A faster, mobile-friendly website</li><li>Google Maps and search visibility</li><li>WhatsApp and email follow-ups that run themselves</li></ul><p><a href="https://example.com" style="display:inline-block;padding:11px 20px;background:#2563eb;color:#ffffff;border-radius:6px;text-decoration:none;font-weight:600">Book a free call</a></p><p>Thanks,<br>{{employee_name}}</p></div>`,
  },
];
