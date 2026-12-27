import Link from "next/link";
import { LegalPage, Mail, type LegalSection } from "@/components/legal/legal-page";

export const metadata = { title: "Help & support" };

const sections: LegalSection[] = [
  {
    title: "Getting started",
    body: (
      <ul>
        <li>
          <strong>Sign in:</strong> your Company Admin or Laximo creates your account. Forgot your password? Use{" "}
          <Link href="/forgot-password" className="text-teal-700 hover:underline">Reset password</Link> on the sign-in page.
        </li>
        <li>
          <strong>Find leads:</strong> open Lead Search, pick a location and a business type, and add the results to Leads.
        </li>
        <li>
          <strong>Follow up:</strong> open a lead to email it, WhatsApp it, add notes, or set a follow-up date.
        </li>
      </ul>
    ),
  },
  {
    title: "Email",
    body: (
      <ul>
        <li>Each employee sends and receives email through the one mailbox assigned to them. Your Company Admin assigns it, or you connect your own Gmail on the Email page.</li>
        <li>Replies appear in the Inbox. Use the refresh button to check for new mail straight away.</li>
        <li>If a mailbox shows a warning, reconnect it on the Email page.</li>
      </ul>
    ),
  },
  {
    title: "WhatsApp",
    body: (
      <ul>
        <li>Each employee uses the one WhatsApp Business number assigned to them by the Company Admin.</li>
        <li>The first message to a customer must be a template approved by Meta. Free text works for 24 hours after the customer&apos;s last message.</li>
        <li>
          Error <strong>#131030 &quot;Recipient phone number not in allowed list&quot;</strong>: your company is still using Meta&apos;s test number. Add
          the recipient in Meta&apos;s API Setup, or ask your Company Admin to connect your real business number.
        </li>
        <li>
          <strong>&quot;Authentication Error&quot;</strong>: the number&apos;s access token expired. Your Company Admin should reconnect it with a permanent token.
        </li>
        <li>Customers who reply STOP aren&apos;t sent anything more until they reply START.</li>
      </ul>
    ),
  },
  {
    title: "Admins",
    body: (
      <ul>
        <li>Company Admins add users, connect mailboxes and WhatsApp numbers, assign each one to an employee, and can switch to any employee&apos;s account to read and reply.</li>
        <li>Billing shows your usage and invoices. Pay them on time to keep sending and searching.</li>
      </ul>
    ),
  },
  {
    title: "Contact support",
    body: (
      <>
        <p>
          Email <Mail /> with your company name, what you were doing, and any error message or screenshot. We reply on working days, usually
          within one business day.
        </p>
        <p>To report a security problem or a privacy request, use the same address and put &quot;Security&quot; or &quot;Privacy&quot; in the subject.</p>
      </>
    ),
  },
];

export default function HelpPage() {
  return <LegalPage title="Help & support" intro={<p>Answers to common questions, and how to reach the Laximo team.</p>} sections={sections} />;
}
