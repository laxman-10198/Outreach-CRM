import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { LogoMark } from "@/components/layout/logo";

export const SUPPORT_EMAIL = "info@laximotechsolutions.com";

export type LegalSection = { title: string; body: React.ReactNode };

/** Shared layout for the public Privacy, Terms, Help and Cookie pages. */
export function LegalPage({ title, updated, intro, sections }: { title: string; updated?: string; intro: React.ReactNode; sections: LegalSection[] }) {
  return (
    <div className="mx-auto max-w-4xl px-5 py-10 sm:px-8">
      <Link href="/" className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-teal-700">
        <ArrowLeft className="size-4" /> Back to home
      </Link>
      <div className="mt-6 flex items-center gap-3">
        <LogoMark className="size-10" />
        <h1 className="text-3xl font-bold tracking-tight text-[#0f2a4a]">{title}</h1>
      </div>
      {updated && <p className="mt-2 text-sm text-slate-500">Last updated: {updated}</p>}
      <div className="mt-4 space-y-3 text-slate-600">{intro}</div>

      {sections.map((s, i) => (
        <section key={s.title} className="mt-9">
          <h2 className="text-xl font-semibold text-[#0f2a4a]">
            {i + 1}. {s.title}
          </h2>
          <div className="mt-2 space-y-2 text-[15px] leading-relaxed text-slate-600 [&_li]:ml-5 [&_li]:list-disc [&_li]:pl-1">{s.body}</div>
        </section>
      ))}

      <LegalLinks className="mt-12 border-t pt-6" />
    </div>
  );
}

/** Links between the public policy pages. */
export function LegalLinks({ className = "" }: { className?: string }) {
  return (
    <p className={`flex flex-wrap gap-x-4 gap-y-1 text-sm text-slate-500 ${className}`}>
      <Link href="/privacy" className="hover:text-teal-700 hover:underline">
        Privacy policy
      </Link>
      <Link href="/terms" className="hover:text-teal-700 hover:underline">
        Terms &amp; conditions
      </Link>
      <Link href="/help" className="hover:text-teal-700 hover:underline">
        Help &amp; support
      </Link>
      <Link href="/cookies" className="hover:text-teal-700 hover:underline">
        Cookie policy
      </Link>
    </p>
  );
}

export const Mail = () => (
  <a href={`mailto:${SUPPORT_EMAIL}`} className="font-medium text-teal-700 hover:underline">
    {SUPPORT_EMAIL}
  </a>
);
