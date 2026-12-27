import Link from "next/link";
import { LegalPage, Mail, type LegalSection } from "@/components/legal/legal-page";

export const metadata = { title: "Privacy policy" };

const sections: LegalSection[] = [
  {
    title: "Who we are",
    body: (
      <p>
        This lead generation CRM is operated by Laximo Tech Solutions, India (&quot;Laximo&quot;, &quot;we&quot;, &quot;us&quot;). Companies subscribe to it and give
        their employees accounts. For the information a company puts into the CRM about its own leads and customers, that company decides how
        it is used and Laximo processes it on the company&apos;s behalf. For account, billing and website information, Laximo is responsible.
      </p>
    ),
  },
  {
    title: "Information we collect",
    body: (
      <ul>
        <li>
          <strong>Account information:</strong> name, work email, role, company, and a securely hashed password.
        </li>
        <li>
          <strong>Business lead information:</strong> publicly available business details (name, address, phone, website, ratings) found
          through Lead Search using Google Places, contact details found on business websites, and leads your team adds or imports.
        </li>
        <li>
          <strong>Messages:</strong> emails and WhatsApp messages your team sends and receives through the mailboxes and WhatsApp numbers
          your company connects, including attachments, delivery and read status.
        </li>
        <li>
          <strong>Billing information:</strong> invoices and payment status. Card and bank details are handled by Razorpay; we never see or store them.
        </li>
        <li>
          <strong>Usage and security information:</strong> sign-in times, IP address, an audit log of important actions, and cookies (see
          the <Link href="/cookies" className="text-teal-700 hover:underline">cookie policy</Link>).
        </li>
      </ul>
    ),
  },
  {
    title: "How we use it",
    body: (
      <ul>
        <li>To provide the CRM: find leads, send and receive email and WhatsApp messages, run campaigns and show reports.</li>
        <li>To keep accounts secure, prevent abuse and investigate problems.</li>
        <li>To bill companies for their usage and send service emails such as password resets.</li>
        <li>To improve the service, using analytics only if you allow those cookies.</li>
      </ul>
    ),
  },
  {
    title: "Who we share it with",
    body: (
      <>
        <p>We do not sell personal information. We share it only with service providers that run parts of the CRM for us:</p>
        <ul>
          <li>Meta (WhatsApp Cloud API), Google (Gmail, Google Places) and your company&apos;s own email server, to send and receive messages and find leads;</li>
          <li>Razorpay for payments; Resend or SendGrid for service emails;</li>
          <li>Our cloud hosting and database providers;</li>
          <li>Google Analytics, Google Ads and Meta Pixel, only if you accept those cookies.</li>
        </ul>
        <p>We may also disclose information when the law requires it.</p>
      </>
    ),
  },
  {
    title: "Your company's responsibilities",
    body: (
      <p>
        Companies using the CRM must have a lawful basis to contact their leads, honour opt-outs, and follow anti-spam and WhatsApp Business
        rules. The CRM helps: unsubscribe links in emails, STOP handling on WhatsApp, and do-not-contact flags on leads.
      </p>
    ),
  },
  {
    title: "Security",
    body: (
      <p>
        Connections use HTTPS. Passwords are hashed. Mailbox and WhatsApp access tokens are encrypted, and they are never shown again after
        they are saved. Each user sees only what their role allows, and sessions end after 15 minutes of inactivity. No system is perfectly
        secure, so please report anything suspicious to <Mail />.
      </p>
    ),
  },
  {
    title: "How long we keep it",
    body: (
      <p>
        We keep company data for as long as the company&apos;s account is active. When an account is closed, we delete or anonymise its data
        within a reasonable period, except records we must keep by law, such as invoices.
      </p>
    ),
  },
  {
    title: "Your rights",
    body: (
      <p>
        Under India&apos;s Digital Personal Data Protection Act, 2023 and other laws that apply to you, you may ask to see, correct or delete
        your personal information, or withdraw consent. If your information was added by a company using the CRM, you can also ask that
        company directly. Write to us at <Mail /> and we will reply within 30 days.
      </p>
    ),
  },
  {
    title: "Changes",
    body: <p>We may update this policy. We will change the date at the top, and tell account holders about important changes.</p>,
  },
  {
    title: "Contact",
    body: (
      <p>
        Laximo Tech Solutions, India. Email: <Mail />.
      </p>
    ),
  },
];

export default function PrivacyPage() {
  return (
    <LegalPage
      title="Privacy policy"
      updated="27 December 2026"
      intro={<p>This policy explains what information the Laximo lead generation CRM collects, how it is used and shared, and the choices you have.</p>}
      sections={sections}
    />
  );
}
