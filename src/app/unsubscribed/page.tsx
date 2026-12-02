import { Suspense } from "react";
import { UnsubscribedMessage } from "./message";

export const metadata = { title: "Unsubscribed" };

export default function UnsubscribedPage() {
  return (
    <div className="flex min-h-screen items-center justify-center p-6">
      <div className="max-w-md rounded-xl border bg-white p-8 text-center shadow-sm">
        <Suspense>
          <UnsubscribedMessage />
        </Suspense>
      </div>
    </div>
  );
}
