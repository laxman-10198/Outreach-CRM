import { Activity, BarChart3, Bell, CalendarClock, Check, CircleHelp, Layers, LayoutDashboard, Mail, MapPin, Megaphone, MessageCircle, Phone, Search, Settings, Star, Store, Users, UtensilsCrossed, X } from "lucide-react";
import { LogoMark } from "@/components/layout/logo";

/** Laptop with a static, decorative preview of the CRM's Lead Search screen. */
export function CrmMockup() {
  return (
    <div className="relative mx-auto w-full max-w-[820px]" aria-hidden>
      {/* Screen + bezel */}
      <div className="rounded-[22px] bg-gradient-to-b from-slate-700 to-slate-900 p-2.5 shadow-[0_40px_80px_-20px_rgba(0,0,0,0.6)] ring-1 ring-white/10 sm:p-3">
        <div className="mx-auto mb-1.5 size-1.5 rounded-full bg-slate-500" />
        <div className="overflow-hidden rounded-xl bg-slate-50 text-[8px] text-slate-700 sm:text-[9px] lg:text-[10px]">
          <ScreenTopbar />
          <div className="flex">
            <ScreenSidebar />
            <ScreenBody />
          </div>
        </div>
      </div>
      {/* Base */}
      <div className="relative mx-[-6%] h-3 rounded-b-[18px] bg-gradient-to-b from-slate-300 to-slate-500 shadow-lg sm:h-4">
        <div className="absolute top-0 left-1/2 h-1.5 w-1/5 -translate-x-1/2 rounded-b-lg bg-slate-400" />
      </div>
    </div>
  );
}

function ScreenTopbar() {
  return (
    <div className="flex items-center justify-between border-b bg-white px-3 py-2">
      <div className="flex items-center gap-1.5">
        <LogoMark className="size-5" />
        <div className="leading-tight">
          <div className="text-[1.15em] font-bold text-[#0f2a4a]">Laximo Tech Solutions</div>
          <div className="text-[0.75em] text-slate-400">Lead Generation CRM</div>
        </div>
      </div>
      <div className="flex items-center gap-2.5 text-slate-500">
        <span className="relative">
          <Bell className="size-3.5" />
          <span className="absolute -top-0.5 -right-0.5 size-1.5 rounded-full bg-rose-500" />
        </span>
        <CircleHelp className="size-3.5" />
        <span className="flex size-5 items-center justify-center rounded-full bg-teal-600 text-[0.8em] font-semibold text-white">LP</span>
      </div>
    </div>
  );
}

const SIDE = [
  { icon: LayoutDashboard, label: "Dashboard" },
  { icon: Search, label: "Lead Search", active: true },
  { icon: Users, label: "Leads" },
  { icon: Megaphone, label: "Campaigns" },
  { icon: Mail, label: "Email" },
  { icon: MessageCircle, label: "WhatsApp" },
  { icon: Layers, label: "Templates" },
  { icon: CalendarClock, label: "Follow-ups" },
  { icon: Activity, label: "Activity" },
  { icon: BarChart3, label: "Analytics" },
  { icon: Settings, label: "Settings" },
];

function ScreenSidebar() {
  return (
    <ul className="hidden w-[19%] shrink-0 space-y-0.5 bg-[#0f2a4a] px-1.5 py-2.5 text-white/85 sm:block">
      {SIDE.map((s) => (
        <li key={s.label} className={`flex items-center gap-1.5 rounded-md px-1.5 py-1 ${s.active ? "bg-teal-600 text-white" : ""}`}>
          <s.icon className="size-3 shrink-0" />
          <span className="truncate">{s.label}</span>
        </li>
      ))}
    </ul>
  );
}

const KPIS = [
  { icon: Store, value: 247, label: "Businesses Found", tone: "bg-sky-50 text-sky-600" },
  { icon: Phone, value: 198, label: "Phone Numbers", tone: "bg-emerald-50 text-emerald-600" },
  { icon: Mail, value: 96, label: "Business Emails", tone: "bg-violet-50 text-violet-600" },
  { icon: Users, value: 84, label: "New Leads", tone: "bg-orange-50 text-orange-600" },
];

const RESULTS = [
  { name: "Indian Flavors", rating: "4.9 (31)", phone: "+1 (212) 555-0147", email: "info@indianflavors.com", score: 85, hue: "from-amber-300 to-orange-600" },
  { name: "Porche - Brewery & Kitchen", rating: "4.6 (785)", phone: "+1 (212) 555-0289", email: "contact@porchebar.com", score: 72, hue: "from-rose-300 to-red-700" },
  { name: "GOODGAON (Billu's Paratha)", rating: "4.4 (938)", phone: "+1 (212) 555-0375", email: "hello@goodgaon.com", score: 68, hue: "from-yellow-200 to-amber-700" },
];

function ScreenBody() {
  return (
    <div className="min-w-0 flex-1 space-y-2 p-2 sm:p-2.5">
      <div className="grid grid-cols-4 gap-1.5">
        {KPIS.map((k) => (
          <div key={k.label} className={`flex items-center gap-1.5 rounded-lg px-1.5 py-1.5 ${k.tone}`}>
            <k.icon className="size-4 shrink-0" />
            <div className="min-w-0 leading-tight">
              <div className="text-[1.4em] font-bold text-slate-900">{k.value}</div>
              <div className="truncate text-slate-600">{k.label}</div>
            </div>
          </div>
        ))}
      </div>

      <div className="text-[1.4em] font-semibold text-slate-900">Lead Search</div>
      <div className="flex gap-1">
        <div className="flex flex-[2] items-center gap-1 rounded-md border bg-white px-1.5 py-1">
          <Search className="size-2.5 text-slate-400" /> <span className="flex-1 truncate">restaurants near me</span> <X className="size-2.5 text-slate-400" />
        </div>
        <div className="hidden flex-1 items-center gap-1 rounded-md border bg-white px-1.5 py-1 md:flex">
          <UtensilsCrossed className="size-2.5" /> Restaurant
        </div>
        <div className="flex flex-1 items-center gap-1 truncate rounded-md border bg-white px-1.5 py-1">
          <MapPin className="size-2.5 text-sky-600" /> New York, USA
        </div>
        <div className="flex items-center gap-1 rounded-md bg-teal-700 px-2 py-1 font-medium text-white">
          <Search className="size-2.5" /> Search
        </div>
      </div>

      <div className="grid grid-cols-[1fr_1.7fr] gap-2 xl:grid-cols-[1.05fr_1.75fr_1.15fr]">
        {/* Map */}
        <div className="relative min-h-40 overflow-hidden rounded-lg bg-[linear-gradient(135deg,#dbeafe,#e0f2fe_40%,#d1fae5)] ring-1 ring-slate-200">
          <div className="absolute inset-0 bg-[repeating-linear-gradient(45deg,transparent_0_14px,rgba(148,163,184,0.25)_14px_15px),repeating-linear-gradient(-45deg,transparent_0_18px,rgba(148,163,184,0.2)_18px_19px)]" />
          <div className="absolute top-1/2 left-1/2 size-[70%] -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-sky-500/60 bg-sky-400/15" />
          {[
            [32, 28],
            [52, 22],
            [68, 30],
            [74, 70],
          ].map(([l, t]) => (
            <MapPin key={`${l}-${t}`} className="absolute size-3.5 fill-rose-500 text-white" style={{ left: `${l}%`, top: `${t}%` }} />
          ))}
          <div className="absolute top-[46%] left-[30%] rounded bg-white px-1 py-0.5 text-[0.8em] font-semibold whitespace-nowrap shadow">New York, USA</div>
          <div className="absolute bottom-2 left-2 text-[1.5em] font-bold whitespace-nowrap text-slate-800">New York</div>
        </div>

        {/* Results */}
        <div className="space-y-1.5 rounded-lg bg-white p-1.5 ring-1 ring-slate-200">
          <div className="font-semibold text-slate-900">247 Restaurants in New York, USA</div>
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1">
              <span className="flex size-2.5 items-center justify-center rounded-sm bg-emerald-600 text-white">
                <Check className="size-2" />
              </span>
              Select All
            </span>
            <span className="rounded bg-teal-700 px-1.5 py-0.5 font-medium text-white">Add to CRM</span>
          </div>
          {RESULTS.map((r) => (
            <div key={r.name} className="flex items-center gap-1.5 border-t pt-1.5">
              <span className="flex size-2.5 shrink-0 items-center justify-center rounded-sm bg-emerald-600 text-white">
                <Check className="size-2" />
              </span>
              <span className={`size-8 shrink-0 rounded-md bg-gradient-to-br ${r.hue}`} />
              <div className="min-w-0 flex-1 leading-tight">
                <div className="flex items-center justify-between gap-1">
                  <span className="truncate font-semibold text-slate-900">{r.name}</span>
                  <span className="shrink-0 rounded bg-lime-100 px-1 text-[0.8em] font-medium text-lime-800">Score: {r.score}</span>
                </div>
                <div className="flex items-center gap-0.5 text-amber-500">
                  {Array.from({ length: 5 }).map((_, i) => (
                    <Star key={i} className="size-2 fill-current" />
                  ))}
                  <span className="ml-0.5 text-slate-500">{r.rating}</span>
                </div>
                <div className="truncate text-slate-500">
                  {r.phone} · {r.email}
                </div>
              </div>
            </div>
          ))}
        </div>

        {/* Campaign activity */}
        <div className="hidden space-y-1.5 rounded-lg bg-white p-1.5 ring-1 ring-slate-200 xl:block">
          <div className="flex items-center gap-1 font-semibold text-slate-900">
            <Megaphone className="size-3" /> Campaign Activity
          </div>
          <div className="flex items-center justify-between">
            <span className="truncate font-medium">Restaurant Outreach</span>
            <span className="rounded bg-emerald-100 px-1 text-emerald-700">Running</span>
          </div>
          <div className="flex items-center gap-2">
            <div className="flex size-12 shrink-0 items-center justify-center rounded-full bg-[conic-gradient(#16a34a_72%,#e2e8f0_0)]">
              <div className="flex size-9 items-center justify-center rounded-full bg-white font-bold text-slate-900">72%</div>
            </div>
            <ul className="flex-1 space-y-0.5">
              <li className="flex justify-between">
                <span className="whitespace-nowrap text-emerald-600">● Delivered</span>173
              </li>
              <li className="flex justify-between">
                <span className="whitespace-nowrap text-slate-400">● Pending</span>67
              </li>
              <li className="flex justify-between">
                <span className="whitespace-nowrap text-rose-500">✕ Failed</span>7
              </li>
            </ul>
          </div>
          <div className="rounded bg-sky-50 px-1.5 py-1 text-sky-800">Next send in: 20 sec</div>
          <div className="pt-1 font-semibold text-slate-900">Quick Actions</div>
          <div className="flex items-center gap-1 rounded border px-1.5 py-1">
            <Mail className="size-2.5 shrink-0 text-sky-600" /> <span className="truncate">Create Email Campaign</span>
          </div>
          <div className="flex items-center gap-1 rounded border px-1.5 py-1">
            <MessageCircle className="size-2.5 shrink-0 text-green-600" /> <span className="truncate">Create WhatsApp Campaign</span>
          </div>
        </div>
      </div>
    </div>
  );
}
