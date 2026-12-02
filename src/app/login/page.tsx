import { Suspense } from "react";
import { LogoMark } from "@/components/layout/logo";
import { LoginForm } from "./login-form";

export const metadata = { title: "Sign in" };

export default function LoginPage() {
  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      <div className="relative hidden flex-col justify-between overflow-hidden bg-sidebar p-10 text-white lg:flex">
        <div className="flex items-center gap-3">
          <LogoMark className="size-10" />
          <div>
            <div className="text-lg font-bold">Laximo Tech Solutions</div>
            <div className="text-xs text-white/60">Lead Generation &amp; Outreach CRM</div>
          </div>
        </div>
        <div className="max-w-md">
          <h1 className="text-3xl font-semibold leading-tight">Discover businesses. Collect contacts. Run campaigns that respect your recipients.</h1>
          <p className="mt-4 text-white/70">Map-based lead search, duplicate-safe imports, Gmail &amp; WhatsApp Cloud API outreach with full activity tracking.</p>
        </div>
        <p className="text-xs text-white/50">© {/* static year keeps the page prerenderable */}Laximo Tech Solutions</p>
        <div className="pointer-events-none absolute -right-32 -bottom-32 size-96 rounded-full bg-teal-400/20 blur-3xl" />
      </div>
      <div className="flex items-center justify-center p-6">
        <div className="w-full max-w-sm">
          <div className="mb-8 flex items-center gap-3 lg:hidden">
            <LogoMark />
            <span className="font-bold text-[#0f2a4a]">Laximo CRM</span>
          </div>
          <h2 className="text-2xl font-semibold text-slate-900">Sign in</h2>
          <p className="mt-1 mb-6 text-sm text-muted-foreground">Use the account your administrator created for you.</p>
          <Suspense>
            <LoginForm />
          </Suspense>
        </div>
      </div>
    </div>
  );
}
