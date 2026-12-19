"use client";

import { useState } from "react";

/** An email's HTML, isolated: no scripts, no access to the app; links open in a new tab. */
export function MailFrame({ html }: { html: string }) {
  const [height, setHeight] = useState(160);
  const doc = `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src https: data:; style-src 'unsafe-inline'; font-src https: data:"><base target="_blank"><style>body{margin:0;font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.5;color:#1f2937;word-wrap:break-word}img{max-width:100%;height:auto}blockquote{margin:0 0 0 8px;padding-left:10px;border-left:3px solid #e5e7eb;color:#6b7280}</style></head><body>${html}</body></html>`;
  return (
    <iframe
      title="Email"
      srcDoc={doc}
      sandbox="allow-same-origin allow-popups allow-popups-to-escape-sandbox"
      className="w-full border-0"
      style={{ height }}
      onLoad={(e) => {
        const body = e.currentTarget.contentDocument?.body;
        if (body) setHeight(Math.min(Math.max(body.scrollHeight + 16, 60), 2400));
      }}
    />
  );
}
