import { Suspense } from "react";
import { EmailView } from "./email-view";

export const metadata = { title: "Email" };

export default function EmailPage() {
  return (
    <Suspense>
      <EmailView />
    </Suspense>
  );
}
