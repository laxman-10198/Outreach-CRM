"use client";
import { useSearchParams } from "next/navigation";

export function UnsubscribedMessage() {
  const error = useSearchParams().get("error");
  return error ? (
    <>
      <h1 className="text-xl font-semibold">This link is no longer valid</h1>
      <p className="mt-2 text-sm text-muted-foreground">Reply to the email with &ldquo;unsubscribe&rdquo; and we&apos;ll remove you right away.</p>
    </>
  ) : (
    <>
      <h1 className="text-xl font-semibold">You&apos;ve been unsubscribed</h1>
      <p className="mt-2 text-sm text-muted-foreground">You won&apos;t receive any more emails from us. Sorry for the interruption.</p>
    </>
  );
}
