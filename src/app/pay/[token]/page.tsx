import { Suspense } from "react";
import { LogoMark } from "@/components/layout/logo";
import { PayView } from "./pay-view";

export const metadata = { title: "Pay your bill", robots: { index: false, follow: false } };

export default function PayPage() {
  return (
    <div className="flex min-h-screen flex-col items-center bg-slate-50 px-4 py-10">
      <div className="mb-6 flex items-center gap-2.5">
        <LogoMark className="size-8" />
        <span className="font-bold text-[#0f2a4a]">Laximo Lead Generation CRM</span>
      </div>
      <div className="w-full max-w-lg">
        <Suspense>
          <PayView />
        </Suspense>
      </div>
    </div>
  );
}
