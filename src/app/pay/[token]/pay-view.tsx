"use client";

import { useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CheckCircle2,
  Clock,
  CreditCard,
  Download,
  Loader2,
  LogIn,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { loadCheckout } from "@/lib/razorpay-checkout";
import { api } from "@/lib/api-client";

type PayInfo = {
  number: string;
  status: "UNPAID" | "PAID" | "VOID";
  totalPaise: number;
  expired: boolean;
  expiresAt: string;
  brand: string;
  company?: string;
  periodStart?: string;
  date?: string;
  dueAt?: string;
  paidAt?: string;
  lines?: {
    label: string;
    quantity: number;
    unitPaise: number;
    amountPaise: number;
  }[];
  subtotalPaise?: number;
  gstPercent?: number;
  gstPaise?: number;
  testMode?: boolean;
};

const inr = (p: number) =>
  `₹${(p / 100).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const day = (d?: string) =>
  d
    ? new Date(d).toLocaleDateString("en-IN", {
        day: "numeric",
        month: "short",
        year: "numeric",
      })
    : "";
const month = (d?: string) =>
  d
    ? new Date(d).toLocaleDateString("en-IN", {
        month: "long",
        year: "numeric",
        timeZone: "Asia/Kolkata",
      })
    : "";
const SIGN_IN = "/login?next=%2Fbilling";

/** The page behind the "Pay now" link in an invoice email: see the bill and pay it without signing in. */
export function PayView() {
  const { token } = useParams<{ token: string }>();
  const qc = useQueryClient();
  const [paying, setPaying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const q = useQuery({
    queryKey: ["pay", token],
    queryFn: () => api.get<PayInfo>(`/api/pay/${token}`),
    retry: false,
  });
  const d = q.data;
  const refresh = () => qc.invalidateQueries({ queryKey: ["pay", token] });

  const pay = async () => {
    setError(null);
    setPaying(true);
    try {
      const r = await api.post<{
        testMode?: boolean;
        keyId: string;
        orderId: string;
        amountPaise: number;
        number: string;
        brand: string;
        prefill: Record<string, string>;
      }>(`/api/pay/${token}/order`);
      if (r.testMode) return refresh();
      await loadCheckout();
      const rzp = new window.Razorpay!({
        key: r.keyId,
        order_id: r.orderId,
        amount: r.amountPaise,
        currency: "INR",
        name: r.brand,
        description: `Invoice ${r.number}`,
        prefill: r.prefill,
        theme: { color: "#0f766e" },
        handler: async (resp: Record<string, string>) => {
          try {
            await api.post(`/api/pay/${token}/verify`, resp);
          } catch (e) {
            setError((e as Error).message);
          } finally {
            refresh();
          }
        },
      });
      rzp.on("payment.failed", (resp) =>
        setError(
          resp.error?.description ?? "Payment failed. You can try again.",
        ),
      );
      rzp.open();
    } catch (e) {
      setError((e as Error).message);
      refresh();
    } finally {
      setPaying(false);
    }
  };

  if (q.isLoading) return <Skeleton className="h-96 w-full rounded-xl" />;
  if (q.isError || !d)
    return (
      <Card>
        <State
          icon={<XCircle className="size-10 text-rose-500" />}
          title="This link doesn't work"
          text={
            (q.error as Error | null)?.message ??
            "Check that you opened the full link from the email."
          }
        />
        <SignInButton />
      </Card>
    );

  if (d.status === "PAID")
    return (
      <Card>
        <State
          icon={<CheckCircle2 className="size-10 text-emerald-600" />}
          title={`Invoice ${d.number} is paid`}
          text={`Thank you! ${inr(d.totalPaise)} received${d.paidAt ? ` on ${day(d.paidAt)}` : ""}. A receipt has been emailed to you.`}
        />
        {!d.expired && <PdfButton token={token} />}
      </Card>
    );
  if (d.status === "VOID")
    return (
      <Card>
        <State
          icon={<XCircle className="size-10 text-slate-400" />}
          title={`Invoice ${d.number} was cancelled`}
          text="There is nothing to pay on this invoice."
        />
      </Card>
    );
  if (d.expired)
    return (
      <Card>
        <State
          icon={<Clock className="size-10 text-amber-500" />}
          title="This payment link has expired"
          text={`The link for invoice ${d.number} (${inr(d.totalPaise)}) worked until ${day(d.expiresAt)}. You can still pay it: sign in and open Billing.`}
        />
        <SignInButton primary />
      </Card>
    );

  return (
    <Card>
      <div className="border-b bg-[#0f4c5c] px-6 py-5 text-white">
        <p className="text-lg font-bold">{d.brand}</p>
        <p className="text-sm text-white/80">
          Invoice {d.number} · {month(d.periodStart)}
        </p>
      </div>
      <div className="space-y-5 p-6">
        <div className="flex items-end justify-between gap-4">
          <div>
            <p className="text-sm text-muted-foreground">Billed to</p>
            <p className="font-medium text-slate-800">{d.company}</p>
          </div>
          <div className="text-right">
            <p className="text-sm text-muted-foreground">Amount due</p>
            <p className="text-3xl font-bold tabular-nums text-slate-900">
              {inr(d.totalPaise)}
            </p>
          </div>
        </div>
        <table className="w-full text-sm">
          <tbody className="divide-y">
            {d.lines?.map((l) => (
              <tr key={l.label}>
                <td className="py-2 text-slate-700">
                  {l.label}
                  <span className="block text-xs text-muted-foreground">
                    {l.quantity} × {inr(l.unitPaise)}
                  </span>
                </td>
                <td className="py-2 text-right tabular-nums">
                  {inr(l.amountPaise)}
                </td>
              </tr>
            ))}
            <tr>
              <td className="py-2 text-muted-foreground">Taxable value</td>
              <td className="py-2 text-right tabular-nums">
                {inr(d.subtotalPaise ?? 0)}
              </td>
            </tr>
            <tr>
              <td className="py-2 text-muted-foreground">
                GST @ {d.gstPercent}%
              </td>
              <td className="py-2 text-right tabular-nums">
                {inr(d.gstPaise ?? 0)}
              </td>
            </tr>
            <tr>
              <td className="py-2 font-semibold">Total</td>
              <td className="py-2 text-right font-semibold tabular-nums">
                {inr(d.totalPaise)}
              </td>
            </tr>
          </tbody>
        </table>
        <p className="text-sm text-slate-600">
          Due by <b>{day(d.dueAt)}</b>. This link works until {day(d.expiresAt)}
          ; after that, sign in to pay.
        </p>
        {error && (
          <p className="rounded-md bg-rose-50 px-3 py-2 text-sm text-rose-700">
            {error}
          </p>
        )}
        {d.testMode && (
          <p className="rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-800">
            Test mode: Razorpay isn&apos;t set up, so paying marks the bill paid
            without taking money (development only).
          </p>
        )}
        <div className="grid gap-2 sm:grid-cols-[1fr_auto]">
          <Button size="lg" className="h-11" onClick={pay} disabled={paying}>
            {paying ? <Loader2 className="animate-spin" /> : <CreditCard />} Pay{" "}
            {inr(d.totalPaise)}
          </Button>
          <PdfButton token={token} />
        </div>
        <p className="flex items-center justify-center gap-1.5 text-xs text-muted-foreground">
          <ShieldCheck className="size-3.5" /> Secure payment by Razorpay: UPI,
          cards, net banking and wallets.
        </p>
      </div>
    </Card>
  );
}

function Card({ children }: { children: React.ReactNode }) {
  return (
    <div className="overflow-hidden rounded-xl border bg-white shadow-sm">
      {children}
    </div>
  );
}

function State({
  icon,
  title,
  text,
}: {
  icon: React.ReactNode;
  title: string;
  text: string;
}) {
  return (
    <div className="flex flex-col items-center gap-2 px-6 pt-8 pb-4 text-center">
      {icon}
      <h1 className="text-lg font-semibold text-slate-900">{title}</h1>
      <p className="text-sm text-slate-600">{text}</p>
    </div>
  );
}

function SignInButton({ primary }: { primary?: boolean }) {
  return (
    <div className="px-6 pb-6 text-center">
      <Button
        variant={primary ? "default" : "outline"}
        render={<Link href={SIGN_IN} />}
        nativeButton={false}
      >
        <LogIn /> Sign in to pay
      </Button>
    </div>
  );
}

function PdfButton({ token }: { token: string }) {
  return (
    <div className="flex justify-center px-6 pb-6 sm:p-0">
      <Button
        size="lg"
        variant="outline"
        className="h-11"
        render={<a href={`/api/pay/${token}/pdf`} />}
        nativeButton={false}
      >
        <Download /> Invoice PDF
      </Button>
    </div>
  );
}
