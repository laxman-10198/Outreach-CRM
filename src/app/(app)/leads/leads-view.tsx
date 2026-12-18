"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createColumnHelper, rowSelectionFeature, tableFeatures, useTable, type RowSelectionState } from "@tanstack/react-table";
import { ArrowDown, ArrowUp, ChevronDown, Download, FileUp, Loader2, Megaphone, Plus, Search, Trash2, UserPlus, Users } from "lucide-react";
import { toast } from "sonner";
import { LeadStatusBadge } from "@/components/common/badges";
import { EmptyState } from "@/components/common/empty-state";
import { PageHeader } from "@/components/common/page-header";
import { Pagination } from "@/components/common/pagination";
import { SimpleSelect } from "@/components/common/simple-select";
import { Stars } from "@/components/common/stars";
import { AddLeadDialog, ImportLeadsDialog, LeadThumb } from "@/components/leads/lead-dialogs";
import { AssignLeadsDialog, BulkTagButton, useEmployees } from "@/components/leads/assign-leads-dialog";
import { NewMessageButton } from "@/components/messages/new-message-dialog";
import { useCompanies } from "@/components/users/user-admin";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useDebounce } from "@/hooks/use-debounce";
import { useMe } from "@/hooks/use-me";
import { api, downloadPost, qs } from "@/lib/api-client";
import { LEAD_STATUSES, LEAD_STATUS_META, type LeadStatus } from "@/lib/constants";
import type { LeadRow, Paginated } from "@/lib/types";
import { formatDistanceToNow } from "date-fns";

const features = tableFeatures({ rowSelectionFeature });
const helper = createColumnHelper<typeof features, LeadRow>();
const emptyRows: LeadRow[] = [];

type SortKey = "createdAt" | "name" | "score" | "rating" | "lastContactedAt";

export function LeadsView() {
  const router = useRouter();
  const qc = useQueryClient();
  const { has, isAdmin, isSuperAdmin } = useMe();
  /** The Super Admin manages leads but doesn't add them; Lead Search is a company tool. */
  const canAdd = has("leads") && !isSuperAdmin;
  const companies = useCompanies(isSuperAdmin);
  const [company, setCompany] = useState("");
  /** Admins: only leads assigned to this employee. */
  const [employee, setEmployee] = useState("");
  const [assignOpen, setAssignOpen] = useState(false);
  const employees = useEmployees(isAdmin);
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [category, setCategory] = useState("");
  const [city, setCity] = useState("");
  const [contact, setContact] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [sort, setSort] = useState<{ key: SortKey; dir: "asc" | "desc" }>({ key: "createdAt", dir: "desc" });
  const [rowSelection, setRowSelection] = useState<RowSelectionState>({});
  const [addOpen, setAddOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const debouncedQ = useDebounce(q, 300);

  const filter = useMemo(
    () => ({
      q: debouncedQ || undefined,
      status: status || undefined,
      category: category || undefined,
      city: city || undefined,
      hasEmail: contact === "email" ? true : undefined,
      hasPhone: contact === "phone" ? true : undefined,
    }),
    [debouncedQ, status, category, city, contact],
  );

  /** Scope params (Super Admin's company filter) sent alongside the filter to list, facets and export. */
  const scope = useMemo(() => qs({ company: company || undefined, user: employee || undefined }), [company, employee]);

  const leads = useQuery({
    queryKey: ["leads", filter, company, employee, page, pageSize, sort],
    queryFn: () => api.get<Paginated<LeadRow>>(`/api/leads${qs({ ...filter, company: company || undefined, user: employee || undefined, page, pageSize, sort: sort.key, dir: sort.dir })}`),
    placeholderData: keepPreviousData,
  });
  const facets = useQuery({
    queryKey: ["lead-facets", company, employee],
    queryFn: () => api.get<{ categories: { value: string; count: number }[]; cities: { value: string; count: number }[]; statuses: Record<string, number> }>(`/api/leads/facets${scope}`),
    staleTime: 60_000,
  });

  const selectedIds = Object.keys(rowSelection).filter((k) => rowSelection[k]);

  const columns = useMemo(
    () =>
      helper.columns([
        helper.display({
          id: "select",
          header: ({ table }) => (
            <Checkbox
              checked={table.getIsAllPageRowsSelected()}
              indeterminate={table.getIsSomePageRowsSelected()}
              onCheckedChange={(v) => table.toggleAllPageRowsSelected(Boolean(v))}
              aria-label="Select all on this page"
            />
          ),
          cell: ({ row }) => <Checkbox checked={row.getIsSelected()} onCheckedChange={(v) => row.toggleSelected(Boolean(v))} onClick={(e) => e.stopPropagation()} aria-label="Select lead" />,
        }),
        helper.accessor("name", {
          header: "Business",
          cell: ({ row }) => (
            <div className="flex min-w-56 items-center gap-3">
              <LeadThumb name={row.original.name} photoName={row.original.photoName} />
              <div className="min-w-0">
              <Link href={`/leads/${row.original._id}`} className="font-medium text-slate-900 hover:text-primary" onClick={(e) => e.stopPropagation()}>
                {row.original.name}
              </Link>
              <div className="text-xs text-muted-foreground">{[row.original.category, row.original.city].filter(Boolean).join(" · ")}</div>
              {isAdmin && row.original.owner && (
                <div className="text-xs text-violet-700">
                  Assigned to {row.original.owner.name}
                  {isSuperAdmin && row.original.owner.company && <span className="text-muted-foreground"> · {row.original.owner.company.name}</span>}
                </div>
              )}
              </div>
            </div>
          ),
        }),
        helper.accessor("phone", { header: "Phone", cell: (c) => <span className="whitespace-nowrap">{c.getValue() ?? <span className="text-muted-foreground">—</span>}</span> }),
        helper.accessor("email", { header: "Email", cell: (c) => <span className="block max-w-56 truncate">{c.getValue() ?? <span className="text-muted-foreground">—</span>}</span> }),
        helper.accessor("rating", { header: "Rating", cell: ({ row }) => <Stars rating={row.original.rating} count={row.original.reviewCount} /> }),
        helper.accessor("score", {
          header: "Score",
          cell: (c) => <span className={`font-semibold tabular-nums ${c.getValue() >= 75 ? "text-emerald-700" : c.getValue() >= 55 ? "text-lime-700" : "text-amber-700"}`}>{c.getValue()}</span>,
        }),
        helper.accessor("status", { header: "Status", cell: (c) => <LeadStatusBadge status={c.getValue()} /> }),
        helper.accessor("lastContactedAt", {
          header: "Last contact",
          cell: (c) => <span className="whitespace-nowrap text-muted-foreground">{c.getValue() ? formatDistanceToNow(new Date(c.getValue()!), { addSuffix: true }) : "Never"}</span>,
        }),
        helper.accessor("createdAt", { header: "Added", cell: (c) => <span className="whitespace-nowrap text-muted-foreground">{formatDistanceToNow(new Date(c.getValue()), { addSuffix: true })}</span> }),
      ]),
    [isAdmin, isSuperAdmin],
  );

  const table = useTable({
    features,
    columns,
    data: leads.data?.items ?? emptyRows,
    getRowId: (r) => r._id,
    state: { rowSelection },
    onRowSelectionChange: setRowSelection,
  });

  const bulk = useMutation({
    mutationFn: (body: { action: "status" | "delete"; status?: LeadStatus }) => api.post<{ changed?: number; deleted?: number }>("/api/leads/bulk", { ids: selectedIds, ...body }),
    onSuccess: (r) => {
      toast.success(r.deleted != null ? `${r.deleted} lead(s) deleted` : `${r.changed} lead(s) updated`);
      setRowSelection({});
      qc.invalidateQueries({ queryKey: ["leads"] });
      qc.invalidateQueries({ queryKey: ["lead-facets"] });
      qc.invalidateQueries({ queryKey: ["nav-counts"] });
    },
    onError: (e) => toast.error(e.message),
  });

  async function exportLeads(scope: "all" | "selected" | "filtered", format: "xlsx" | "csv") {
    try {
      await downloadPost(`/api/leads/export${scope}`, { scope, format, ids: scope === "selected" ? selectedIds : undefined, filter: scope === "filtered" ? filter : undefined });
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  function startCampaign() {
    sessionStorage.setItem("lx:campaign-leads", JSON.stringify(selectedIds));
    router.push("/campaigns/new?from=selection");
  }

  const sortable: Partial<Record<string, SortKey>> = { name: "name", rating: "rating", score: "score", lastContactedAt: "lastContactedAt", createdAt: "createdAt" };
  const filtersActive = Boolean(q || status || category || city || contact || company || employee);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Leads"
        description="Every business in your CRM — filter, update status, export or start a campaign."
        actions={
          <>
            <NewMessageButton />
            <DropdownMenu>
              <DropdownMenuTrigger render={<Button variant="outline" size="lg" />}>
                <Download /> Export <ChevronDown />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-60">
                {(["xlsx", "csv"] as const).map((f, i) => (
                  <DropdownMenuGroup key={f}>
                    {i > 0 && <DropdownMenuSeparator />}
                    <DropdownMenuLabel>{f === "xlsx" ? "Excel (.xlsx)" : "CSV"}</DropdownMenuLabel>
                    <DropdownMenuItem onClick={() => exportLeads("all", f)}>Export all</DropdownMenuItem>
                    <DropdownMenuItem onClick={() => exportLeads("filtered", f)} disabled={!filtersActive}>
                      Export filtered ({leads.data?.total ?? 0})
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => exportLeads("selected", f)} disabled={!selectedIds.length}>
                      Export selected ({selectedIds.length})
                    </DropdownMenuItem>
                  </DropdownMenuGroup>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
            {canAdd && (
              <>
                <Button variant="outline" size="lg" onClick={() => setImportOpen(true)}>
                  <FileUp /> Import
                </Button>
                <Button size="lg" onClick={() => setAddOpen(true)}>
                  <Plus /> Add lead
                </Button>
              </>
            )}
          </>
        }
      />

      <div className="flex flex-wrap gap-1.5">
        <StatusChip label="All" count={Object.values(facets.data?.statuses ?? {}).reduce((a, b) => a + b, 0)} active={!status} onClick={() => (setStatus(""), setPage(1))} />
        {LEAD_STATUSES.map((s) => (
          <StatusChip key={s} label={LEAD_STATUS_META[s].label} count={facets.data?.statuses[s] ?? 0} active={status === s} onClick={() => (setStatus(s), setPage(1))} />
        ))}
      </div>

      <div className="rounded-xl border bg-card shadow-xs">
        <div className={`grid gap-2 border-b p-3 sm:grid-cols-2 ${isSuperAdmin ? "lg:grid-cols-[minmax(0,2fr)_repeat(4,minmax(0,1fr))]" : "lg:grid-cols-[minmax(0,2fr)_repeat(3,minmax(0,1fr))]"}`}>
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
            <input
              value={q}
              onChange={(e) => (setQ(e.target.value), setPage(1))}
              placeholder="Search name, email, phone, city…"
              aria-label="Search leads"
              className="h-8 w-full rounded-lg border border-input bg-background pl-8 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
            />
          </div>
          {isSuperAdmin && (
            <SimpleSelect
              aria-label="Company"
              value={company}
              onChange={(v) => (setCompany(v), setCategory(""), setCity(""), setRowSelection({}), setPage(1))}
              options={[{ value: "", label: "All companies" }, ...(companies.data ?? []).map((c) => ({ value: c._id, label: c.name }))]}
            />
          )}
          {isAdmin && (
            <SimpleSelect
              aria-label="Assigned employee"
              value={employee}
              onChange={(v) => (setEmployee(v), setRowSelection({}), setPage(1))}
              options={[
                { value: "", label: "All employees" },
                ...(employees.data ?? []).filter((u) => !company || u.company?._id === company).map((u) => ({ value: u._id, label: u.name })),
              ]}
            />
          )}
          <SimpleSelect aria-label="Category" value={category} onChange={(v) => (setCategory(v), setPage(1))} options={[{ value: "", label: "All categories" }, ...(facets.data?.categories ?? []).map((c) => ({ value: c.value, label: `${c.value} (${c.count})` }))]} />
          <SimpleSelect aria-label="City" value={city} onChange={(v) => (setCity(v), setPage(1))} options={[{ value: "", label: "All cities" }, ...(facets.data?.cities ?? []).map((c) => ({ value: c.value, label: `${c.value} (${c.count})` }))]} />
          <SimpleSelect
            aria-label="Contact details"
            value={contact}
            onChange={(v) => (setContact(v), setPage(1))}
            options={[
              { value: "", label: "Any contact details" },
              { value: "email", label: "Has email" },
              { value: "phone", label: "Has phone" },
            ]}
          />
        </div>

        {selectedIds.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 border-b bg-teal-50/60 px-3 py-2 text-sm">
            <span className="font-medium text-slate-800">{selectedIds.length} selected</span>
            <Button size="sm" variant="ghost" onClick={() => setRowSelection({})}>
              Clear
            </Button>
            <div className="ml-auto flex flex-wrap gap-2">
              {has("leads") && (
                <SimpleSelect
                  className="h-7 w-44"
                  value=""
                  placeholder="Change status…"
                  onChange={(v) => v && bulk.mutate({ action: "status", status: v as LeadStatus })}
                  options={LEAD_STATUSES.map((s) => ({ value: s, label: LEAD_STATUS_META[s].label }))}
                />
              )}
              {isAdmin && (
                <Button size="sm" variant="outline" onClick={() => setAssignOpen(true)}>
                  <UserPlus /> Assign
                </Button>
              )}
              {has("leads") && <BulkTagButton leadIds={selectedIds} onDone={() => setRowSelection({})} />}
              {has("campaigns") && (
                <Button size="sm" onClick={startCampaign}>
                  <Megaphone /> Start campaign
                </Button>
              )}
              {has("leads") && (
                <>
                  <Button
                    size="sm"
                    variant="destructive"
                    onClick={() => confirm(`Delete ${selectedIds.length} lead(s)? Their activity history is removed too.`) && bulk.mutate({ action: "delete" })}
                    disabled={bulk.isPending}
                  >
                    {bulk.isPending ? <Loader2 className="animate-spin" /> : <Trash2 />} Delete
                  </Button>
                </>
              )}
            </div>
          </div>
        )}

        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              {table.getHeaderGroups().map((g) => (
                <TableRow key={g.id} className="bg-muted/40 hover:bg-muted/40">
                  {g.headers.map((h) => {
                    const key = sortable[h.column.id];
                    return (
                      <TableHead key={h.id} className={h.column.id === "select" ? "w-10 pl-4" : ""}>
                        {key ? (
                          <button
                            type="button"
                            className="inline-flex items-center gap-1 font-medium hover:text-foreground"
                            onClick={() => setSort((s) => ({ key, dir: s.key === key && s.dir === "desc" ? "asc" : "desc" }))}
                          >
                            <table.FlexRender header={h} />
                            {sort.key === key && (sort.dir === "desc" ? <ArrowDown className="size-3.5" /> : <ArrowUp className="size-3.5" />)}
                          </button>
                        ) : (
                          <table.FlexRender header={h} />
                        )}
                      </TableHead>
                    );
                  })}
                </TableRow>
              ))}
            </TableHeader>
            <TableBody>
              {leads.isLoading
                ? Array.from({ length: 8 }).map((_, i) => (
                    <TableRow key={i}>
                      <TableCell colSpan={columns.length}>
                        <Skeleton className="h-8" />
                      </TableCell>
                    </TableRow>
                  ))
                : table.getRowModel().rows.map((row) => (
                    <TableRow key={row.id} data-state={row.getIsSelected() ? "selected" : undefined} className="cursor-pointer" onClick={() => router.push(`/leads/${row.original._id}`)}>
                      {row.getAllCells().map((cell) => (
                        <TableCell key={cell.id} className={cell.column.id === "select" ? "pl-4" : ""} onClick={cell.column.id === "select" ? (e) => e.stopPropagation() : undefined}>
                          <table.FlexRender cell={cell} />
                        </TableCell>
                      ))}
                    </TableRow>
                  ))}
            </TableBody>
          </Table>
          {leads.isSuccess && leads.data.items.length === 0 && (
            <EmptyState
              icon={Users}
              title={filtersActive ? "No leads match these filters" : "No leads yet"}
              description={filtersActive ? "Clear a filter to see more." : canAdd ? "Find businesses with Lead Search, import a spreadsheet, or add one manually." : "Leads added by companies' teams appear here."}
              action={!filtersActive && has("lead_search") && <Link href="/lead-search" className="text-sm font-medium text-primary hover:underline">Open Lead Search →</Link>}
            />
          )}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 border-t px-3">
          <label className="flex items-center gap-2 text-sm text-muted-foreground">
            Rows
            <SimpleSelect className="h-7 w-20" value={String(pageSize)} onChange={(v) => (setPageSize(Number(v)), setPage(1))} options={[10, 20, 50, 100].map((n) => ({ value: String(n), label: String(n) }))} />
          </label>
          <Pagination page={page} pageSize={pageSize} total={leads.data?.total ?? 0} onPage={setPage} />
        </div>
      </div>

      {isAdmin && <AssignLeadsDialog open={assignOpen} onOpenChange={setAssignOpen} leadIds={selectedIds} onDone={() => setRowSelection({})} />}
      {canAdd && (
        <>
          <AddLeadDialog open={addOpen} onOpenChange={setAddOpen} />
          <ImportLeadsDialog open={importOpen} onOpenChange={setImportOpen} />
        </>
      )}
    </div>
  );
}

function StatusChip({ label, count, active, onClick }: { label: string; count: number; active: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-sm transition-colors ${active ? "border-primary bg-primary text-white" : "bg-card text-slate-700 hover:bg-muted"}`}
    >
      {label}
      <span className={`rounded-full px-1.5 text-xs tabular-nums ${active ? "bg-white/20" : "bg-muted text-muted-foreground"}`}>{count.toLocaleString()}</span>
    </button>
  );
}
