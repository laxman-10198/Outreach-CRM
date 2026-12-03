"use client";

import { useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Bookmark,
  BookmarkCheck,
  Building2,
  ChevronDown,
  Database,
  FileSpreadsheet,
  History,
  KeyRound,
  LocateFixed,
  Loader2,
  Mail,
  Maximize2,
  Minimize2,
  Phone,
  Search,
  Send,
  SearchX,
  Tag,
  Target,
  Users,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { CampaignStatusBadge } from "@/components/common/badges";
import { Panel } from "@/components/common/card-section";
import { EmptyState } from "@/components/common/empty-state";
import { KpiCard } from "@/components/common/kpi-card";
import { PageHeader } from "@/components/common/page-header";
import { SimpleSelect } from "@/components/common/simple-select";
import { CampaignForm } from "@/components/campaigns/campaign-form";
import { ComposeEmailDialog } from "@/components/leads/compose-email-dialog";
import { ComposeWhatsappDialog } from "@/components/leads/compose-whatsapp-dialog";
import { LocationAutocomplete, type PickedLocation } from "@/components/search/location-autocomplete";
import { ResultCard } from "@/components/search/result-card";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Skeleton } from "@/components/ui/skeleton";
import { useMe } from "@/hooks/use-me";
import { api, downloadPost } from "@/lib/api-client";
import { PLACE_CATEGORIES, RADIUS_OPTIONS_KM } from "@/lib/constants";
import type { CampaignRow, CredentialStatusRow, PlaceResult, SearchResponse } from "@/lib/types";
import { cn } from "@/lib/utils";

const SearchMap = dynamic(() => import("@/components/search/search-map"), {
  ssr: false,
  loading: () => <Skeleton className="size-full rounded-none" />,
});

type ImportResult = { created: number; merged: number; alreadyInCrm: number; duplicatesInBatch: number; leadIds: string[]; byPlaceId: Record<string, string> };
type HistoryItem = { _id: string; query?: string; category?: string; location: PickedLocation; radiusKm: number; resultCount: number; saved: boolean; name?: string; createdAt: string };

const DEFAULT_LOCATION: PickedLocation = { label: "New York, USA", lat: 40.7128, lng: -74.006 };

export function LeadSearch() {
  const qc = useQueryClient();
  const { has } = useMe();
  const [query, setQuery] = useState("restaurants near me");
  const [category, setCategory] = useState("restaurant");
  const [location, setLocation] = useState<PickedLocation>(DEFAULT_LOCATION);
  const [radiusKm, setRadiusKm] = useState(10);
  const [satellite, setSatellite] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);

  const [searchId, setSearchId] = useState<string | null>(null);
  const [results, setResults] = useState<PlaceResult[]>([]);
  const [nextPageToken, setNextPageToken] = useState<string | undefined>();
  const [searched, setSearched] = useState<{ category?: string; label: string } | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [activeId, setActiveId] = useState<string | null>(null);
  const [adding, setAdding] = useState<Set<string>>(new Set());
  const [sort, setSort] = useState("relevance");
  const [compose, setCompose] = useState<{ kind: "email" | "whatsapp"; lead: { _id: string; name: string; email?: string; phone?: string } } | null>(null);
  const listRef = useRef<HTMLDivElement>(null);

  // ─── Search ─────────────────────────────────────────────────────────────
  // Bumped on every new search so a late reply from an earlier search (or its "Load more") is ignored.
  const searchSeq = useRef(0);
  const search = useMutation({
    mutationFn: async (opts: { more?: boolean }) => {
      const seq = opts.more ? searchSeq.current : ++searchSeq.current;
      const r = await api.post<SearchResponse>("/api/places/search", {
        query: query.trim() || undefined,
        category: category || undefined,
        location,
        radiusKm,
        pageToken: opts.more ? nextPageToken : undefined,
        searchId: opts.more ? (searchId ?? undefined) : undefined,
      });
      return { ...r, stale: seq !== searchSeq.current };
    },
    onMutate: ({ more }) => {
      if (more) return;
      // A new search starts from a clean slate: previous results, pins, selection and paging are cleared right away.
      setResults([]);
      setSelected(new Set());
      setSearchId(null);
      setNextPageToken(undefined);
      setActiveId(null);
      setSearched(null);
      listRef.current?.scrollTo({ top: 0 });
    },
    onSuccess: (r, { more }) => {
      if (r.stale) return;
      setSearchId(r.searchId);
      setNextPageToken(r.nextPageToken);
      if (more) {
        setResults((prev) => {
          const seen = new Set(prev.map((p) => p.placeId));
          return [...prev, ...r.results.filter((p) => !seen.has(p.placeId))];
        });
      } else {
        setResults(r.results);
        setSelected(new Set(r.results.map((p) => p.placeId)));
        setSearched({ category: PLACE_CATEGORIES.find((c) => c.type === category)?.label, label: location.label });
        qc.invalidateQueries({ queryKey: ["search-history"] });
      }
      if (!r.results.length && !more) toast.info("No businesses found inside this radius. Try a larger radius or a different term.");
    },
    onError: (e) => toast.error(e.message),
  });

  // ─── Add to CRM ─────────────────────────────────────────────────────────
  async function importIds(placeIds: string[]): Promise<ImportResult> {
    if (!searchId) throw new Error("Run a search first");
    const r = await api.post<ImportResult>("/api/places/import", { searchId, placeIds });
    setResults((prev) => prev.map((p) => (r.byPlaceId[p.placeId] ? { ...p, existingLeadId: r.byPlaceId[p.placeId] } : p)));
    qc.invalidateQueries({ queryKey: ["leads"] });
    qc.invalidateQueries({ queryKey: ["nav-counts"] });
    return r;
  }

  const addSelected = useMutation({
    mutationFn: () => importIds([...selected]),
    onSuccess: (r) => {
      const parts = [`${r.created} new lead${r.created === 1 ? "" : "s"} added`];
      if (r.merged) parts.push(`${r.merged} merged with existing businesses`);
      if (r.alreadyInCrm) parts.push(`${r.alreadyInCrm} already in CRM`);
      if (r.duplicatesInBatch) parts.push(`${r.duplicatesInBatch} duplicate${r.duplicatesInBatch === 1 ? "" : "s"} removed`);
      toast.success(parts.join(" · "));
    },
    onError: (e) => toast.error(e.message),
  });

  async function addOne(placeId: string) {
    setAdding((s) => new Set(s).add(placeId));
    try {
      const r = await importIds([placeId]);
      toast.success(r.created ? "Lead added to CRM" : "Matched an existing business — no duplicate created");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setAdding((s) => {
        const n = new Set(s);
        n.delete(placeId);
        return n;
      });
    }
  }

  async function exportResults(format: "xlsx" | "csv") {
    if (!searchId || !results.length) return;
    const ids = selected.size ? [...selected] : results.map((r) => r.placeId);
    try {
      await downloadPost("/api/places/export", { searchId, placeIds: ids, format });
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  // ─── Derived ────────────────────────────────────────────────────────────
  const sorted = useMemo(() => {
    const list = [...results];
    if (sort === "rating") list.sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0));
    if (sort === "reviews") list.sort((a, b) => (b.reviewCount ?? 0) - (a.reviewCount ?? 0));
    if (sort === "distance") list.sort((a, b) => (a.distanceKm ?? 99) - (b.distanceKm ?? 99));
    if (sort === "score") list.sort((a, b) => b.score - a.score);
    return list;
  }, [results, sort]);

  const counts = useMemo(() => {
    const inCrm = results.filter((r) => r.existingLeadId).length;
    return {
      total: results.length,
      phones: results.filter((r) => r.phone).length,
      emails: results.filter((r) => r.email).length,
      newCount: results.length - inCrm,
      inCrm,
    };
  }, [results]);

  const allSelected = results.length > 0 && selected.size === results.length;
  const toggle = (id: string) =>
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  function focusResult(placeId: string) {
    setActiveId(placeId);
    document.getElementById(`result-${placeId}`)?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }

  function locateMe() {
    if (!navigator.geolocation) return toast.error("Geolocation isn't available in this browser");
    navigator.geolocation.getCurrentPosition(
      (p) => setLocation({ label: "My location", lat: p.coords.latitude, lng: p.coords.longitude }),
      () => toast.error("Couldn't get your location"),
      { timeout: 10_000 },
    );
  }

  const canWrite = has("lead_search");

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <KpiCard icon={Search} value={counts.total} label="Businesses Found" tone="blue" />
        <KpiCard icon={Phone} value={counts.phones} label="Phone Numbers" tone="green" />
        <KpiCard icon={Mail} value={counts.emails} label="Business Emails" tone="purple" hint={counts.total ? "More appear as websites are scanned" : undefined} />
        <KpiCard icon={Users} value={counts.newCount} label="New Leads" tone="orange" />
      </div>

      <PageHeader
        title="Lead Search"
        description="Search businesses on the map, collect contact details and add them to your CRM."
        actions={
          <>
            <SavedSearchesButton saved onPick={applyHistory} />
            <SavedSearchesButton onPick={applyHistory} />
          </>
        }
      />

      <KeySetupNotice />

      {/* Search bar */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          search.mutate({});
        }}
        className="grid gap-3 rounded-xl border bg-card p-3 shadow-xs md:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_minmax(0,1.3fr)_minmax(0,0.8fr)_auto] md:items-end"
      >
        <div className="relative">
          <span className="mb-1 block text-xs font-medium text-slate-600 md:invisible">Search</span>
          <Search className="pointer-events-none absolute bottom-2.5 left-2.5 size-4 text-muted-foreground" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Business or keyword"
            placeholder="e.g. restaurants, dentist, gym"
            className="h-9 w-full rounded-lg border border-input bg-background pr-8 pl-8 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
          />
          {query && (
            <button type="button" onClick={() => setQuery("")} className="absolute right-2 bottom-2.5 text-muted-foreground hover:text-foreground" aria-label="Clear">
              <X className="size-4" />
            </button>
          )}
        </div>
        <label className="grid gap-1">
          <span className="text-xs font-medium text-slate-600">Category</span>
          <SimpleSelect
            aria-label="Category"
            value={category}
            onChange={setCategory}
            icon={<Tag className="size-4 text-muted-foreground" />}
            options={[{ value: "", label: "Any category" }, ...PLACE_CATEGORIES.map((c) => ({ value: c.type, label: c.label }))]}
          />
        </label>
        <div className="grid gap-1">
          <span className="text-xs font-medium text-slate-600">Location</span>
          <LocationAutocomplete value={location} onChange={setLocation} />
        </div>
        <label className="grid gap-1">
          <span className="text-xs font-medium text-slate-600">Radius</span>
          <SimpleSelect
            aria-label="Radius"
            value={String(radiusKm)}
            onChange={(v) => setRadiusKm(Number(v))}
            icon={<Target className="size-4 text-muted-foreground" />}
            options={RADIUS_OPTIONS_KM.map((r) => ({ value: String(r), label: `${r} KM` }))}
          />
        </label>
        <Button type="submit" size="lg" className="h-9 px-5" disabled={search.isPending || !canWrite}>
          {search.isPending && !search.variables?.more ? <Loader2 className="animate-spin" /> : <Search />} Search
        </Button>
      </form>

      <div className="grid gap-5 lg:grid-cols-[minmax(280px,360px)_minmax(0,1fr)] 2xl:grid-cols-[minmax(300px,380px)_minmax(0,1fr)_380px]">
        {/* Map */}
        {/* `isolate` keeps Leaflet's layers and the z-[1000] overlay buttons inside the map, so they never draw over
            the top bar or other content. The map stays in its place in the layout while the page scrolls. */}
        <div className={cn("isolate overflow-hidden rounded-xl border bg-card shadow-xs", fullscreen ? "fixed inset-3 z-50" : "relative h-[420px] lg:h-[600px]")}>
          <SearchMap
            center={location}
            radiusKm={radiusKm}
            label={location.label}
            results={results}
            selected={selected}
            activeId={activeId}
            satellite={satellite}
            fullscreen={fullscreen}
            onPick={(lat, lng) => setLocation({ label: `Pinned location (${lat.toFixed(4)}, ${lng.toFixed(4)})`, lat, lng })}
            onMarkerClick={focusResult}
          />
          <div className="absolute top-3 left-3 z-[1000] flex overflow-hidden rounded-lg bg-white text-sm shadow-md">
            {(["Map", "Satellite"] as const).map((m) => (
              <button key={m} type="button" onClick={() => setSatellite(m === "Satellite")} className={cn("px-3 py-1.5", (m === "Satellite") === satellite ? "bg-primary text-white" : "text-slate-700 hover:bg-muted")}>
                {m}
              </button>
            ))}
          </div>
          <div className="absolute top-3 right-3 z-[1000] flex flex-col gap-2">
            <Button size="icon-sm" variant="outline" className="bg-white shadow-md" onClick={() => setFullscreen((f) => !f)} aria-label={fullscreen ? "Exit full screen" : "Full screen"}>
              {fullscreen ? <Minimize2 /> : <Maximize2 />}
            </Button>
            <Button size="icon-sm" variant="outline" className="bg-white shadow-md" onClick={locateMe} aria-label="Use my location">
              <LocateFixed />
            </Button>
          </div>
          <p className="absolute bottom-6 left-3 z-[1000] rounded-md bg-white/90 px-2 py-1 text-[11px] text-slate-600 shadow">Click the map or drag the blue pin to move the search centre</p>
        </div>

        {/* Results */}
        <section className="min-w-0 rounded-xl border bg-card shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3">
            <h2 className="text-[17px] font-semibold text-slate-900">
              {searched ? (
                <>
                  {counts.total.toLocaleString()} {searched.category ? `${searched.category}s` : "businesses"} <span className="font-normal text-slate-500">in {searched.label}</span>
                </>
              ) : (
                "Results"
              )}
            </h2>
            <label className="flex items-center gap-2 text-sm text-slate-600">
              Sort by:
              <SimpleSelect
                className="h-8 w-36"
                value={sort}
                onChange={setSort}
                options={[
                  { value: "relevance", label: "Relevance" },
                  { value: "score", label: "Lead score" },
                  { value: "rating", label: "Rating" },
                  { value: "reviews", label: "Reviews" },
                  { value: "distance", label: "Distance" },
                ]}
              />
            </label>
          </div>

          {results.length > 0 && (
            <div className="space-y-3 border-b px-4 py-3">
              <div className="flex flex-wrap gap-2 text-xs font-medium">
                <span className="rounded-md bg-slate-100 px-2.5 py-1 text-slate-700">Total: {counts.total}</span>
                <span className="rounded-md bg-emerald-50 px-2.5 py-1 text-emerald-700">Selected: {selected.size}</span>
                <span className="rounded-md bg-sky-50 px-2.5 py-1 text-sky-700">New: {counts.newCount}</span>
                <span className="rounded-md bg-rose-50 px-2.5 py-1 text-rose-700" title="Matched an existing CRM record by Place ID, phone or website">
                  Duplicate / in CRM: {counts.inCrm}
                </span>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="flex items-center gap-2.5 text-sm font-medium text-slate-800">
                  <Checkbox
                    checked={allSelected}
                    indeterminate={selected.size > 0 && !allSelected}
                    onCheckedChange={(c) => setSelected(c ? new Set(results.map((r) => r.placeId)) : new Set())}
                    aria-label="Select all results"
                  />
                  Select All ({results.length})
                </label>
                <div className="flex gap-2">
                  <Button onClick={() => addSelected.mutate()} disabled={!selected.size || addSelected.isPending || !canWrite} className="bg-[#0f4c5c] hover:bg-[#0f4c5c]/90">
                    {addSelected.isPending ? <Loader2 className="animate-spin" /> : <Database />} Add {selected.size ? selected.size : ""} to CRM
                  </Button>
                  <DropdownMenu>
                    <DropdownMenuTrigger render={<Button variant="outline" />}>
                      <FileSpreadsheet className="text-green-700" /> Export Excel <ChevronDown />
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem onClick={() => exportResults("xlsx")}>Excel (.xlsx) — {selected.size ? "selected" : "all"}</DropdownMenuItem>
                      <DropdownMenuItem onClick={() => exportResults("csv")}>CSV — {selected.size ? "selected" : "all"}</DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
              </div>
            </div>
          )}

          <div ref={listRef} className="space-y-3 p-3 sm:p-4">
            {search.isPending && !search.variables?.more ? (
              Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-36 w-full rounded-xl" />)
            ) : results.length === 0 ? (
              <EmptyState
                icon={searched ? SearchX : Building2}
                title={searched ? "No businesses in this area" : "Find businesses to contact"}
                description={searched ? "Widen the radius, move the pin, or try a broader keyword." : "Choose a category and location, set the radius and press Search. Results come from Google Places."}
              />
            ) : (
              <>
                {sorted.map((r) => (
                  <ResultCard
                    key={r.placeId}
                    r={r}
                    selected={selected.has(r.placeId)}
                    active={activeId === r.placeId}
                    adding={adding.has(r.placeId)}
                    onToggle={() => toggle(r.placeId)}
                    onHover={(on) => setActiveId(on ? r.placeId : null)}
                    onAdd={() => addOne(r.placeId)}
                    onEmail={() => setCompose({ kind: "email", lead: { _id: r.existingLeadId!, name: r.name, email: r.email } })}
                    onWhatsapp={() => setCompose({ kind: "whatsapp", lead: { _id: r.existingLeadId!, name: r.name, phone: r.internationalPhone ?? r.phone } })}
                  />
                ))}
                {nextPageToken && (
                  <Button variant="outline" className="w-full" onClick={() => search.mutate({ more: true })} disabled={search.isPending}>
                    {search.isPending ? <Loader2 className="animate-spin" /> : null} Load more results
                  </Button>
                )}
              </>
            )}
          </div>
        </section>

        {/* Campaign panel */}
        <div className="space-y-5 lg:col-span-2 2xl:col-span-1">
          <Panel title={<span className="text-lg text-[#1e3a8a]">Create Campaign</span>} icon={<Send className="size-5 text-[#1e3a8a]" />} className="border-violet-100 bg-gradient-to-b from-violet-50/60 to-white">
            {has("campaigns") ? (
              <CampaignForm
                compact
                defaultName={searched ? `${searched.label.split(",")[0]} ${searched.category ?? "Business"} Outreach` : ""}
                recipients={
                  selected.size
                    ? {
                        kind: "resolve",
                        count: selected.size,
                        resolve: async () => (await importIds([...selected])).leadIds,
                      }
                    : { kind: "none" }
                }
              />
            ) : (
              <p className="text-sm text-muted-foreground">Campaigns aren’t enabled for your account. Ask your Super Admin for access.</p>
            )}
          </Panel>
          <RecentCampaigns />
        </div>
      </div>

      <ComposeEmailDialog open={compose?.kind === "email"} onOpenChange={(o) => !o && setCompose(null)} lead={compose?.kind === "email" ? compose.lead : null} />
      <ComposeWhatsappDialog open={compose?.kind === "whatsapp"} onOpenChange={(o) => !o && setCompose(null)} lead={compose?.kind === "whatsapp" ? compose.lead : null} />
    </div>
  );

  function applyHistory(h: HistoryItem) {
    setQuery(h.query ?? "");
    setCategory(h.category ?? "");
    setLocation(h.location);
    setRadiusKm(h.radiusKm);
    toast.info("Search filled in — press Search to run it");
  }
}

function SavedSearchesButton({ saved, onPick }: { saved?: boolean; onPick: (h: HistoryItem) => void }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const { data, isLoading } = useQuery({
    queryKey: ["search-history", saved ? "saved" : "all"],
    queryFn: () => api.get<{ items: HistoryItem[] }>(`/api/search-history${saved ? "?saved=true" : ""}`).then((r) => r.items),
    enabled: open,
  });
  const toggleSave = useMutation({
    mutationFn: (h: HistoryItem) => api.patch(`/api/search-history/${h._id}`, { saved: !h.saved, name: h.name ?? [h.query, h.location.label].filter(Boolean).join(" · ") }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["search-history"] }),
  });
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger render={<Button variant="outline" size="lg" />}>
        {saved ? <Bookmark /> : <History />} {saved ? "Saved Searches" : "Search History"}
      </PopoverTrigger>
      <PopoverContent align="end" className="w-96 p-0">
        <div className="border-b px-3 py-2 text-sm font-semibold">{saved ? "Saved searches" : "Recent searches"}</div>
        <ul className="max-h-96 divide-y overflow-y-auto">
          {isLoading && <li className="p-3"><Skeleton className="h-10" /></li>}
          {data?.length === 0 && <li className="px-3 py-6 text-center text-sm text-muted-foreground">{saved ? "Bookmark a search from Search History to save it." : "No searches yet."}</li>}
          {data?.map((h) => (
            <li key={h._id} className="flex items-center gap-2 px-3 py-2 hover:bg-muted">
              <button
                type="button"
                className="min-w-0 flex-1 text-left"
                onClick={() => {
                  onPick(h);
                  setOpen(false);
                }}
              >
                <div className="truncate text-sm font-medium text-slate-800">{h.name ?? (h.query || PLACE_CATEGORIES.find((c) => c.type === h.category)?.label || "Search")}</div>
                <div className="truncate text-xs text-muted-foreground">
                  {h.location.label} · {h.radiusKm} km · {h.resultCount} results
                </div>
              </button>
              <Button variant="ghost" size="icon-sm" onClick={() => toggleSave.mutate(h)} aria-label={h.saved ? "Remove from saved" : "Save search"}>
                {h.saved ? <BookmarkCheck className="text-primary" /> : <Bookmark />}
              </Button>
            </li>
          ))}
        </ul>
      </PopoverContent>
    </Popover>
  );
}

function RecentCampaigns() {
  const { data } = useQuery({ queryKey: ["campaigns", "recent"], queryFn: () => api.get<{ items: CampaignRow[] }>("/api/campaigns?pageSize=4") });
  if (!data?.items.length) return null;
  return (
    <Panel title="Campaign Activity" actions={<Link href="/campaigns" className="text-sm font-medium text-primary hover:underline">View all</Link>} bodyClassName="p-0">
      <ul className="divide-y">
        {data.items.map((c) => {
          const done = c.stats.total ? Math.round(((c.stats.total - c.stats.pending) / c.stats.total) * 100) : 0;
          return (
            <li key={c._id}>
              <Link href={`/campaigns/${c._id}`} className="block px-4 py-3 hover:bg-muted/60">
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-sm font-medium text-slate-800">{c.name}</span>
                  <CampaignStatusBadge status={c.status} />
                </div>
                <div className="mt-1.5 flex items-center gap-2 text-xs text-muted-foreground">
                  <span>{c.channel === "EMAIL" ? "Email" : "WhatsApp"} · {c.totalRecipients} recipients</span>
                  <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100">
                    <div className="h-full rounded-full bg-primary" style={{ width: `${done}%` }} />
                  </div>
                  <span className="tabular-nums">{done}%</span>
                </div>
              </Link>
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}


/** Lead Search can't run without a Google Places key — point the user at Keys & Credentials. */
function KeySetupNotice() {
  const { me, isSuperAdmin } = useMe();
  const { data } = useQuery({
    queryKey: ["credentials"],
    queryFn: () => api.get<{ items: CredentialStatusRow[] }>("/api/credentials").then((r) => r.items),
    staleTime: 60_000,
  });
  const places = data?.find((c) => c.provider === "google_places");
  if (!places || places.active) return null;
  const own = me?.credentialMode === "OWN";
  return (
    <div className="flex flex-col gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 sm:flex-row sm:items-center">
      <KeyRound className="size-5 shrink-0" />
      <p className="flex-1">
        <span className="font-semibold">Add a Google Places API key to start searching.</span>{" "}
        {isSuperAdmin
          ? "Your key is shared with every user on your keys."
          : own
            ? "Your Super Admin has set you up to use your own keys."
            : "Your Super Admin hasn't added one yet — you can add your own meanwhile."}
      </p>
      <Link href="/credentials" className="inline-flex h-8 items-center rounded-lg bg-amber-600 px-3 font-medium text-white hover:bg-amber-700">
        Set up key
      </Link>
    </div>
  );
}
