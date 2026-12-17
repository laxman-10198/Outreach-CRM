import { Suspense } from "react";
import { WhatsappInbox } from "@/components/whatsapp/whatsapp-inbox";

export const metadata = { title: "WhatsApp Inbox" };

export default function WhatsappInboxPage() {
  return (
    <Suspense>
      <WhatsappInbox />
    </Suspense>
  );
}
