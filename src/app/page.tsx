import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowRight,
  BarChart3,
  CalendarClock,
  ChevronDown,
  CircleUserRound,
  Mail,
  MapPin,
  Menu,
  MessageCircle,
  Phone,
  PlayCircle,
  Rocket,
  ShieldCheck,
  Store,
  UserCog,
  Users,
} from "lucide-react";
import { CrmMockup } from "@/components/landing/crm-mockup";
import { CookieSettingsButton } from "@/components/consent/cookie-consent";
import { LogoMark } from "@/components/layout/logo";

export const metadata: Metadata = {
  title: { absolute: "Laximo Lead Generation CRM · Laximo Tech Solutions" },
  description: "Discover local businesses, collect contact details, manage leads and run email & WhatsApp outreach campaigns from one CRM.",
  robots: { index: true, follow: true },
};

const PRODUCTS = [
  { href: "#features", label: "Lead Generation CRM", note: "Search, collect, manage leads" },
  { href: "#features", label: "Email Campaigns", note: "Gmail & SMTP outreach" },
  { href: "#features", label: "WhatsApp Campaigns", note: "Official Cloud API" },
];
const SOLUTIONS = [
  { href: "#solutions", label: "For Agencies", note: "Find clients in any city" },
  { href: "#solutions", label: "For Sales Teams", note: "Every rep sees their own leads" },
  { href: "#solutions", label: "For Local Services", note: "Restaurants, clinics, retail" },
];

const FEATURES = [
  { icon: MapPin, title: "Map Based", sub: "Business Search", text: "Search Google-listed businesses by category, city and radius on a live map." },
  { icon: Users, title: "Lead", sub: "Management", text: "Duplicate-safe leads with status, notes, tags, scoring, import and export." },
  { icon: Mail, title: "Email", sub: "Campaigns", text: "Send from Gmail or SMTP with templates, unsubscribe links and open tracking." },
  { icon: MessageCircle, title: "WhatsApp", sub: "Campaigns", text: "Approved templates via the official WhatsApp Cloud API with read receipts." },
  { icon: CalendarClock, title: "Scheduled &", sub: "Auto Sending", text: "Pace sends with intervals and daily limits; schedule follow-ups that remind you." },
  { icon: BarChart3, title: "Reports &", sub: "Activity Tracking", text: "Delivered, read and replied — per lead, per campaign and across your team." },
];

const CONTACT = {
  phones: ["+91-8800236087", "+91-8085431665"],
  address: ["F1, G-004, Amrapali Leisure Park,", "Techzone-4, Sector-2, Greater Noida West,", "Noida Extension"],
  email: "info@laximotechsolutions.com",
};

export default function Home() {
  return (
    <div className="min-h-screen overflow-x-clip bg-white text-slate-900">
      <SiteHeader />

      {/* Hero */}
      <section id="home" className="relative overflow-hidden bg-[#0a2c4e] text-white">
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_75%_35%,rgba(45,212,191,0.28),transparent_55%),radial-gradient(ellipse_at_10%_90%,rgba(14,165,233,0.25),transparent_50%),linear-gradient(120deg,#082544_0%,#0b3a62_45%,#0d5f7a_100%)]" />
        <div className="pointer-events-none absolute -bottom-40 left-1/3 h-80 w-[60rem] -rotate-6 rounded-full bg-cyan-300/10 blur-3xl" />

        <div className="relative mx-auto grid max-w-[1600px] grid-cols-1 items-center gap-12 px-5 pt-12 pb-40 sm:px-8 lg:grid-cols-[1fr_1.1fr] lg:pt-16 lg:pb-44">
          <div className="min-w-0">
            <span className="inline-flex rounded-full border border-cyan-200/60 px-4 py-1.5 text-sm font-medium text-white/95">A Product Unit of Laximo Tech Solutions</span>

            <div className="mt-6 flex flex-wrap items-center gap-3">
              <span className="flex size-12 items-center justify-center rounded-full border-2 border-cyan-300/80 text-cyan-300">
                <UserCog className="size-6" />
              </span>
              <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">
                Laximo Lead Generation <span className="ml-1 rounded-lg bg-cyan-400 px-2 py-0.5 text-[#0a2c4e]">CRM</span>
              </h2>
            </div>
            <div className="mt-3 ml-16 h-0.5 w-20 rounded bg-cyan-300" />

            <h1 className="mt-6 text-4xl leading-[1.08] font-extrabold tracking-tight sm:text-5xl lg:text-[2.6rem] xl:text-[2.75rem] 2xl:text-[2.9rem]">
              <span className="xl:whitespace-nowrap">Find Businesses. Collect Leads.</span>
              <span className="block text-cyan-300">Grow Your Business.</span>
            </h1>
            <p className="mt-5 max-w-xl text-lg leading-relaxed text-white/85">
              Discover local businesses, collect available contact details, manage leads, and run email &amp; WhatsApp outreach campaigns from one powerful CRM.
            </p>

            <div className="mt-8 flex flex-wrap gap-4">
              <Link
                href="/login"
                className="inline-flex items-center gap-2.5 rounded-xl bg-gradient-to-r from-teal-300 to-cyan-400 px-7 py-3.5 text-lg font-semibold text-[#0a2c4e] shadow-lg shadow-cyan-500/30 transition hover:brightness-105"
              >
                <Rocket className="size-5" /> Start Free <ArrowRight className="size-5" />
              </Link>
              <a
                href="#features"
                className="inline-flex items-center gap-2.5 rounded-xl border-2 border-white/80 px-7 py-3.5 text-lg font-semibold text-white transition hover:bg-white/10"
              >
                <PlayCircle className="size-5" /> Explore CRM
              </a>
            </div>

            <ul className="mt-10 grid grid-cols-3 gap-y-6 sm:grid-cols-6">
              {FEATURES.map((f, i) => (
                <li key={f.title} className={`flex flex-col items-center text-center ${i ? "sm:border-l sm:border-white/15" : ""}`}>
                  <span className="flex size-12 items-center justify-center rounded-xl bg-white/10 ring-1 ring-white/25">
                    <f.icon className="size-5 text-cyan-200" />
                  </span>
                  <span className="mt-2 text-[13px] leading-tight font-medium text-white/95">
                    {f.title}
                    <br />
                    {f.sub}
                  </span>
                </li>
              ))}
            </ul>
          </div>

          <div className="min-w-0">
            <CrmMockup />
          </div>
        </div>
      </section>

      {/* Contact strip, overlapping the hero */}
      <section id="contact" className="relative z-10 mx-auto -mt-24 max-w-[1600px] scroll-mt-24 px-5 sm:px-8">
        <ContactStrip />
      </section>

      {/* Features */}
      <section id="features" className="mx-auto max-w-[1600px] scroll-mt-24 px-5 py-20 sm:px-8">
        <SectionTitle eyebrow="Products" title="Everything you need to go from search to reply" />
        <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map((f) => (
            <div key={f.title} className="rounded-2xl border border-slate-200 p-6 transition hover:-translate-y-0.5 hover:shadow-lg">
              <span className="flex size-11 items-center justify-center rounded-xl bg-teal-50 text-teal-700">
                <f.icon className="size-5" />
              </span>
              <h3 className="mt-4 text-lg font-semibold">
                {f.title} {f.sub}
              </h3>
              <p className="mt-1.5 text-sm leading-relaxed text-slate-600">{f.text}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Solutions */}
      <section id="solutions" className="scroll-mt-24 bg-slate-50 py-20">
        <div className="mx-auto max-w-[1600px] px-5 sm:px-8">
          <SectionTitle eyebrow="Solutions" title="Built for teams that sell to local businesses" />
          <div className="mt-10 grid gap-5 md:grid-cols-3">
            {[
              { icon: Store, title: "Agencies & freelancers", text: "Find restaurants, clinics or shops in any city and pitch your services with ready-made templates." },
              { icon: Users, title: "Sales teams", text: "Each team member gets their own login and only sees the leads they added. Admins see everything." },
              { icon: ShieldCheck, title: "Admin control", text: "Turn features on or off per user, block or unblock access instantly, and review the audit log." },
            ].map((s) => (
              <div key={s.title} className="rounded-2xl bg-white p-6 ring-1 ring-slate-200">
                <s.icon className="size-6 text-teal-700" />
                <h3 className="mt-3 text-lg font-semibold">{s.title}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-600">{s.text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* About + CTA */}
      <section id="about" className="mx-auto max-w-[1600px] scroll-mt-24 px-5 py-20 sm:px-8">
        <div className="grid items-center gap-10 rounded-3xl bg-[linear-gradient(120deg,#082544,#0d5f7a)] p-8 text-white sm:p-12 lg:grid-cols-[1.4fr_1fr]">
          <div>
            <p className="text-sm font-semibold tracking-wider text-cyan-300 uppercase">About us</p>
            <h2 className="mt-2 text-3xl font-bold">Laximo Tech Solutions — A Creative Technology Company</h2>
            <p className="mt-3 text-white/80">
              We build AI, software, cloud, web and mobile products and run digital marketing for growing businesses. Laximo Lead Generation CRM is the tool we use to find and reach new clients — now available for your team.
            </p>
          </div>
          <div className="flex flex-wrap gap-3 lg:justify-end">
            <Link href="/login" className="inline-flex items-center gap-2 rounded-xl bg-cyan-400 px-6 py-3 font-semibold text-[#0a2c4e] hover:brightness-105">
              <Rocket className="size-5" /> Get Started
            </Link>
            <Link href="/login" className="inline-flex items-center gap-2 rounded-xl border-2 border-white/80 px-6 py-3 font-semibold hover:bg-white/10">
              <CircleUserRound className="size-5" /> Login
            </Link>
          </div>
        </div>
      </section>

      <footer className="border-t py-6 text-center text-sm text-slate-500">
        <p>© Laximo Tech Solutions · AI · Software · Cloud · Web · Mobile · Digital Marketing</p>
        <p className="mt-2 flex flex-wrap justify-center gap-x-4 gap-y-1">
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
          <CookieSettingsButton />
        </p>
      </footer>
    </div>
  );
}

function Brand({ sub = "AI • Software • Cloud • Web • Mobile • Digital Marketing" }: { sub?: string }) {
  return (
    <Link href="/" className="flex items-center gap-3">
      <LogoMark className="size-11 shrink-0" />
      <span className="leading-tight">
        <span className="block text-xl font-bold tracking-tight whitespace-nowrap text-[#0f2a4a] sm:text-[1.6rem]">Laximo Tech Solutions</span>
        <span className="hidden text-[13px] whitespace-nowrap text-slate-500 2xl:block">{sub}</span>
      </span>
    </Link>
  );
}

function NavDropdown({ label, items }: { label: string; items: { href: string; label: string; note: string }[] }) {
  return (
    <div className="group relative">
      <button type="button" className="flex items-center gap-1 py-2 text-[17px] font-medium text-slate-800 hover:text-teal-700">
        {label} <ChevronDown className="size-4 transition group-focus-within:rotate-180 group-hover:rotate-180" />
      </button>
      <div className="invisible absolute top-full left-1/2 w-64 -translate-x-1/2 pt-2 opacity-0 transition group-focus-within:visible group-focus-within:opacity-100 group-hover:visible group-hover:opacity-100">
        <ul className="rounded-xl border bg-white p-2 shadow-xl">
          {items.map((i) => (
            <li key={i.label}>
              <a href={i.href} className="block rounded-lg px-3 py-2 hover:bg-slate-50">
                <span className="block text-sm font-semibold text-slate-800">{i.label}</span>
                <span className="block text-xs text-slate-500">{i.note}</span>
              </a>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

function SiteHeader() {
  return (
    <header className="sticky top-0 z-40 border-b bg-white/95 backdrop-blur">
      <div className="mx-auto flex h-20 max-w-[1600px] items-center gap-6 px-5 sm:px-8">
        <Brand />
        <div className="mx-2 hidden h-10 w-px bg-slate-300 2xl:block" />
        <nav className="hidden flex-1 items-center justify-center gap-6 whitespace-nowrap lg:flex xl:gap-9" aria-label="Main">
          <a href="#home" className="text-[17px] font-medium text-slate-800 hover:text-teal-700">
            Home
          </a>
          <NavDropdown label="Products" items={PRODUCTS} />
          <NavDropdown label="Solutions" items={SOLUTIONS} />
          <a href="#about" className="text-[17px] font-medium text-slate-800 hover:text-teal-700">
            About Us
          </a>
          <a href="#contact" className="text-[17px] font-medium text-slate-800 hover:text-teal-700">
            Contact
          </a>
        </nav>
        <div className="ml-auto hidden items-center gap-3 whitespace-nowrap sm:flex lg:ml-0">
          <Link href="/login" className="inline-flex items-center gap-2 rounded-xl border-2 border-[#0f2a4a] px-5 py-2.5 text-[17px] font-medium text-[#0f2a4a] hover:bg-slate-50">
            <CircleUserRound className="size-5" /> Login
          </Link>
          <Link href="/login" className="inline-flex items-center gap-2 rounded-xl bg-[#0e6a7a] px-5 py-3 text-[17px] font-semibold text-white shadow-sm hover:bg-[#0c5c6a]">
            <Rocket className="size-5" /> Get Started
          </Link>
        </div>

        {/* Mobile menu — no JavaScript needed */}
        <details className="group relative ml-auto lg:hidden sm:ml-0">
          <summary className="flex size-10 cursor-pointer list-none items-center justify-center rounded-lg border [&::-webkit-details-marker]:hidden" aria-label="Open menu">
            <Menu className="size-5" />
          </summary>
          <div className="absolute right-0 mt-2 w-64 rounded-xl border bg-white p-2 shadow-xl">
            {[
              ["#home", "Home"],
              ["#features", "Products"],
              ["#solutions", "Solutions"],
              ["#about", "About Us"],
              ["#contact", "Contact"],
            ].map(([href, label]) => (
              <a key={label} href={href} className="block rounded-lg px-3 py-2 text-sm font-medium hover:bg-slate-50">
                {label}
              </a>
            ))}
            <div className="mt-2 grid gap-2 border-t pt-2 sm:hidden">
              <Link href="/login" className="rounded-lg border px-3 py-2 text-center text-sm font-medium">
                Login
              </Link>
              <Link href="/login" className="rounded-lg bg-[#0e6a7a] px-3 py-2 text-center text-sm font-semibold text-white">
                Get Started
              </Link>
            </div>
          </div>
        </details>
      </div>
    </header>
  );
}

function ContactStrip() {
  return (
    <div className="grid gap-6 rounded-3xl bg-white p-6 shadow-[0_20px_50px_-15px_rgba(15,42,74,0.35)] ring-1 ring-slate-200 sm:p-8 md:grid-cols-2 2xl:grid-cols-[auto_auto_auto_auto_1fr_auto_auto] 2xl:items-center 2xl:gap-8">
      <div className="flex items-center gap-3">
        <LogoMark className="size-12 shrink-0" />
        <div className="leading-tight">
          <div className="text-2xl font-bold tracking-tight whitespace-nowrap text-[#0f2a4a]">Laximo Tech Solutions</div>
          <div className="text-slate-600">A Creative Technology Company</div>
        </div>
      </div>
      <Divider />
      <div className="flex items-center gap-4">
        <Phone className="size-8 shrink-0 text-teal-700" />
        <div className="text-lg leading-snug font-medium">
          {CONTACT.phones.map((p) => (
            <a key={p} href={`tel:${p.replace(/-/g, "")}`} className="block hover:text-teal-700">
              {p}
            </a>
          ))}
        </div>
      </div>
      <Divider />
      <div className="flex items-center gap-4">
        <MapPin className="size-8 shrink-0 text-teal-700" />
        <address className="leading-snug not-italic text-slate-800">
          {CONTACT.address.map((l) => (
            <span key={l} className="block">
              {l}
            </span>
          ))}
        </address>
      </div>
      <Divider />
      <a href={`mailto:${CONTACT.email}`} className="flex items-center gap-4 hover:text-teal-700">
        <Mail className="size-8 shrink-0 text-teal-700" />
        <span className="text-lg font-medium break-all 2xl:break-normal 2xl:whitespace-nowrap">{CONTACT.email}</span>
      </a>
    </div>
  );
}

const Divider = () => <span className="hidden h-14 w-px bg-slate-300 2xl:block" />;

function SectionTitle({ eyebrow, title }: { eyebrow: string; title: string }) {
  return (
    <div className="max-w-2xl">
      <p className="text-sm font-semibold tracking-wider text-teal-700 uppercase">{eyebrow}</p>
      <h2 className="mt-2 text-3xl font-bold tracking-tight text-[#0f2a4a] sm:text-4xl">{title}</h2>
    </div>
  );
}
