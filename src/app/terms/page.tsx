import Link from "next/link";
import { LegalPage, Mail, type LegalSection } from "@/components/legal/legal-page";

export const metadata = { title: "Terms & conditions" };

const sections: LegalSection[] = [
  {
    title: "Agreement",
    body: (
      <p>
        These terms are an agreement between Laximo Tech Solutions, India (&quot;Laximo&quot;) and the company that subscribes to the Laximo
        lead generation CRM (&quot;you&quot;), and they apply to everyone who uses an account under that company. By signing in, you accept them.
      </p>
    ),
  },
  {
    title: "Accounts",
    body: (
      <ul>
        <li>Accounts are created by Laximo or by your Company Admin. Keep your password private, and don&apos;t share accounts.</li>
        <li>Your Company Admin manages your company&apos;s users, mailboxes, WhatsApp numbers and the employees they are assigned to.</li>
        <li>You are responsible for everything done under your company&apos;s accounts. Tell us at once about any misuse.</li>
      </ul>
    ),
  },
  {
    title: "Acceptable use",
    body: (
      <>
        <p>You agree not to use the CRM to:</p>
        <ul>
          <li>send spam, or contact people who have opted out or asked not to be contacted;</li>
          <li>break anti-spam, privacy or telecom laws, or the policies of WhatsApp, Meta, Google or your email provider;</li>
          <li>send unlawful, misleading, abusive or harmful content;</li>
          <li>try to get around usage limits or security, or access other companies&apos; data.</li>
        </ul>
        <p>We may suspend accounts that break these rules.</p>
      </>
    ),
  },
  {
    title: "Your data",
    body: (
      <p>
        Your leads, messages and other content belong to you. You give Laximo permission to store and process them only to provide the CRM,
        as described in the <Link href="/privacy" className="text-teal-700 hover:underline">privacy policy</Link>. You confirm you have the right to
        collect and contact the people in your CRM.
      </p>
    ),
  },
  {
    title: "Third-party services",
    body: (
      <p>
        WhatsApp sending depends on Meta&apos;s WhatsApp Cloud API, email on Gmail or your own mail server, and Lead Search on Google. Their
        terms, approvals, message templates, limits and charges apply. Laximo is not responsible when those services are unavailable or
        refuse a message.
      </p>
    ),
  },
  {
    title: "Fees and payment",
    body: (
      <p>
        Usage is billed monthly at the prices set out in your Billing page, plus applicable taxes. Invoices are payable by their due date
        through Razorpay. We may limit sending or searching while an invoice is overdue. Fees already paid are not refundable unless the law
        requires it.
      </p>
    ),
  },
  {
    title: "Availability and changes",
    body: (
      <p>
        We work to keep the CRM running and secure, but we don&apos;t promise it will be uninterrupted or error-free. We may improve or change
        features. If we make a change that significantly reduces what you pay for, we will tell you in advance.
      </p>
    ),
  },
  {
    title: "Limitation of liability",
    body: (
      <p>
        To the extent the law allows, Laximo is not liable for indirect or consequential losses, such as lost profits or lost business. Our
        total liability for any claim is limited to the fees you paid in the three months before the claim.
      </p>
    ),
  },
  {
    title: "Ending the service",
    body: (
      <p>
        You can stop using the CRM at any time by contacting us. We may end or suspend the service for serious or repeated breaches of these
        terms or non-payment. Before your data is deleted, you can ask us for an export.
      </p>
    ),
  },
  {
    title: "Law and disputes",
    body: <p>These terms are governed by the laws of India. Disputes will be handled by the courts of India.</p>,
  },
  {
    title: "Contact",
    body: (
      <p>
        Questions about these terms: <Mail />.
      </p>
    ),
  },
];

export default function TermsPage() {
  return (
    <LegalPage
      title="Terms & conditions"
      updated="27 December 2026"
      intro={<p>Please read these terms before using the Laximo lead generation CRM.</p>}
      sections={sections}
    />
  );
}
