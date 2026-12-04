"use client";

import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { LeafletContext, createLeafletContext, type LeafletContextInterface } from "@react-leaflet/core";
import { Circle, Marker, TileLayer, Tooltip, useMap, useMapEvents } from "react-leaflet";
import type { PlaceResult } from "@/lib/types";

const TILES = {
  map: {
    url: process.env.NEXT_PUBLIC_MAP_TILE_URL || "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
  },
  satellite: {
    url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
    attribution: "Tiles &copy; Esri — Source: Esri, Maxar, Earthstar Geographics",
  },
};

const pin = (color: string, size: number, glyph = "") =>
  L.divIcon({
    className: "lx-pin",
    iconSize: [size, size * 1.3],
    iconAnchor: [size / 2, size * 1.3],
    html: `<svg viewBox="0 0 24 31" width="${size}" height="${size * 1.3}"><path d="M12 0C5.4 0 0 5.2 0 11.7 0 20.5 12 31 12 31s12-10.5 12-19.3C24 5.2 18.6 0 12 0z" fill="${color}" stroke="#fff" stroke-width="1.5"/>${glyph || '<circle cx="12" cy="11.5" r="4.2" fill="#fff"/>'}</svg>`,
  });

const CENTER_ICON = pin("#2563eb", 34);
const RESULT_ICON = pin("#e11d48", 24);
const RESULT_ICON_SELECTED = pin("#0d9488", 26);
const RESULT_ICON_ACTIVE = pin("#f59e0b", 32);

const removedMaps = new WeakSet<L.Map>();

/**
 * Stands in for react-leaflet's MapContainer, which removes the Leaflet map whenever its effect is cleaned up but
 * keeps using it. React also cleans up and re-runs effects *without* unmounting: when Cache Components hides and
 * re-shows this page, on Fast Refresh, and in Strict Mode. The layers then attach to a removed map and crash with
 * "getPane() is undefined … appendChild". Here the map is only destroyed once its element has really left the page.
 */
function StableMapContainer({
  center,
  zoom,
  className,
  children,
  ...options
}: L.MapOptions & { center: [number, number]; zoom: number; className?: string; children: React.ReactNode }) {
  const nodeRef = useRef<HTMLDivElement>(null);
  const initial = useRef({ center, zoom, options });
  const mapRef = useRef<L.Map | null>(null);
  const [context, setContext] = useState<LeafletContextInterface | null>(null);

  useEffect(() => {
    const node = nodeRef.current;
    if (!node) return;
    // Kept in a ref, not only in state: the effect can run twice before the state update lands.
    let map = mapRef.current;
    if (!map || removedMaps.has(map)) {
      map = L.map(node, initial.current.options).setView(initial.current.center, initial.current.zoom);
      mapRef.current = map;
    }
    // The map can only be created once the element exists, so this has to happen in an effect.
    if (context?.map !== map) setContext(createLeafletContext(map));
    const current = map;
    return () => {
      setTimeout(() => {
        if (!node.isConnected && !removedMaps.has(current)) {
          removedMaps.add(current);
          current.remove();
        }
      }, 0);
    };
  }, [context]);

  return (
    <div ref={nodeRef} className={className}>
      {/* Keyed by map, so a re-created map gets fresh layers instead of ones bound to the old map. */}
      {context && (
        <Fragment key={L.stamp(context.map)}>
          <LeafletContext value={context}>{children}</LeafletContext>
        </Fragment>
      )}
    </div>
  );
}

function ClickToMove({ onPick }: { onPick: (lat: number, lng: number) => void }) {
  useMapEvents({ click: (e) => onPick(e.latlng.lat, e.latlng.lng) });
  return null;
}

function FitRadius({ center, radiusKm, fullscreen }: { center: { lat: number; lng: number }; radiusKm: number; fullscreen: boolean }) {
  const map = useMap();
  useEffect(() => {
    map.invalidateSize();
    map.fitBounds(L.latLng(center.lat, center.lng).toBounds(radiusKm * 2000), { padding: [16, 16] });
  }, [map, center.lat, center.lng, radiusKm, fullscreen]);
  return null;
}

export default function SearchMap({
  center,
  radiusKm,
  label,
  results,
  selected,
  activeId,
  satellite,
  fullscreen,
  onPick,
  onMarkerClick,
}: {
  center: { lat: number; lng: number };
  radiusKm: number;
  label?: string;
  results: PlaceResult[];
  selected: Set<string>;
  activeId?: string | null;
  satellite: boolean;
  fullscreen: boolean;
  onPick: (lat: number, lng: number) => void;
  onMarkerClick: (placeId: string) => void;
}) {
  const tiles = satellite ? TILES.satellite : TILES.map;
  const located = useMemo(() => results.filter((r) => r.lat != null && r.lng != null), [results]);
  return (
    <StableMapContainer center={[center.lat, center.lng]} zoom={12} className="size-full" zoomControl={false} attributionControl>
      <TileLayer key={tiles.url} url={tiles.url} attribution={tiles.attribution} maxZoom={19} />
      <ClickToMove onPick={onPick} />
      <FitRadius center={center} radiusKm={radiusKm} fullscreen={fullscreen} />
      <Circle center={[center.lat, center.lng]} radius={radiusKm * 1000} pathOptions={{ color: "#2563eb", weight: 1.5, fillColor: "#3b82f6", fillOpacity: 0.08 }} />
      <Marker
        position={[center.lat, center.lng]}
        icon={CENTER_ICON}
        draggable
        eventHandlers={{ dragend: (e) => { const p = (e.target as L.Marker).getLatLng(); onPick(p.lat, p.lng); } }}
      >
        <Tooltip permanent direction="right" offset={[14, -26]} className="!rounded-lg !px-2.5 !py-1.5 !text-xs !font-medium !shadow-md">
          {label || "Search centre"}
          <br />
          <span className="text-slate-500">({radiusKm} KM radius)</span>
        </Tooltip>
      </Marker>
      {located.map((r) => (
        <Marker
          key={r.placeId}
          position={[r.lat!, r.lng!]}
          icon={r.placeId === activeId ? RESULT_ICON_ACTIVE : selected.has(r.placeId) ? RESULT_ICON_SELECTED : RESULT_ICON}
          zIndexOffset={r.placeId === activeId ? 1000 : 0}
          eventHandlers={{ click: () => onMarkerClick(r.placeId) }}
        >
          <Tooltip direction="top" offset={[0, -28]}>{r.name}</Tooltip>
        </Marker>
      ))}
    </StableMapContainer>
  );
}
