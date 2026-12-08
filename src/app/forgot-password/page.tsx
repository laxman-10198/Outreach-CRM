import { Suspense } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { LogoMark } from "@/components/layout/logo";
import { ForgotPasswordForm } from "./forgot-password-form";

export const metadata = { title: "Reset password" };

export default function ForgotPasswordPage() {
  return (
    <div className="flex min-h-screen flex-col bg-[radial-gradient(ellipse_at_80%_0%,rgba(45,212,191,0.12),transparent_55%),linear-gradient(180deg,#f8fafc,#eef6f8)] p-6 sm:p-10">
      <Link href="/login" className="inline-flex w-fit items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-teal-700">
        <ArrowLeft className="size-4" /> Back to sign in
      </Link>
      <div className="flex flex-1 items-center justify-center">
        <div className="w-full max-w-sm rounded-2xl border bg-white p-6 shadow-sm sm:p-8">
          <Link href="/" className="mb-6 flex items-center gap-3">
            <LogoMark />
            <span className="font-bold text-[#0f2a4a]">Laximo Lead Generation CRM</span>
          </Link>
          <Suspense>
            <ForgotPasswordForm />
          </Suspense>
        </div>
      </div>
    </div>
  );
}
