"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Lock } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { IdleLogout } from "@/components/session/idle-logout";
import { useMe } from "@/hooks/use-me";
import { useRealtime } from "@/hooks/use-realtime";
import { BillAlert } from "./bill-alert";
import { canOpenPath } from "./nav";
import { Sidebar } from "./sidebar";
import { Topbar } from "./topbar";

function Realtime() {
  const { me } = useMe();
  useRealtime(!!me);
  return null;
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="flex min-h-screen flex-col">
      <IdleLogout />
      <Realtime />
      <Topbar onMenu={() => setOpen(true)} />
      <div className="flex flex-1">
        <aside className="sticky top-16 hidden h-[calc(100vh-4rem)] w-60 shrink-0 lg:block">
          <Suspense fallback={<div className="h-full bg-sidebar" />}>
            <Sidebar />
          </Suspense>
        </aside>
        <Sheet open={open} onOpenChange={setOpen}>
          <SheetContent side="left" className="w-64 border-0 p-0" showCloseButton={false}>
            <SheetTitle className="sr-only">Navigation</SheetTitle>
            <Suspense>
              <Sidebar onNavigate={() => setOpen(false)} />
            </Suspense>
          </SheetContent>
        </Sheet>
        <main className="min-w-0 flex-1 p-4 sm:p-6">
          <Suspense>
            <BillAlert />
          </Suspense>
          <Suspense>
            <AccessGuard>{children}</AccessGuard>
          </Suspense>
        </main>
      </div>
    </div>
  );
}

/** Hides pages for features the Company Admin hasn't enabled. The API enforces the same rules. */
function AccessGuard({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { me, isLoading } = useMe();
  if (isLoading) return <Skeleton className="h-40 w-full" />;
  if (canOpenPath(pathname, me)) return <>{children}</>;
  return (
    <div className="mx-auto mt-16 max-w-md rounded-xl border bg-white p-8 text-center">
      <span className="mx-auto mb-3 flex size-12 items-center justify-center rounded-full bg-slate-100 text-slate-500">
        <Lock className="size-5" />
      </span>
      <h1 className="text-lg font-semibold text-slate-900">You don&apos;t have access to this page</h1>
      <p className="mt-1 text-sm text-muted-foreground">This feature isn&apos;t enabled for your account. Ask your Company Admin to turn it on.</p>
      <Link href="/dashboard" className={buttonVariants({ className: "mt-5" })}>
        Go to dashboard
      </Link>
    </div>
  );
}
