import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { CookieSettingsButton } from "@/components/consent/cookie-consent";
import { LogoMark } from "@/components/layout/logo";

export const metadata = { title: "Cookie policy" };

type Row = { name: string; provider: string; purpose: string; duration: string };

const SECTIONS: { title: string; text: string; rows: Row[] }[] = [
  {
    title: "Essential",
    text: "Needed for the website to work, so they are always on. They are not used for tracking or advertising.",
    rows: [
      { name: "lx_session", provider: "Laximo", purpose: "Keeps you signed in (secure, HTTP-only).", duration: "Up to 7 days; ends after 15 minutes of inactivity or on sign-out" },
      { name: "lx_consent", provider: "Laximo", purpose: "Remembers your cookie choices.", duration: "6 months" },
      { name: "lx_last_location", provider: "Laximo", purpose: "Remembers your last Lead Search location so the map opens there.", duration: "30 days" },
      { name: "lx_last_activity (local storage)", provider: "Laximo", purpose: "Signs you out after 15 minutes of inactivity, across all open tabs.", duration: "Cleared on sign-out" },
    ],
  },
  {
    title: "Analytics",
    text: "Only set if you accept analytics cookies. They help us understand how the website is used.",
    rows: [
      { name: "_ga, _ga_*", provider: "Google Analytics", purpose: "Visitor statistics and conversion tracking.", duration: "Up to 2 years" },
    ],
  },
  {
    title: "Marketing",
    text: "Only set if you accept marketing cookies. They measure our ads and enable remarketing.",
    rows: [
      { name: "_gcl_au, _gcl_aw", provider: "Google Ads", purpose: "Conversion tracking and remarketing.", duration: "Up to 90 days" },
      { name: "_fbp, _fbc", provider: "Meta Pixel", purpose: "Ad measurement and remarketing.", duration: "Up to 90 days" },
    ],
  },
];

export default function CookiesPage() {
  return (
    <div className="mx-auto max-w-4xl px-5 py-10 sm:px-8">
      <Link href="/" className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-teal-700">
        <ArrowLeft className="size-4" /> Back to home
      </Link>
      <div className="mt-6 flex items-center gap-3">
        <LogoMark className="size-10" />
        <h1 className="text-3xl font-bold tracking-tight text-[#0f2a4a]">Cookie policy</h1>
      </div>
      <p className="mt-4 text-slate-600">
        Laximo Tech Solutions uses essential cookies to make this website work. With your permission we also use analytics and marketing
        cookies. Optional cookies are never set until you choose to allow them, and you can change your mind at any time.
      </p>
      <CookieSettingsButton className="mt-4 rounded-lg bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-800" />

      {SECTIONS.map((s) => (
        <section key={s.title} className="mt-10">
          <h2 className="text-xl font-semibold text-[#0f2a4a]">{s.title}</h2>
          <p className="mt-1 text-sm text-slate-600">{s.text}</p>
          <div className="mt-3 overflow-x-auto rounded-xl border">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-slate-600">
                <tr>
                  <th className="px-4 py-2 font-medium">Name</th>
                  <th className="px-4 py-2 font-medium">Provider</th>
                  <th className="px-4 py-2 font-medium">Purpose</th>
                  <th className="px-4 py-2 font-medium">Duration</th>
                </tr>
              </thead>
              <tbody>
                {s.rows.map((r) => (
                  <tr key={r.name} className="border-t align-top">
                    <td className="px-4 py-2 font-mono text-xs">{r.name}</td>
                    <td className="px-4 py-2">{r.provider}</td>
                    <td className="px-4 py-2 text-slate-600">{r.purpose}</td>
                    <td className="px-4 py-2 text-slate-600">{r.duration}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ))}

      <p className="mt-10 text-sm text-slate-500">
        Questions? Contact{" "}
        <a href="mailto:info@laximotechsolutions.com" className="font-medium text-teal-700 hover:underline">
          info@laximotechsolutions.com
        </a>
        .
      </p>
    </div>
  );
}
