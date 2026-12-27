import { Suspense } from "react";
import Link from "next/link";
import { ArrowLeft, BarChart3, Mail, MapPin, MessageCircle, Users } from "lucide-react";
import { CookieSettingsButton } from "@/components/consent/cookie-consent";
import { LogoMark } from "@/components/layout/logo";
import { LoginForm } from "./login-form";

export const metadata = { title: "Sign in" };

const POINTS = [
  { icon: MapPin, text: "Map-based business search" },
  { icon: Users, text: "Duplicate-safe lead management" },
  { icon: Mail, text: "Email campaigns with tracking" },
  { icon: MessageCircle, text: "WhatsApp Cloud API outreach" },
  { icon: BarChart3, text: "Reports & activity tracking" },
];

export default function LoginPage() {
  return (
    <div className="grid min-h-screen lg:grid-cols-[1.1fr_1fr]">
      {/* Brand panel — same look as the home page banner */}
      <div className="relative hidden flex-col justify-between overflow-hidden p-10 text-white lg:flex xl:p-14">
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_80%_20%,rgba(45,212,191,0.3),transparent_55%),radial-gradient(ellipse_at_0%_100%,rgba(14,165,233,0.25),transparent_50%),linear-gradient(120deg,#082544_0%,#0b3a62_45%,#0d5f7a_100%)]" />
        <Link href="/" className="relative flex w-fit items-center gap-3">
          <span className="rounded-xl bg-white p-1.5">
            <LogoMark className="size-9" />
          </span>
          <span className="leading-tight">
            <span className="block text-lg font-bold">Laximo Tech Solutions</span>
            <span className="block text-xs text-white/70">AI • Software • Cloud • Web • Mobile • Digital Marketing</span>
          </span>
        </Link>

        <div className="relative max-w-2xl">
          <h2 className="text-xl font-bold">
            Laximo Lead Generation <span className="ml-1 rounded-md bg-cyan-400 px-1.5 py-0.5 text-[#0a2c4e]">CRM</span>
          </h2>
          <h1 className="mt-5 text-3xl leading-tight font-extrabold tracking-tight xl:text-4xl">
            <span className="xl:whitespace-nowrap">Find Businesses. Collect Leads.</span>
            <span className="block text-cyan-300">Grow Your Business.</span>
          </h1>
          <ul className="mt-8 grid gap-3">
            {POINTS.map((p) => (
              <li key={p.text} className="flex items-center gap-3 text-white/90">
                <span className="flex size-9 items-center justify-center rounded-lg bg-white/10 ring-1 ring-white/20">
                  <p.icon className="size-4 text-cyan-200" />
                </span>
                {p.text}
              </li>
            ))}
          </ul>
        </div>

        <p className="relative text-xs text-white/60">© Laximo Tech Solutions · info@laximotechsolutions.com</p>
      </div>

      {/* Form */}
      <div className="flex flex-col p-6 sm:p-10">
        <Link href="/" className="inline-flex w-fit items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-teal-700">
          <ArrowLeft className="size-4" /> Back to home
        </Link>
        <div className="flex flex-1 items-center justify-center">
          <div className="w-full max-w-sm">
            <Link href="/" className="mb-8 flex items-center gap-3 lg:hidden">
              <LogoMark />
              <span className="font-bold text-[#0f2a4a]">Laximo Lead Generation CRM</span>
            </Link>
            <h2 className="text-3xl font-bold tracking-tight text-[#0f2a4a]">Welcome back</h2>
            <p className="mt-1 mb-7 text-sm text-muted-foreground">Sign in with the account your admin created for you.</p>
            <Suspense>
              <LoginForm />
            </Suspense>
            <p className="mt-6 text-center text-xs text-muted-foreground">
              Need an account? Contact{" "}
              <a href="mailto:info@laximotechsolutions.com" className="font-medium text-teal-700 hover:underline">
                info@laximotechsolutions.com
              </a>
            </p>
            <p className="mt-3 text-center text-xs text-muted-foreground">
              <Link href="/privacy" className="hover:text-teal-700 hover:underline">
                Privacy
              </Link>
              {" · "}
              <Link href="/terms" className="hover:text-teal-700 hover:underline">
                Terms
              </Link>
              {" · "}
              <Link href="/help" className="hover:text-teal-700 hover:underline">
                Help
              </Link>
              {" · "}
              <Link href="/cookies" className="hover:text-teal-700 hover:underline">
                Cookies
              </Link>
              {" · "}
              <CookieSettingsButton />
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
