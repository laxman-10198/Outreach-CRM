"use client";

import { useRef, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Loader2, Paperclip, Send, Smile, StickyNote, X } from "lucide-react";
import { toast } from "sonner";
import { SimpleSelect } from "@/components/common/simple-select";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Textarea } from "@/components/ui/textarea";
import { useTemplates } from "@/hooks/use-resources";
import { api } from "@/lib/api-client";
import { WA_MEDIA_RULES } from "@/lib/constants";
import { cn } from "@/lib/utils";
import { WindowBadge } from "./chat-panel";
import type { ChatMessage, ConversationRow } from "./types";

const EMOJIS = "😀 😃 😄 😁 😊 🙂 😉 😍 🤩 😘 🤗 🤔 😐 😅 😂 🤣 😢 😭 😮 😎 🙏 👍 👎 👌 ✌️ 👏 🙌 💪 🤝 👋 ❤️ 💙 💚 🔥 ⭐ ✨ 🎉 🎁 ✅ ❌ ⚠️ ⏰ 📅 📞 📍 💼 💰 📈 📄 📷 🚀".split(" ");
const ACCEPT = Object.values(WA_MEDIA_RULES).flatMap((r) => r.mimes).join(",");

/**
 * Message box. Inside the 24-hour window: text, emoji, attachments and replies. Outside it: approved templates only.
 * "Note" mode writes an internal note that only staff see.
 */
export function Composer({
  conversation: c,
  replyTo,
  onClearReply,
  onSent,
  disabledReason,
}: {
  conversation: ConversationRow;
  replyTo: ChatMessage | null;
  onClearReply: () => void;
  onSent: () => void;
  disabledReason: string | null;
}) {
  const [mode, setMode] = useState<"message" | "template" | "note">(c.windowOpen ? "message" : "template");
  const [text, setText] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [templateId, setTemplateId] = useState("");
  const fileInput = useRef<HTMLInputElement>(null);
  const area = useRef<HTMLTextAreaElement>(null);
  const templates = useTemplates("WHATSAPP", true);
  const effectiveMode = mode === "message" && !c.windowOpen ? "template" : mode;

  const send = useMutation({
    mutationFn: async () => {
      const url = `/api/whatsapp/conversations/${c.id}/messages`;
      if (effectiveMode === "note") return api.post(url, { type: "note", text });
      if (effectiveMode === "template") return api.post(url, { type: "template", templateId });
      if (file) {
        const form = new FormData();
        form.set("file", file);
        if (text.trim()) form.set("caption", text.trim());
        if (replyTo?.providerMessageId) form.set("replyTo", replyTo.providerMessageId);
        return api.post(url, form);
      }
      return api.post(url, { type: "text", text, replyTo: replyTo?.providerMessageId ?? undefined });
    },
    onSuccess: () => {
      setText("");
      setFile(null);
      setTemplateId("");
      onSent();
    },
    onError: (e) => toast.error(e.message),
  });

  const insertEmoji = (e: string) => {
    const el = area.current;
    if (!el) return setText((t) => t + e);
    const start = el.selectionStart ?? text.length;
    const end = el.selectionEnd ?? text.length;
    setText(text.slice(0, start) + e + text.slice(end));
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(start + e.length, start + e.length);
    });
  };

  const canSend =
    !send.isPending &&
    (effectiveMode === "note"
      ? !!text.trim()
      : !disabledReason && c.canReply && (effectiveMode === "template" ? !!templateId : !!text.trim() || !!file));

  const tpl = templates.data?.find((t) => t._id === templateId);

  return (
    <div className="border-t bg-white px-3 py-2">
      <div className="mb-1.5 flex flex-wrap items-center gap-2">
        <div className="inline-flex rounded-md bg-muted p-0.5 text-xs">
          {(
            [
              ["message", "Message"],
              ["template", "Template"],
              ["note", "Internal note"],
            ] as const
          ).map(([k, label]) => (
            <button
              key={k}
              type="button"
              disabled={k === "message" && !c.windowOpen}
              onClick={() => setMode(k)}
              className={cn("rounded px-2.5 py-1 font-medium disabled:opacity-40", effectiveMode === k ? "bg-white shadow-xs" : "text-muted-foreground")}
              title={k === "message" && !c.windowOpen ? "The 24-hour window is closed" : undefined}
            >
              {label}
            </button>
          ))}
        </div>
        <WindowBadge open={c.windowOpen} expiresAt={c.windowExpiresAt} />
        {!c.canReply && effectiveMode !== "note" && <span className="text-xs text-rose-700">Assigned to {c.assignee?.name ?? "another employee"}: you can add notes only.</span>}
      </div>

      {replyTo && effectiveMode === "message" && (
        <div className="mb-1.5 flex items-start gap-2 rounded-md border-l-4 border-green-600 bg-muted px-2 py-1 text-xs">
          <span className="line-clamp-2 flex-1 text-slate-600">Replying to: {replyTo.text ?? replyTo.media?.filename ?? `[${replyTo.type}]`}</span>
          <button type="button" onClick={onClearReply} aria-label="Cancel reply">
            <X className="size-3.5" />
          </button>
        </div>
      )}
      {file && effectiveMode === "message" && (
        <div className="mb-1.5 flex items-center gap-2 rounded-md bg-muted px-2 py-1 text-xs">
          <Paperclip className="size-3.5" />
          <span className="flex-1 truncate">
            {file.name} · {(file.size / 1024 / 1024).toFixed(1)} MB {text.trim() ? "(the text is sent as its caption)" : ""}
          </span>
          <button type="button" onClick={() => setFile(null)} aria-label="Remove attachment">
            <X className="size-3.5" />
          </button>
        </div>
      )}

      {effectiveMode === "template" ? (
        <div className="flex flex-col gap-2 sm:flex-row sm:items-start">
          <div className="flex-1 space-y-1">
            <SimpleSelect
              value={templateId}
              onChange={setTemplateId}
              placeholder={templates.data?.length ? "Pick an approved template" : "No approved templates — sync them under WhatsApp Settings"}
              options={(templates.data ?? []).map((t) => ({ value: t._id, label: `${t.name}${t.waLanguage ? ` (${t.waLanguage})` : ""}` }))}
            />
            {tpl && <p className="line-clamp-3 rounded-md bg-muted px-2 py-1 text-xs whitespace-pre-wrap text-slate-600">{tpl.waBodyText ?? tpl.waName}{tpl.waCategory ? ` · ${tpl.waCategory}` : ""}</p>}
          </div>
          <Button className="bg-green-600 hover:bg-green-600/90" disabled={!canSend} onClick={() => send.mutate()}>
            {send.isPending ? <Loader2 className="animate-spin" /> : <Send />} Send template
          </Button>
        </div>
      ) : (
        <div className="flex items-end gap-1.5">
          {effectiveMode === "message" && (
            <>
              <Popover>
                <PopoverTrigger render={<Button variant="ghost" size="icon" aria-label="Emoji" />}>
                  <Smile />
                </PopoverTrigger>
                <PopoverContent align="start" className="grid w-72 grid-cols-9 gap-0.5 p-2">
                  {EMOJIS.map((e) => (
                    <button key={e} type="button" className="rounded p-1 text-lg hover:bg-muted" onClick={() => insertEmoji(e)}>
                      {e}
                    </button>
                  ))}
                </PopoverContent>
              </Popover>
              <Button variant="ghost" size="icon" aria-label="Attach a file" onClick={() => fileInput.current?.click()}>
                <Paperclip />
              </Button>
              <input
                ref={fileInput}
                type="file"
                accept={ACCEPT}
                className="hidden"
                onChange={(e) => {
                  setFile(e.target.files?.[0] ?? null);
                  e.target.value = "";
                }}
              />
            </>
          )}
          {effectiveMode === "note" && <StickyNote className="mb-2.5 size-5 shrink-0 text-yellow-600" />}
          <Textarea
            ref={area}
            rows={1}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                if (canSend) send.mutate();
              }
            }}
            placeholder={effectiveMode === "note" ? "Internal note — only your team sees this" : file ? "Add a caption (optional)" : "Type a message"}
            className={cn("max-h-40 min-h-10 flex-1 resize-none", effectiveMode === "note" && "bg-yellow-50")}
            maxLength={4096}
          />
          <Button size="icon" className={effectiveMode === "note" ? "" : "bg-green-600 hover:bg-green-600/90"} disabled={!canSend} onClick={() => send.mutate()} aria-label="Send">
            {send.isPending ? <Loader2 className="animate-spin" /> : <Send />}
          </Button>
        </div>
      )}
    </div>
  );
}
