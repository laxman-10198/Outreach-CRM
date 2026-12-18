/**
 * Cleans pasted or edited email HTML before it is saved or sent. Email clients don't run scripts anyway; this is
 * defence in depth so stored templates can't carry active content into the CRM (previews are also sandboxed).
 * Keeps layout markup and inline/`<style>` CSS, which email HTML relies on.
 */
export function sanitizeEmailHtml(html: string): string {
  return (
    html
      // Active or embedding elements, with their content.
      .replace(/<(script|iframe|object|embed|applet|frame|frameset|noscript|template)\b[\s\S]*?<\/\1\s*>/gi, "")
      // Their unclosed / self-closing forms, and other tags that can redirect or load code.
      .replace(/<\/?(script|iframe|object|embed|applet|frame|frameset|base|link|form|input|button|textarea|select|meta)\b[^>]*>/gi, "")
      // Inline event handlers: onclick="…", onerror='…', onload=…
      .replace(/\s+on[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, "")
      // javascript:/vbscript:/data:text/html URLs in href/src/action/etc.
      .replace(/\s+(href|src|action|formaction|xlink:href|background)\s*=\s*(["']?)\s*(javascript|vbscript|data:text\/html)[^"'>\s]*\2/gi, ' $1="#"')
      // CSS expressions (old IE) and javascript: inside style attributes.
      .replace(/expression\s*\(|javascript\s*:/gi, "")
  );
}
