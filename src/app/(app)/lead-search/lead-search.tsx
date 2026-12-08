"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Bookmark,
  BookmarkCheck,
  Building2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Database,
  FileSpreadsheet,
  History,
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
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { EmptyState } from "@/components/common/empty-state";
import { KpiCard } from "@/components/common/kpi-card";
import { PageHeader } from "@/components/common/page-header";
import { SimpleSelect } from "@/components/common/simple-select";
import { ComposeEmailDialog } from "@/components/leads/compose-email-dialog";
import { ComposeWhatsappDialog } from "@/components/leads/compose-whatsapp-dialog";
import { LocationAutocomplete, type PickedLocation } from "@/components/search/location-autocomplete";
import { PlaceDetailsDialog } from "@/components/search/place-details-dialog";
import { ResultCard } from "@/components/search/result-card";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Skeleton } from "@/components/ui/skeleton";
import { useMe } from "@/hooks/use-me";
import { api, downloadPost } from "@/lib/api-client";
import { PLACE_CATEGORIES, RADIUS_OPTIONS_KM } from "@/lib/constants";
import { readLastLocation, saveLastLocation } from "@/lib/location-pref";
import type { PlaceResult, SearchResponse } from "@/lib/types";
import { cn } from "@/lib/utils";

const SearchMap = dynamic(() => import("@/components/search/search-map"), {
  ssr: false,
  loading: () => <Skeleton className="size-full rounded-none" />,
});

const PAGE_SIZE = 12;
type ContactFilter = "all" | "phone" | "email" | "both";
const CONTACT_FILTERS: { value: ContactFilter; label: string; icon?: typeof Phone }[] = [
  { value: "all", label: "All" },
  { value: "phone", label: "Mobile number", icon: Phone },
  { value: "email", label: "Email", icon: Mail },
  { value: "both", label: "Both" },
];
const matchesContact = (r: PlaceResult, f: ContactFilter) =>
  f === "all" ? true : f === "phone" ? !!r.phone : f === "email" ? !!r.email : !!r.phone && !!r.email;

type ImportResult = { created: number; merged: number; alreadyInCrm: number; duplicatesInBatch: number; leadIds: string[]; byPlaceId: Record<string, string> };
type HistoryItem = { _id: string; query?: string; category?: string; location: PickedLocation; radiusKm: number; resultCount: number; saved: boolean; name?: string; createdAt: string };

const DEFAULT_LOCATION: PickedLocation = { label: "New York, USA", lat: 40.7128, lng: -74.006 };

export function LeadSearch() {
  const qc = useQueryClient();
  const { has } = useMe();
  /** Free-text keyword, used only when no category is picked ("Other"). */
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("restaurant");
  const categoryLabel = PLACE_CATEGORIES.find((c) => c.type === category)?.label;
  /** A picked category searches "<category> near me" and the keyword can't be edited; "Other" lets the user type. */
  const effectiveQuery = categoryLabel ? `${categoryLabel.toLowerCase()} near me` : query;
  const [location, setLocationState] = useState<PickedLocation>(DEFAULT_LOCATION);
  // Set once the user chooses a place themselves, so a slow geolocation answer doesn't move the map away from it.
  const userPicked = useRef(false);
  // Bumped on every location change, so a slow place-name lookup can't overwrite a newer location.
  const nameSeq = useRef(0);
  const setLocation = (l: PickedLocation) => {
    nameSeq.current++;
    userPicked.current = true;
    setLocationState(l);
    saveLastLocation(l);
  };

  // Shows the coordinates straight away, then swaps in a readable place name ("Dwarka, New Delhi, India")
  // once the server has looked it up, unless the location changed again in the meantime.
  function nameLocation(lat: number, lng: number, fallback: string, byUser: boolean) {
    const initial = { label: `${fallback} (${lat.toFixed(4)}, ${lng.toFixed(4)})`, lat, lng };
    if (byUser) setLocation(initial);
    else {
      nameSeq.current++;
      setLocationState(initial);
      saveLastLocation(initial);
    }
    const seq = nameSeq.current;
    api
      .get<{ label: string | null }>(`/api/places/reverse?lat=${lat}&lng=${lng}`)
      .then(({ label }) => {
        if (!label || seq !== nameSeq.current) return;
        const named = { label, lat, lng };
        setLocationState(named);
        saveLastLocation(named);
      })
      .catch(() => {}); // keep the coordinates label
  }

  // Open at the last location (cookie) straight away, then move to where the user is now.
  useEffect(() => {
    const saved = readLastLocation();
    // Browser-only data (cookie, geolocation), so it can only be applied after mount.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (saved) setLocationState(saved);
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      (p) => {
        if (userPicked.current) return;
        nameLocation(p.coords.latitude, p.coords.longitude, "Current location", false);
      },
      () => {
        if (saved || sessionStorage.getItem("lx:geo-hint")) return;
        sessionStorage.setItem("lx:geo-hint", "1");
        toast.info("Allow location access in your browser to start from where you are. Showing New York for now.");
      },
      { timeout: 10_000, maximumAge: 5 * 60_000 },
    );
    // Runs once on open; nameLocation only uses refs and state setters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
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
  const [contactFilter, setContactFilter] = useState<ContactFilter>("all");
  const [page, setPage] = useState(0);
  const router = useRouter();
  /** The result whose full details are open (double-click a card). */
  const [detailsId, setDetailsId] = useState<string | null>(null);
  const [compose, setCompose] = useState<{ kind: "email" | "whatsapp"; lead: { _id: string; name: string; email?: string; phone?: string } } | null>(null);
  const listRef = useRef<HTMLDivElement>(null);

  // ─── Search ─────────────────────────────────────────────────────────────
  // Bumped on every new search so a late reply from an earlier search (or its "Load more") is ignored.
  const searchSeq = useRef(0);
  const advanceAfterMore = useRef(false);
  const prices = useQuery({ queryKey: ["billing-prices"], queryFn: () => api.get<{ prices: { lead_search: number; lead_added: number } }>("/api/billing/prices"), staleTime: 10 * 60_000 });
  const searchPrice = prices.data?.prices.lead_search ?? 0;
  const leadPrice = prices.data?.prices.lead_added ?? 0;
  const search = useMutation({
    mutationFn: async (opts: { more?: boolean }) => {
      const seq = opts.more ? searchSeq.current : ++searchSeq.current;
      const r = await api.post<SearchResponse>("/api/places/search", {
        query: effectiveQuery.trim() || undefined,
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
      setPage(0);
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
        // "Next" on the last page fetched more from Google. A full page moves on; a part-full one stays, as the new results fill it first.
        if (advanceAfterMore.current) setPage((p) => p + 1);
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

  const filtered = useMemo(() => sorted.filter((r) => matchesContact(r, contactFilter)), [sorted, contactFilter]);
  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount - 1);
  const pageItems = filtered.slice(currentPage * PAGE_SIZE, (currentPage + 1) * PAGE_SIZE);
  const hasNext = currentPage < pageCount - 1 || !!nextPageToken;
  const filterCounts = useMemo(
    () => Object.fromEntries(CONTACT_FILTERS.map((f) => [f.value, results.filter((r) => matchesContact(r, f.value)).length])) as Record<ContactFilter, number>,
    [results],
  );

  function goNext() {
    if (currentPage < pageCount - 1) setPage(currentPage + 1);
    else if (nextPageToken) {
      advanceAfterMore.current = pageItems.length === PAGE_SIZE;
      search.mutate({ more: true });
    }
    listRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }
  function goPrev() {
    setPage(Math.max(0, currentPage - 1));
    listRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }

  // Adds the selected businesses to the CRM, then opens Campaigns → New with them as recipients.
  const startCampaign = useMutation({
    mutationFn: async () => (await importIds([...selected])).leadIds,
    onSuccess: (leadIds) => {
      sessionStorage.setItem("lx:campaign-leads", JSON.stringify(leadIds));
      const name = searched ? `${searched.label.split(",")[0]} ${searched.category ?? "Business"} Outreach` : "";
      router.push(`/campaigns/new?from=selection${name ? `&name=${encodeURIComponent(name)}` : ""}`);
    },
    onError: (e) => toast.error(e.message),
  });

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

  const allSelected = filtered.length > 0 && filtered.every((r) => selected.has(r.placeId));
  const someSelected = filtered.some((r) => selected.has(r.placeId));
  const toggle = (id: string) =>
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  function focusResult(placeId: string) {
    setActiveId(placeId);
    // The pin's card may be on another page of the grid.
    const idx = filtered.findIndex((r) => r.placeId === placeId);
    if (idx >= 0) setPage(Math.floor(idx / PAGE_SIZE));
    setTimeout(() => document.getElementById(`result-${placeId}`)?.scrollIntoView({ behavior: "smooth", block: "nearest" }), 50);
  }

  function locateMe() {
    if (!navigator.geolocation) return toast.error("Geolocation isn't available in this browser");
    navigator.geolocation.getCurrentPosition(
      (p) => nameLocation(p.coords.latitude, p.coords.longitude, "Current location", true),
      () => toast.error("Couldn't get your location. Check that location access is allowed for this site."),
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


      {/* Search bar */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!effectiveQuery.trim()) {
            toast.error("Type what to search for, or pick a category");
            return;
          }
          search.mutate({});
        }}
        className="grid gap-3 rounded-xl border bg-card p-3 shadow-xs md:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_minmax(0,1.3fr)_minmax(0,0.8fr)_auto] md:items-end"
      >
        <div className="relative">
          <span className="mb-1 block text-xs font-medium text-slate-600 md:invisible">Search</span>
          <Search className="pointer-events-none absolute bottom-2.5 left-2.5 size-4 text-muted-foreground" />
          <input
            value={effectiveQuery}
            onChange={(e) => setQuery(e.target.value)}
            readOnly={Boolean(categoryLabel)}
            aria-label="Business or keyword"
            title={categoryLabel ? "Set by the category. Choose “Other” to type your own." : undefined}
            placeholder="Type what to search, e.g. coworking space, event planner"
            className={cn(
              "h-9 w-full rounded-lg border border-input pr-8 pl-8 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50",
              categoryLabel ? "cursor-not-allowed bg-muted/60 text-slate-600" : "bg-background",
            )}
          />
          {!categoryLabel && query && (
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
            options={[...PLACE_CATEGORIES.map((c) => ({ value: c.type, label: c.label })), { value: "", label: "Other (type your own)" }]}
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
      {searchPrice ? (
        <p className="-mt-3 text-xs text-muted-foreground">
          Each new search costs {`₹${(searchPrice / 100).toFixed(2)}`}{leadPrice ? ` and each lead you add ₹${(leadPrice / 100).toFixed(2)}` : ""} (+ GST), billed to your company monthly. Loading more results is free.
        </p>
      ) : null}

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(280px,360px)_minmax(0,1fr)] 2xl:grid-cols-[minmax(320px,420px)_minmax(0,1fr)]">
        {/* Map */}
        {/* `isolate` keeps Leaflet's layers and the z-[1000] overlay buttons inside the map, so they never draw over
            the top bar or other content. The map stays in its place in the layout while the page scrolls. */}
        <div className={cn("isolate overflow-hidden rounded-xl border bg-card shadow-xs", fullscreen ? "fixed inset-3 z-50" : "relative h-[420px] lg:sticky lg:top-20 lg:h-[calc(100vh-6rem)] lg:max-h-[760px]")}>
          <SearchMap
            center={location}
            radiusKm={radiusKm}
            label={location.label}
            results={filtered}
            selected={selected}
            activeId={activeId}
            satellite={satellite}
            fullscreen={fullscreen}
            onPick={(lat, lng) => nameLocation(lat, lng, "Pinned location", true)}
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
                onChange={(v) => {
                  setSort(v);
                  setPage(0);
                }}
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
              <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Filter by contact details">
                <span className="text-sm text-slate-600">Show businesses with:</span>
                {CONTACT_FILTERS.map((f) => (
                  <button
                    key={f.value}
                    type="button"
                    aria-pressed={contactFilter === f.value}
                    onClick={() => {
                      setContactFilter(f.value);
                      setPage(0);
                    }}
                    className={cn(
                      "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-sm font-medium transition-colors",
                      contactFilter === f.value ? "border-primary bg-primary text-white" : "bg-white text-slate-700 hover:bg-muted",
                    )}
                  >
                    {f.icon && <f.icon className="size-3.5" />}
                    {f.label}
                    <span className={cn("rounded-full px-1.5 text-xs tabular-nums", contactFilter === f.value ? "bg-white/20" : "bg-slate-100")}>{filterCounts[f.value]}</span>
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="flex items-center gap-2.5 text-sm font-medium text-slate-800">
                  <Checkbox
                    checked={allSelected}
                    indeterminate={someSelected && !allSelected}
                    onCheckedChange={(c) =>
                      setSelected((s) => {
                        const n = new Set(s);
                        for (const r of filtered) if (c) n.add(r.placeId);
                        else n.delete(r.placeId);
                        return n;
                      })
                    }
                    aria-label="Select all shown results"
                  />
                  Select All ({filtered.length})
                </label>
                <div className="flex flex-wrap gap-2">
                  {has("campaigns") && (
                    <Button onClick={() => startCampaign.mutate()} disabled={!selected.size || startCampaign.isPending || !canWrite} className="bg-green-600 hover:bg-green-600/90">
                      {startCampaign.isPending ? <Loader2 className="animate-spin" /> : <Send />} Create Campaign{selected.size ? ` (${selected.size})` : ""}
                    </Button>
                  )}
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

          <div ref={listRef} className="scroll-mt-20 p-3 sm:p-4">
            {search.isPending && !search.variables?.more ? (
              <div className="grid gap-3 sm:grid-cols-2 2xl:grid-cols-3">
                {Array.from({ length: 6 }).map((_, i) => (
                  <Skeleton key={i} className="h-80 w-full rounded-xl" />
                ))}
              </div>
            ) : results.length === 0 ? (
              <EmptyState
                icon={searched ? SearchX : Building2}
                title={searched ? "No businesses in this area" : "Find businesses to contact"}
                description={searched ? "Widen the radius, move the pin, or try a broader keyword." : "Choose a category and location, set the radius and press Search. Results come from Google Places."}
              />
            ) : filtered.length === 0 ? (
              <EmptyState
                icon={SearchX}
                title="No businesses match this filter"
                description="None of these results have the contact details you picked. Choose another filter or run a new search."
              />
            ) : (
              <>
                <div className="grid gap-3 sm:grid-cols-2 2xl:grid-cols-3">
                {pageItems.map((r) => (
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
                    onOpen={() => setDetailsId(r.placeId)}
                  />
                ))}
                </div>
                <nav className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t pt-4" aria-label="Results pages">
                  <p className="text-sm text-slate-600">
                    Showing <span className="font-medium text-slate-900">{currentPage * PAGE_SIZE + 1}–{currentPage * PAGE_SIZE + pageItems.length}</span> of{" "}
                    <span className="font-medium text-slate-900">{filtered.length}</span>
                    {nextPageToken && <span className="text-slate-500"> · more available from Google</span>}
                  </p>
                  <div className="flex items-center gap-2">
                    <Button variant="outline" onClick={goPrev} disabled={currentPage === 0 || search.isPending}>
                      <ChevronLeft /> Previous
                    </Button>
                    <span className="min-w-20 text-center text-sm text-slate-600 tabular-nums">
                      Page {currentPage + 1} of {pageCount}
                      {nextPageToken ? "+" : ""}
                    </span>
                    <Button variant="outline" onClick={goNext} disabled={!hasNext || search.isPending}>
                      {search.isPending && search.variables?.more ? <Loader2 className="animate-spin" /> : null} Next <ChevronRight />
                    </Button>
                  </div>
                </nav>
              </>
            )}
          </div>
        </section>

      </div>

      <PlaceDetailsDialog
        place={results.find((r) => r.placeId === detailsId) ?? null}
        onClose={() => setDetailsId(null)}
        footer={(() => {
          const r = results.find((x) => x.placeId === detailsId);
          if (!r) return null;
          return r.existingLeadId ? (
            <Link href={`/leads/${r.existingLeadId}`} className="inline-flex h-9 items-center rounded-lg bg-violet-600 px-4 text-sm font-medium text-white hover:bg-violet-700">
              Open lead
            </Link>
          ) : (
            <Button onClick={() => addOne(r.placeId)} disabled={adding.has(r.placeId) || !canWrite} className="bg-[#0f4c5c] hover:bg-[#0f4c5c]/90">
              {adding.has(r.placeId) ? <Loader2 className="animate-spin" /> : <UserPlus />} Add Lead
            </Button>
          );
        })()}
      />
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

/** Lead Search can't run without a Google Places key — point the user at Keys & Credentials. */
