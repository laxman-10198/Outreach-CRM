"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  Building2,
  CreditCard,
  Download,
  Eye,
  FileText,
  IndianRupee,
  Link2,
  Loader2,
  MoreHorizontal,
  Receipt,
  Save,
  Send,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import { Panel } from "@/components/common/card-section";
import { Field } from "@/components/common/field";
import { KpiCard } from "@/components/common/kpi-card";
import { PageHeader } from "@/components/common/page-header";
import { SimpleSelect } from "@/components/common/simple-select";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { useMe } from "@/hooks/use-me";
import { loadCheckout } from "@/lib/razorpay-checkout";
import { api, qs } from "@/lib/api-client";
import {
  BILLABLE_KINDS,
  BILLABLE_META,
  type BillableKind,
} from "@/lib/constants";
import { cn } from "@/lib/utils";

// ─── Types & helpers ─────────────────────────────────────────────────────────

type InvoiceRow = {
  _id: string;
  number: string;
  company: string;
  companyName: string;
  periodStart: string;
  totalPaise: number;
  status: "UNPAID" | "PAID" | "VOID";
  dueAt: string;
  paidAt?: string;
  emailedAt?: string;
  emailedTo?: string;
  createdAt: string;
  overdue: boolean;
  payment?: { method?: string };
};
type CompanyBilling = {
  legalName?: string;
  address?: string;
  gstin?: string;
  email?: string;
  phone?: string;
};
type CompanySummary = {
  company: { _id: string; name: string; billing: CompanyBilling } | null;
  prices: Record<BillableKind, number>;
  gstPercent: number;
  since: string;
  usage: { kind: BillableKind; quantity: number; amountPaise: number }[];
  unbilledPaise: number;
  unbilledGstPaise: number;
  outstandingPaise: number;
  unpaidCount: number;
  overdue: { number: string; totalPaise: number; dueAt: string } | null;
  byUser: UserUsage[];
  paymentsTestMode: boolean;
};
type UserUsage = {
  user: string | null;
  name: string;
  email: string;
  role: string;
  usage: Record<BillableKind, { quantity: number; amountPaise: number }>;
  totalPaise: number;
};
type InvoiceDetail = InvoiceRow & {
  lines: {
    kind: BillableKind;
    description: string;
    quantity: number;
    unitPaise: number;
    amountPaise: number;
  }[];
  subtotalPaise: number;
  gstPercent: number;
  gstPaise: number;
  byUser: UserUsage[];
};
type OverviewRow = {
  _id: string;
  name: string;
  active: boolean;
  usage: Record<BillableKind, number>;
  unbilledPaise: number;
  outstandingPaise: number;
  unpaid: number;
  overdue: number;
};
type Settings = {
  prices: Record<BillableKind, number>;
  gstPercent: number;
  gstDisplay: "gst" | "cgst_sgst" | "igst";
  dueDay: number;
  payLinkDays: number;
  invoicePrefix: string;
  invoiceNote: string;
  seller: {
    brand: string;
    legalName: string;
    address: string;
    state: string;
    gstin: string;
    pan: string;
    sac: string;
    email: string;
    phone: string;
    website: string;
  };
};

export const inr = (paise: number) =>
  `₹${(paise / 100).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const day = (d?: string) =>
  d
    ? new Date(d).toLocaleDateString("en-IN", {
        day: "2-digit",
        month: "short",
        year: "numeric",
      })
    : "—";
const month = (d: string) =>
  new Date(d).toLocaleDateString("en-IN", {
    month: "long",
    year: "numeric",
    timeZone: "Asia/Kolkata",
  });

function useInvoices(company?: string) {
  return useQuery({
    queryKey: ["invoices", company ?? "all"],
    queryFn: () =>
      api
        .get<{ items: InvoiceRow[] }>(`/api/billing/invoices${qs({ company })}`)
        .then((r) => r.items),
  });
}

function StatusBadge({ inv }: { inv: InvoiceRow }) {
  const [label, cls] =
    inv.status === "PAID"
      ? ["Paid", "bg-emerald-50 text-emerald-700"]
      : inv.status === "VOID"
        ? ["Cancelled", "bg-slate-100 text-slate-600"]
        : inv.overdue
          ? ["Overdue", "bg-rose-50 text-rose-700"]
          : ["Due", "bg-amber-50 text-amber-700"];
  return (
    <span className={cn("rounded px-1.5 py-0.5 text-xs font-medium", cls)}>
      {label}
    </span>
  );
}

// ─── Page ────────────────────────────────────────────────────────────────────

export function BillingView() {
  const { isSuperAdmin, isLoading } = useMe();
  if (isLoading) return <Skeleton className="h-64 w-full" />;
  return isSuperAdmin ? <PlatformBilling /> : <CompanyBillingPage />;
}

// ─── Company Admin ───────────────────────────────────────────────────────────

function CompanyBillingPage() {
  const summary = useQuery({
    queryKey: ["billing-summary", "mine"],
    queryFn: () => api.get<CompanySummary>("/api/billing/summary"),
  });
  const invoices = useInvoices();
  const s = summary.data;
  return (
    <div className="space-y-5">
      <PageHeader
        title="Billing"
        description="Pay for what your company uses. Each month's bill is created on the 1st and emailed to you; pay it by the 7th."
      />
      <div className="grid gap-4 sm:grid-cols-3">
        <KpiCard
          icon={IndianRupee}
          tone="teal"
          loading={summary.isLoading}
          value={s ? inr(s.unbilledPaise) : undefined}
          label="This month so far"
          hint={
            s
              ? `+ ${inr(s.unbilledGstPaise)} GST · billed on the 1st`
              : undefined
          }
        />
        <KpiCard
          icon={Receipt}
          tone={s?.overdue ? "rose" : "orange"}
          loading={summary.isLoading}
          value={s ? inr(s.outstandingPaise) : undefined}
          label="Unpaid bills"
          hint={
            s
              ? `${s.unpaidCount} invoice${s.unpaidCount === 1 ? "" : "s"}`
              : undefined
          }
        />
        <KpiCard
          icon={FileText}
          tone="blue"
          loading={invoices.isLoading}
          value={invoices.data?.length}
          label="Invoices"
        />
      </div>

      <div className="grid gap-5 lg:grid-cols-[1.4fr_1fr]">
        <Panel
          title="Usage this month"
          icon={<IndianRupee className="size-4 text-teal-700" />}
          bodyClassName="p-0"
        >
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="pl-4">What</TableHead>
                <TableHead className="text-right">Price</TableHead>
                <TableHead className="text-right">Used</TableHead>
                <TableHead className="pr-4 text-right">Amount</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {BILLABLE_KINDS.map((k) => {
                const u = s?.usage.find((x) => x.kind === k);
                return (
                  <TableRow key={k}>
                    <TableCell className="pl-4">
                      <span className="font-medium text-slate-800">
                        {BILLABLE_META[k].label}
                      </span>
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {s
                        ? `${inr(s.prices[k])} / ${BILLABLE_META[k].unit}`
                        : "—"}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {u?.quantity ?? 0}
                    </TableCell>
                    <TableCell className="pr-4 text-right tabular-nums">
                      {inr(u?.amountPaise ?? 0)}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
          <p className="border-t px-4 py-3 text-xs text-muted-foreground">
            Prices exclude {s?.gstPercent ?? 18}% GST. A Lead Search is charged
            when it runs (loading more results is free), a lead when it is first
            added to your CRM (search, by hand or import), and an email when we
            find one on a lead&apos;s website.
          </p>
        </Panel>
        {s?.company && <BillingDetailsForm details={s.company.billing} />}
      </div>

      <Panel
        title="Cost by employee this month"
        icon={<Users className="size-4 text-teal-700" />}
        bodyClassName="p-0"
      >
        <UserUsageTable
          rows={s?.byUser}
          loading={summary.isLoading}
          empty="No usage yet this month."
        />
      </Panel>

      <InvoicesPanel
        invoices={invoices.data}
        loading={invoices.isLoading}
        testMode={s?.paymentsTestMode}
      />
    </div>
  );
}

function BillingDetailsForm({
  details,
  company,
}: {
  details: CompanyBilling;
  company?: string;
}) {
  const qc = useQueryClient();
  const [v, setV] = useState<Required<CompanyBilling>>({
    legalName: details.legalName ?? "",
    address: details.address ?? "",
    gstin: details.gstin ?? "",
    email: details.email ?? "",
    phone: details.phone ?? "",
  });
  const save = useMutation({
    mutationFn: () => api.put(`/api/billing/company${qs({ company })}`, v),
    onSuccess: () => {
      toast.success("Billing details saved. They appear on your next invoice.");
      qc.invalidateQueries({ queryKey: ["billing-summary"] });
    },
    onError: (e) => toast.error(e.message),
  });
  const set =
    (k: keyof CompanyBilling) =>
    (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      setV((s) => ({ ...s, [k]: e.target.value }));
  return (
    <Panel
      title="Billing details"
      icon={<Building2 className="size-4 text-teal-700" />}
    >
      <form
        className="grid gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          save.mutate();
        }}
      >
        <Field label="Name on invoice" htmlFor="b-name">
          <Input
            id="b-name"
            value={v.legalName}
            onChange={set("legalName")}
            placeholder="Company's registered name"
          />
        </Field>
        <Field label="Address" htmlFor="b-addr">
          <Textarea
            id="b-addr"
            rows={2}
            value={v.address}
            onChange={set("address")}
          />
        </Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="GSTIN (optional)" htmlFor="b-gst">
            <Input
              id="b-gst"
              value={v.gstin}
              onChange={set("gstin")}
              maxLength={15}
              className="uppercase"
            />
          </Field>
          <Field label="Send invoices to" htmlFor="b-email">
            <Input
              id="b-email"
              type="email"
              value={v.email}
              onChange={set("email")}
              placeholder="Company Admin's email"
            />
          </Field>
          <Field label="Phone (optional)" htmlFor="b-phone">
            <Input id="b-phone" value={v.phone} onChange={set("phone")} />
          </Field>
        </div>
        <Button
          type="submit"
          className="justify-self-start"
          disabled={save.isPending}
        >
          {save.isPending ? <Loader2 className="animate-spin" /> : <Save />}{" "}
          Save
        </Button>
      </form>
    </Panel>
  );
}

// ─── Invoices table (both roles) ─────────────────────────────────────────────

function InvoicesPanel({
  invoices,
  loading,
  testMode,
  showCompany,
}: {
  invoices?: InvoiceRow[];
  loading: boolean;
  testMode?: boolean;
  showCompany?: boolean;
}) {
  const qc = useQueryClient();
  const { isSuperAdmin } = useMe();
  const [paying, setPaying] = useState<string | null>(null);
  const [acting, setActing] = useState<{
    inv: InvoiceRow;
    action: "mark_paid" | "void" | "resend";
  } | null>(null);
  const [viewing, setViewing] = useState<InvoiceRow | null>(null);
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["invoices"] });
    qc.invalidateQueries({ queryKey: ["billing-summary"] });
    qc.invalidateQueries({ queryKey: ["bill-alert"] });
  };

  const copyPayLink = async (inv: InvoiceRow) => {
    try {
      const r = await api.get<{ url: string; expiresAt: string }>(
        `/api/billing/invoices/${inv._id}/link`,
      );
      await navigator.clipboard.writeText(r.url);
      toast.success(
        `Payment link for ${inv.number} copied. It works until ${day(r.expiresAt)}.`,
      );
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  const pay = async (inv: InvoiceRow) => {
    setPaying(inv._id);
    try {
      const r = await api.post<{
        testMode?: boolean;
        keyId: string;
        orderId: string;
        amountPaise: number;
        number: string;
        brand: string;
        prefill: Record<string, string>;
      }>(`/api/billing/invoices/${inv._id}/pay`);
      if (r.testMode) {
        toast.success(`${inv.number} marked paid (test mode, no money taken).`);
        refresh();
        return;
      }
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
            await api.post(`/api/billing/invoices/${inv._id}/verify`, resp);
            toast.success(
              `Thanks! ${inv.number} is paid. A receipt is on its way.`,
            );
          } catch (e) {
            toast.error((e as Error).message);
          } finally {
            refresh();
          }
        },
      });
      rzp.on("payment.failed", (resp) =>
        toast.error(resp.error?.description ?? "Payment failed"),
      );
      rzp.open();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setPaying(null);
    }
  };

  return (
    <Panel
      title="Invoices"
      icon={<FileText className="size-4 text-teal-700" />}
      bodyClassName="p-0"
    >
      {testMode && (
        <p className="border-b bg-amber-50 px-4 py-2 text-xs text-amber-800">
          Test mode: Razorpay isn&apos;t set up, so “Pay now” marks the bill
          paid without taking money (development only).
        </p>
      )}
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="pl-4">Invoice</TableHead>
            {showCompany && <TableHead>Company</TableHead>}
            <TableHead>Period</TableHead>
            <TableHead className="text-right">Amount</TableHead>
            <TableHead>Status</TableHead>
            <TableHead>Due / paid</TableHead>
            <TableHead className="pr-4 text-right">
              <span className="sr-only">Actions</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {loading ? (
            <TableRow>
              <TableCell colSpan={7} className="p-4">
                <Skeleton className="h-8 w-full" />
              </TableCell>
            </TableRow>
          ) : !invoices?.length ? (
            <TableRow>
              <TableCell
                colSpan={7}
                className="p-6 text-center text-sm text-muted-foreground"
              >
                No invoices yet. The first one is created on the 1st of next
                month.
              </TableCell>
            </TableRow>
          ) : (
            invoices.map((inv) => (
              <TableRow key={inv._id}>
                <TableCell className="pl-4 font-medium text-slate-800">
                  {inv.number}
                </TableCell>
                {showCompany && <TableCell>{inv.companyName}</TableCell>}
                <TableCell>{month(inv.periodStart)}</TableCell>
                <TableCell className="text-right font-medium tabular-nums">
                  {inr(inv.totalPaise)}
                </TableCell>
                <TableCell>
                  <StatusBadge inv={inv} />
                </TableCell>
                <TableCell className="text-sm text-slate-600">
                  {inv.status === "PAID"
                    ? `Paid ${day(inv.paidAt)}`
                    : inv.status === "VOID"
                      ? "—"
                      : `Due ${day(inv.dueAt)}`}
                </TableCell>
                <TableCell className="pr-4">
                  <div className="flex items-center justify-end gap-2">
                    {!isSuperAdmin && inv.status === "UNPAID" && (
                      <Button
                        size="sm"
                        onClick={() => pay(inv)}
                        disabled={paying === inv._id}
                      >
                        {paying === inv._id ? (
                          <Loader2 className="animate-spin" />
                        ) : (
                          <CreditCard />
                        )}{" "}
                        Pay now
                      </Button>
                    )}
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => setViewing(inv)}
                    >
                      <Eye /> Details
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      render={
                        <a href={`/api/billing/invoices/${inv._id}/pdf`} />
                      }
                      nativeButton={false}
                    >
                      <Download /> PDF
                    </Button>
                    {isSuperAdmin && (
                      <DropdownMenu>
                        <DropdownMenuTrigger
                          render={
                            <Button
                              size="icon-sm"
                              variant="ghost"
                              aria-label="More"
                            />
                          }
                        >
                          <MoreHorizontal />
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem
                            onClick={() =>
                              window.open(
                                `/api/billing/invoices/${inv._id}/pdf?view=1`,
                                "_blank",
                              )
                            }
                          >
                            <FileText /> View
                          </DropdownMenuItem>
                          {inv.status !== "VOID" && (
                            <DropdownMenuItem
                              onClick={() =>
                                setActing({ inv, action: "resend" })
                              }
                            >
                              <Send /> Email again
                            </DropdownMenuItem>
                          )}
                          {inv.status === "UNPAID" && (
                            <>
                              <DropdownMenuItem
                                onClick={() => copyPayLink(inv)}
                              >
                                <Link2 /> Copy payment link
                              </DropdownMenuItem>
                              <DropdownMenuItem
                                onClick={() =>
                                  setActing({ inv, action: "mark_paid" })
                                }
                              >
                                <IndianRupee /> Mark paid
                              </DropdownMenuItem>
                              <DropdownMenuSeparator />
                              <DropdownMenuItem
                                variant="destructive"
                                onClick={() =>
                                  setActing({ inv, action: "void" })
                                }
                              >
                                Cancel invoice
                              </DropdownMenuItem>
                            </>
                          )}
                        </DropdownMenuContent>
                      </DropdownMenu>
                    )}
                  </div>
                </TableCell>
              </TableRow>
            ))
          )}
        </TableBody>
      </Table>
      {acting && (
        <InvoiceActionDialog
          {...acting}
          onClose={() => setActing(null)}
          onDone={refresh}
        />
      )}
      {viewing && (
        <InvoiceDetailsDialog inv={viewing} onClose={() => setViewing(null)} />
      )}
    </Panel>
  );
}

function InvoiceActionDialog({
  inv,
  action,
  onClose,
  onDone,
}: {
  inv: InvoiceRow;
  action: "mark_paid" | "void" | "resend";
  onClose: () => void;
  onDone: () => void;
}) {
  const [method, setMethod] = useState("bank_transfer");
  const [reference, setReference] = useState("");
  const [note, setNote] = useState("");
  const [to, setTo] = useState(inv.emailedTo ?? "");
  const run = useMutation({
    mutationFn: () =>
      api.patch(
        `/api/billing/invoices/${inv._id}`,
        action === "mark_paid"
          ? { action, method, reference, note }
          : action === "void"
            ? { action, note }
            : { action, to },
      ),
    onSuccess: () => {
      toast.success(
        action === "mark_paid"
          ? "Marked paid. A receipt was emailed."
          : action === "void"
            ? "Invoice cancelled. Its usage goes on the next bill."
            : "Invoice emailed",
      );
      onDone();
      onClose();
    },
    onError: (e) => toast.error(e.message),
  });
  const title =
    action === "mark_paid"
      ? `Record payment for ${inv.number}`
      : action === "void"
        ? `Cancel ${inv.number}?`
        : `Email ${inv.number}`;
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>
            {action === "mark_paid"
              ? `${inv.companyName} paid ${inr(inv.totalPaise)} outside Razorpay (bank transfer, UPI, cheque…).`
              : action === "void"
                ? "The usage on this invoice goes back to unbilled and is included in the next invoice."
                : "Sends the invoice PDF with your MSG91 invoice template."}
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-3">
          {action === "mark_paid" && (
            <>
              <Field label="Paid by">
                <SimpleSelect
                  value={method}
                  onChange={setMethod}
                  options={[
                    { value: "bank_transfer", label: "Bank transfer" },
                    { value: "upi", label: "UPI" },
                    { value: "cheque", label: "Cheque" },
                    { value: "cash", label: "Cash" },
                    { value: "other", label: "Other" },
                  ]}
                />
              </Field>
              <Field label="Reference (UTR / cheque no.)" htmlFor="ref">
                <Input
                  id="ref"
                  value={reference}
                  onChange={(e) => setReference(e.target.value)}
                />
              </Field>
            </>
          )}
          {action !== "resend" ? (
            <Field label="Note (optional)" htmlFor="note">
              <Input
                id="note"
                value={note}
                onChange={(e) => setNote(e.target.value)}
              />
            </Field>
          ) : (
            <Field label="Send to" htmlFor="to">
              <Input
                id="to"
                type="email"
                value={to}
                onChange={(e) => setTo(e.target.value)}
                placeholder="Company's billing email"
              />
            </Field>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Close
          </Button>
          <Button
            variant={action === "void" ? "destructive" : "default"}
            onClick={() => run.mutate()}
            disabled={run.isPending}
          >
            {run.isPending && <Loader2 className="animate-spin" />}
            {action === "mark_paid"
              ? "Mark paid"
              : action === "void"
                ? "Cancel invoice"
                : "Send"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ─── Super Admin ─────────────────────────────────────────────────────────────

function PlatformBilling() {
  const qc = useQueryClient();
  const summary = useQuery({
    queryKey: ["billing-summary", "overview"],
    queryFn: () =>
      api.get<{
        overview: OverviewRow[];
        prices: Record<BillableKind, number>;
      }>("/api/billing/summary"),
  });
  const invoices = useInvoices();
  const rows = summary.data?.overview ?? [];
  const bill = useMutation({
    mutationFn: (company: string) =>
      api.post<{ number: string }>("/api/billing/invoices", { company }),
    onSuccess: (r) => {
      toast.success(`Invoice ${r.number} created and emailed`);
      qc.invalidateQueries({ queryKey: ["invoices"] });
      qc.invalidateQueries({ queryKey: ["billing-summary"] });
    },
    onError: (e) => toast.error(e.message),
  });
  const total = (k: keyof OverviewRow) =>
    rows.reduce((t, r) => t + (r[k] as number), 0);
  const [detailsFor, setDetailsFor] = useState<OverviewRow | null>(null);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Billing"
        description="You set the prices; each company pays for what it uses. Bills are created on the 1st, emailed with a PDF and a payment link, and due by the 7th."
      />
      <div className="grid gap-4 sm:grid-cols-3">
        <KpiCard
          icon={IndianRupee}
          tone="teal"
          loading={summary.isLoading}
          value={inr(total("unbilledPaise"))}
          label="Unbilled usage (before GST)"
        />
        <KpiCard
          icon={Receipt}
          tone="orange"
          loading={summary.isLoading}
          value={inr(total("outstandingPaise"))}
          label="Outstanding"
          hint={`${total("unpaid")} unpaid invoices`}
        />
        <KpiCard
          icon={AlertTriangle}
          tone="rose"
          loading={summary.isLoading}
          value={total("overdue")}
          label="Overdue invoices"
          hint="Those companies can't run paid actions"
        />
      </div>
      <Tabs defaultValue="overview">
        <TabsList>
          <TabsTrigger value="overview">Companies</TabsTrigger>
          <TabsTrigger value="invoices">Invoices</TabsTrigger>
          <TabsTrigger value="settings">
            Prices &amp; invoice settings
          </TabsTrigger>
        </TabsList>
        <TabsContent value="overview" className="mt-4">
          <Panel bodyClassName="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="pl-4">Company</TableHead>
                  <TableHead className="text-right">Searches</TableHead>
                  <TableHead className="text-right">Leads added</TableHead>
                  <TableHead className="text-right">Emails found</TableHead>
                  <TableHead className="text-right">Resets</TableHead>
                  <TableHead className="text-right">Unbilled</TableHead>
                  <TableHead className="text-right">Outstanding</TableHead>
                  <TableHead className="pr-4 text-right">
                    <span className="sr-only">Actions</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {summary.isLoading ? (
                  <TableRow>
                    <TableCell colSpan={8} className="p-4">
                      <Skeleton className="h-8 w-full" />
                    </TableCell>
                  </TableRow>
                ) : (
                  rows.map((r) => (
                    <TableRow key={r._id}>
                      <TableCell className="pl-4 font-medium text-slate-800">
                        {r.name}
                        {!r.active && (
                          <span className="ml-2 text-xs text-rose-700">
                            Blocked
                          </span>
                        )}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {r.usage.lead_search}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {r.usage.lead_added}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {r.usage.email_found}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {r.usage.password_reset}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {inr(r.unbilledPaise)}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {inr(r.outstandingPaise)}
                        {r.overdue > 0 && (
                          <span className="ml-1.5 rounded bg-rose-50 px-1.5 py-0.5 text-xs font-medium text-rose-700">
                            Overdue
                          </span>
                        )}
                      </TableCell>
                      <TableCell className="pr-4 text-right">
                        <div className="flex justify-end gap-2">
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => setDetailsFor(r)}
                          >
                            <Users /> Employees
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={!r.unbilledPaise || bill.isPending}
                            onClick={() =>
                              confirm(
                                `Bill ${r.name} ${inr(r.unbilledPaise)} + GST now? The invoice is emailed straight away.`,
                              ) && bill.mutate(r._id)
                            }
                          >
                            {bill.isPending && bill.variables === r._id ? (
                              <Loader2 className="animate-spin" />
                            ) : (
                              <FileText />
                            )}{" "}
                            Bill now
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </Panel>
        </TabsContent>
        <TabsContent value="invoices" className="mt-4">
          <InvoicesPanel
            invoices={invoices.data}
            loading={invoices.isLoading}
            showCompany
          />
        </TabsContent>
        <TabsContent value="settings" className="mt-4">
          <SettingsForm />
        </TabsContent>
      </Tabs>
      {detailsFor && (
        <CompanyUsageDialog
          company={detailsFor}
          onClose={() => setDetailsFor(null)}
        />
      )}
    </div>
  );
}

function SettingsForm() {
  const settings = useQuery({
    queryKey: ["billing-settings"],
    queryFn: () => api.get<Settings>("/api/billing/settings"),
  });
  if (!settings.data) return <Skeleton className="h-96 w-full" />;
  return <SettingsFields initial={settings.data} />;
}

function SettingsFields({ initial }: { initial: Settings }) {
  const qc = useQueryClient();
  const [v, setV] = useState<Settings>(initial);
  // Prices are edited in rupees and stored in paise.
  const [rupees, setRupees] = useState<Record<BillableKind, string>>(
    Object.fromEntries(
      BILLABLE_KINDS.map((k) => [
        k,
        String((initial.prices?.[k] ?? BILLABLE_META[k].defaultPaise) / 100),
      ]),
    ) as Record<BillableKind, string>,
  );
  const save = useMutation({
    mutationFn: () =>
      api.put("/api/billing/settings", {
        ...v,
        prices: Object.fromEntries(
          BILLABLE_KINDS.map((k) => [
            k,
            Math.round(Number(rupees[k] || 0) * 100),
          ]),
        ),
      }),
    onSuccess: () => {
      toast.success("Billing settings saved. New prices apply from now on.");
      qc.invalidateQueries({ queryKey: ["billing-settings"] });
      qc.invalidateQueries({ queryKey: ["billing-summary"] });
    },
    onError: (e) => toast.error(e.message),
  });
  const seller = (k: keyof Settings["seller"]) => ({
    value: v.seller[k] ?? "",
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      setV((s) => ({ ...s, seller: { ...s.seller, [k]: e.target.value } })),
  });

  return (
    <form
      className="grid gap-5 lg:grid-cols-2"
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate();
      }}
    >
      <Panel
        title="Prices"
        icon={<IndianRupee className="size-4 text-teal-700" />}
      >
        <div className="grid gap-3">
          {BILLABLE_KINDS.map((k) => (
            <Field
              key={k}
              label={`${BILLABLE_META[k].label} (₹ per ${BILLABLE_META[k].unit})`}
              htmlFor={`p-${k}`}
            >
              <Input
                id={`p-${k}`}
                type="number"
                min={0}
                step="0.01"
                value={rupees[k]}
                onChange={(e) =>
                  setRupees((r) => ({ ...r, [k]: e.target.value }))
                }
              />
            </Field>
          ))}
          <p className="text-xs text-muted-foreground">
            Changes apply to new usage. Usage already recorded keeps the price
            it was charged at.
          </p>
        </div>
      </Panel>

      <Panel
        title="Tax & invoices"
        icon={<Receipt className="size-4 text-teal-700" />}
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="GST %" htmlFor="gst">
            <Input
              id="gst"
              type="number"
              min={0}
              max={28}
              step="0.01"
              value={v.gstPercent}
              onChange={(e) =>
                setV((s) => ({ ...s, gstPercent: Number(e.target.value) }))
              }
            />
          </Field>
          <Field label="Show GST as">
            <SimpleSelect
              value={v.gstDisplay}
              onChange={(x) =>
                setV((s) => ({ ...s, gstDisplay: x as Settings["gstDisplay"] }))
              }
              options={[
                { value: "gst", label: "GST (one line)" },
                { value: "cgst_sgst", label: "CGST + SGST (same state)" },
                { value: "igst", label: "IGST (other state)" },
              ]}
            />
          </Field>
          <Field
            label="Invoice number prefix"
            htmlFor="prefix"
            hint={`e.g. ${v.invoicePrefix || "LLC"}-2026-0001`}
          >
            <Input
              id="prefix"
              value={v.invoicePrefix}
              onChange={(e) =>
                setV((s) => ({ ...s, invoicePrefix: e.target.value }))
              }
            />
          </Field>
          <Field
            label="Pay by (day of the month)"
            htmlFor="due"
            hint="Bills made on the 1st are due by this day. After it, Lead Search, adding leads and email stop until paid."
          >
            <Input
              id="due"
              type="number"
              min={1}
              max={28}
              value={v.dueDay ?? 7}
              onChange={(e) =>
                setV((s) => ({ ...s, dueDay: Number(e.target.value) }))
              }
            />
          </Field>
          <Field
            label="Email payment link works for (days)"
            htmlFor="paylink"
            hint="The “Pay now” link in the invoice email. After it expires, the company signs in and pays under Billing."
          >
            <Input
              id="paylink"
              type="number"
              min={1}
              max={60}
              value={v.payLinkDays ?? 7}
              onChange={(e) =>
                setV((s) => ({ ...s, payLinkDays: Number(e.target.value) }))
              }
            />
          </Field>
          <div className="sm:col-span-2">
            <Field
              label="Note printed on invoices (optional)"
              htmlFor="inote"
              hint="Bank details for transfers, terms, a thank-you…"
            >
              <Textarea
                id="inote"
                rows={3}
                value={v.invoiceNote}
                onChange={(e) =>
                  setV((s) => ({ ...s, invoiceNote: e.target.value }))
                }
              />
            </Field>
          </div>
        </div>
      </Panel>

      <Panel
        title="Your business details (printed as “From”)"
        icon={<Building2 className="size-4 text-teal-700" />}
        className="lg:col-span-2"
      >
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <Field label="Brand" htmlFor="s-brand">
            <Input id="s-brand" {...seller("brand")} />
          </Field>
          <Field label="Legal name" htmlFor="s-legal">
            <Input id="s-legal" {...seller("legalName")} />
          </Field>
          <Field label="State (place of supply)" htmlFor="s-state">
            <Input id="s-state" {...seller("state")} />
          </Field>
          <div className="sm:col-span-2 lg:col-span-3">
            <Field label="Address" htmlFor="s-addr">
              <Textarea id="s-addr" rows={2} {...seller("address")} />
            </Field>
          </div>
          <Field
            label="GSTIN"
            htmlFor="s-gstin"
            hint="Leave empty if not registered: invoices then say “Invoice”, not “Tax invoice”."
          >
            <Input
              id="s-gstin"
              className="uppercase"
              maxLength={15}
              {...seller("gstin")}
            />
          </Field>
          <Field label="PAN" htmlFor="s-pan">
            <Input
              id="s-pan"
              className="uppercase"
              maxLength={10}
              {...seller("pan")}
            />
          </Field>
          <Field label="SAC code" htmlFor="s-sac">
            <Input id="s-sac" {...seller("sac")} />
          </Field>
          <Field label="Email" htmlFor="s-email">
            <Input id="s-email" type="email" {...seller("email")} />
          </Field>
          <Field label="Phone" htmlFor="s-phone">
            <Input id="s-phone" {...seller("phone")} />
          </Field>
          <Field label="Website" htmlFor="s-web">
            <Input id="s-web" {...seller("website")} />
          </Field>
        </div>
      </Panel>

      <div className="lg:col-span-2">
        <Button type="submit" disabled={save.isPending}>
          {save.isPending ? <Loader2 className="animate-spin" /> : <Save />}{" "}
          Save settings
        </Button>
      </div>
    </form>
  );
}

// ─── Per-employee breakdown ──────────────────────────────────────────────────

const ROLE_LABEL: Record<string, string> = {
  COMPANY_ADMIN: "Company Admin",
  USER: "Employee",
};

function UserUsageTable({
  rows,
  loading,
  empty,
}: {
  rows?: UserUsage[];
  loading?: boolean;
  empty: string;
}) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead className="pl-4">Employee</TableHead>
          {BILLABLE_KINDS.map((k) => (
            <TableHead key={k} className="text-right">
              {BILLABLE_META[k].label}
            </TableHead>
          ))}
          <TableHead className="pr-4 text-right">Cost</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {loading ? (
          <TableRow>
            <TableCell colSpan={BILLABLE_KINDS.length + 2} className="p-4">
              <Skeleton className="h-8 w-full" />
            </TableCell>
          </TableRow>
        ) : !rows?.length ? (
          <TableRow>
            <TableCell
              colSpan={BILLABLE_KINDS.length + 2}
              className="p-6 text-center text-sm text-muted-foreground"
            >
              {empty}
            </TableCell>
          </TableRow>
        ) : (
          rows.map((u) => (
            <TableRow key={u.user ?? "none"}>
              <TableCell className="pl-4">
                <span className="block font-medium text-slate-800">
                  {u.name}
                </span>
                <span className="block text-xs text-muted-foreground">
                  {[ROLE_LABEL[u.role], u.email].filter(Boolean).join(" · ")}
                </span>
              </TableCell>
              {BILLABLE_KINDS.map((k) => (
                <TableCell key={k} className="text-right tabular-nums">
                  {u.usage[k]?.quantity ?? 0}
                  {u.usage[k]?.amountPaise ? (
                    <span className="block text-xs text-muted-foreground">
                      {inr(u.usage[k].amountPaise)}
                    </span>
                  ) : null}
                </TableCell>
              ))}
              <TableCell className="pr-4 text-right font-medium tabular-nums">
                {inr(u.totalPaise)}
              </TableCell>
            </TableRow>
          ))
        )}
      </TableBody>
    </Table>
  );
}

function InvoiceDetailsDialog({
  inv,
  onClose,
}: {
  inv: InvoiceRow;
  onClose: () => void;
}) {
  const q = useQuery({
    queryKey: ["invoice", inv._id],
    queryFn: () => api.get<InvoiceDetail>(`/api/billing/invoices/${inv._id}`),
  });
  const d = q.data;
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-4xl">
        <DialogHeader>
          <DialogTitle>
            Invoice {inv.number} · {inv.companyName}
          </DialogTitle>
          <DialogDescription>
            {month(inv.periodStart)} · <StatusBadge inv={inv} />
          </DialogDescription>
        </DialogHeader>
        {!d ? (
          <Skeleton className="h-40 w-full" />
        ) : (
          <div className="space-y-5">
            <div className="rounded-lg border">
              <Table>
                <TableBody>
                  {d.lines.map((l, i) => (
                    <TableRow key={i}>
                      <TableCell className="pl-4">{l.description}</TableCell>
                      <TableCell className="pr-4 text-right tabular-nums">
                        {inr(l.amountPaise)}
                      </TableCell>
                    </TableRow>
                  ))}
                  <TableRow>
                    <TableCell className="pl-4 text-muted-foreground">
                      Subtotal
                    </TableCell>
                    <TableCell className="pr-4 text-right tabular-nums">
                      {inr(d.subtotalPaise)}
                    </TableCell>
                  </TableRow>
                  <TableRow>
                    <TableCell className="pl-4 text-muted-foreground">
                      GST @ {d.gstPercent}%
                    </TableCell>
                    <TableCell className="pr-4 text-right tabular-nums">
                      {inr(d.gstPaise)}
                    </TableCell>
                  </TableRow>
                  <TableRow>
                    <TableCell className="pl-4 font-semibold">Total</TableCell>
                    <TableCell className="pr-4 text-right font-semibold tabular-nums">
                      {inr(d.totalPaise)}
                    </TableCell>
                  </TableRow>
                </TableBody>
              </Table>
            </div>
            <div>
              <p className="mb-2 text-sm font-medium text-slate-800">
                Cost by employee (before GST)
              </p>
              <div className="rounded-lg border">
                <UserUsageTable
                  rows={d.byUser}
                  empty={
                    inv.status === "VOID"
                      ? "This invoice was cancelled; its usage moved to the next bill."
                      : "No usage on this invoice."
                  }
                />
              </div>
            </div>
          </div>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Close
          </Button>
          <Button
            render={<a href={`/api/billing/invoices/${inv._id}/pdf`} />}
            nativeButton={false}
          >
            <Download /> Download PDF
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function CompanyUsageDialog({
  company,
  onClose,
}: {
  company: OverviewRow;
  onClose: () => void;
}) {
  const q = useQuery({
    queryKey: ["billing-summary", company._id],
    queryFn: () =>
      api.get<CompanySummary>(
        `/api/billing/summary${qs({ company: company._id })}`,
      ),
  });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-4xl">
        <DialogHeader>
          <DialogTitle>{company.name}: unbilled usage by employee</DialogTitle>
          <DialogDescription>
            Not yet invoiced: {inr(company.unbilledPaise)} + GST. Past months
            are on each invoice&apos;s Details.
          </DialogDescription>
        </DialogHeader>
        <div className="rounded-lg border">
          <UserUsageTable
            rows={q.data?.byUser}
            loading={q.isLoading}
            empty="No unbilled usage."
          />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
