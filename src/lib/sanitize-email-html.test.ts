import assert from "node:assert/strict";
import { it } from "node:test";
import { sanitizeEmailHtml } from "./sanitize-email-html";

it("removes scripts, handlers and javascript: links but keeps layout", () => {
  const dirty = `<style>p{color:red}</style><p onclick="x()" style="font-weight:bold">Hi {{name}}</p><script>alert(1)</script><img src=x onerror=alert(1)><a href="javascript:alert(1)">go</a><iframe src="https://evil"></iframe><table><tr><td>ok</td></tr></table>`;
  const clean = sanitizeEmailHtml(dirty);
  assert.doesNotMatch(clean, /script|onerror|onclick|javascript|iframe/i);
  assert.match(clean, /<style>p\{color:red\}<\/style>/);
  assert.match(clean, /<p style="font-weight:bold">Hi \{\{name\}\}<\/p>/);
  assert.match(clean, /<a href="#">go<\/a>/);
  assert.match(clean, /<table><tr><td>ok<\/td><\/tr><\/table>/);
});
