"use client";

import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { format } from "date-fns";

// Validated categorical order (blue, orange); text uses ink tokens, never series colours.
export const SERIES = { s1: "#257de0", s2: "#f47230" };
const AXIS = { stroke: "#94a3b8", fontSize: 12, tickLine: false, axisLine: false } as const;
const GRID = <CartesianGrid vertical={false} stroke="#e2e8f0" strokeDasharray="0" />;

function TooltipBox({ active, payload, label, labelFormat }: { active?: boolean; payload?: { name: string; value: number; color: string }[]; label?: string; labelFormat?: (l: string) => string }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-lg border bg-white px-3 py-2 text-xs shadow-md">
      <p className="mb-1 font-medium text-slate-800">{labelFormat ? labelFormat(String(label)) : label}</p>
      {payload.map((p) => (
        <p key={p.name} className="flex items-center gap-2 text-slate-600">
          <span className="size-2 rounded-full" style={{ background: p.color }} />
          {p.name}: <span className="font-semibold text-slate-900 tabular-nums">{p.value.toLocaleString()}</span>
        </p>
      ))}
    </div>
  );
}
const dayLabel = (d: string) => format(new Date(`${d}T00:00:00`), "MMM d");

export function DailyLine({ data, dataKey, name }: { data: Record<string, number | string>[]; dataKey: string; name: string }) {
  return (
    <ResponsiveContainer width="100%" height={240}>
      <LineChart data={data} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
        {GRID}
        <XAxis dataKey="date" tickFormatter={dayLabel} minTickGap={24} {...AXIS} />
        <YAxis allowDecimals={false} {...AXIS} />
        <Tooltip content={<TooltipBox labelFormat={dayLabel} />} cursor={{ stroke: "#cbd5e1" }} />
        <Line type="monotone" dataKey={dataKey} name={name} stroke={SERIES.s1} strokeWidth={2} dot={false} activeDot={{ r: 5, strokeWidth: 2, stroke: "#fff" }} />
      </LineChart>
    </ResponsiveContainer>
  );
}

export function DailyStackedBars({ data }: { data: { date: string; email: number; whatsapp: number }[] }) {
  return (
    <>
      <div className="mb-2 flex gap-4 text-xs text-slate-600" aria-label="Legend">
        <span className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm" style={{ background: SERIES.s1 }} /> Email</span>
        <span className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm" style={{ background: SERIES.s2 }} /> WhatsApp</span>
      </div>
      <ResponsiveContainer width="100%" height={240}>
        <BarChart data={data} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
          {GRID}
          <XAxis dataKey="date" tickFormatter={dayLabel} minTickGap={24} {...AXIS} />
          <YAxis allowDecimals={false} {...AXIS} />
          <Tooltip content={<TooltipBox labelFormat={dayLabel} />} cursor={{ fill: "#f1f5f9" }} />
          <Bar dataKey="email" name="Email" stackId="a" fill={SERIES.s1} stroke="#fff" strokeWidth={1} maxBarSize={18} />
          <Bar dataKey="whatsapp" name="WhatsApp" stackId="a" fill={SERIES.s2} stroke="#fff" strokeWidth={1} radius={[4, 4, 0, 0]} maxBarSize={18} />
        </BarChart>
      </ResponsiveContainer>
    </>
  );
}

/** Horizontal magnitude bars with direct value labels — used for status, cities and the funnel. */
export function HBars({ rows }: { rows: { label: string; value: number }[] }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <ul className="space-y-2.5">
      {rows.map((r) => (
        <li key={r.label} className="group grid grid-cols-[8rem_1fr_3.5rem] items-center gap-3 text-sm" title={`${r.label}: ${r.value.toLocaleString()}`}>
          <span className="truncate text-slate-600">{r.label}</span>
          <span className="h-3 rounded-r bg-slate-100">
            <span className="block h-full rounded-r transition-opacity group-hover:opacity-80" style={{ width: `${(r.value / max) * 100}%`, background: SERIES.s1, minWidth: r.value ? 4 : 0 }} />
          </span>
          <span className="text-right font-medium tabular-nums text-slate-800">{r.value.toLocaleString()}</span>
        </li>
      ))}
    </ul>
  );
}
