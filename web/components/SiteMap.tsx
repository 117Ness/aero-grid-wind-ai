"use client";

import { useMemo } from "react";
import { CircleMarker, MapContainer, Popup, TileLayer } from "react-leaflet";
import type { SiteRecord, ViabilityClass } from "@/lib/types";

interface SiteMapProps {
  sites: SiteRecord[];
  selectedSiteId: string | null;
  onSelectSite: (site: SiteRecord) => void;
}

const VIABILITY_COLORS: Record<
  ViabilityClass,
  { fill: string; stroke: string; badge: string }
> = {
  High: {
    fill: "#10b981",
    stroke: "#34d399",
    badge: "bg-emerald-500/20 text-emerald-300 border-emerald-500/40",
  },
  Medium: {
    fill: "#f59e0b",
    stroke: "#fbbf24",
    badge: "bg-amber-500/20 text-amber-300 border-amber-500/40",
  },
  Low: {
    fill: "#f43f5e",
    stroke: "#fb7185",
    badge: "bg-rose-500/20 text-rose-300 border-rose-500/40",
  },
};

export default function SiteMap({
  sites,
  selectedSiteId,
  onSelectSite,
}: SiteMapProps) {
  const center = useMemo<[number, number]>(() => {
    if (sites.length === 0) return [23.08, 76.87];
    const lat = sites.reduce((sum, s) => sum + s.latitude, 0) / sites.length;
    const lng = sites.reduce((sum, s) => sum + s.longitude, 0) / sites.length;
    return [lat, lng];
  }, [sites]);

  return (
    <div className="relative h-[460px] w-full overflow-hidden rounded-xl border border-slate-800 bg-slate-900">
      <MapContainer
        center={center}
        zoom={11}
        scrollWheelZoom={true}
        className="h-full w-full z-0"
      >
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; <a href="https://carto.com/">CARTO</a>'
          url="https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png"
        />

        {sites.map((site) => {
          const style = VIABILITY_COLORS[site.viability_class] ?? VIABILITY_COLORS.Low;
          const isSelected = site.site_id === selectedSiteId;

          return (
            <CircleMarker
              key={site.site_id}
              center={[site.latitude, site.longitude]}
              radius={isSelected ? 12 : 9}
              pathOptions={{
                fillColor: style.fill,
                color: isSelected ? "#f8fafc" : style.stroke,
                weight: isSelected ? 3 : 2,
                fillOpacity: 0.85,
              }}
            >
              <Popup>
                <div className="min-w-[230px] space-y-2 text-xs text-slate-200">
                  <div className="flex items-start justify-between gap-2 border-b border-slate-700 pb-2">
                    <div>
                      <p className="text-[11px] font-mono text-slate-400">
                        {site.site_id}
                      </p>
                      <h3 className="text-sm font-semibold text-white leading-tight">
                        {site.site_name}
                      </h3>
                    </div>
                    <span
                      className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${style.badge}`}
                    >
                      {site.viability_class}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-y-1.5 gap-x-3 text-[11px]">
                    <span className="text-slate-400">Village</span>
                    <span className="font-medium text-right text-slate-100">
                      {site.osm_village}
                    </span>

                    <span className="text-slate-400">Suitability Score</span>
                    <span className="font-mono font-semibold text-right text-emerald-400">
                      {site.suitability_score.toFixed(1)} / 100
                    </span>

                    <span className="text-slate-400">Wind Speed (10m)</span>
                    <span className="font-mono font-semibold text-right text-sky-300">
                      {site.avg_wind_speed_10m.toFixed(2)} m/s
                    </span>

                    <span className="text-slate-400">Wind Power Density</span>
                    <span className="font-mono font-semibold text-right text-amber-300">
                      {site.avg_wpd_w_m2.toFixed(2)} W/m²
                    </span>

                    <span className="text-slate-400">Prevailing Wind</span>
                    <span className="font-mono font-semibold text-right text-slate-100">
                      {site.prevailing_wind_dir_cardinal} ({site.prevailing_wind_dir_deg.toFixed(0)}°)
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() => onSelectSite(site)}
                    className="mt-2 w-full rounded-md bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-slate-950 transition hover:bg-emerald-400 cursor-pointer"
                  >
                    {isSelected ? "Selected for Estimator" : "Select Site"}
                  </button>
                </div>
              </Popup>
            </CircleMarker>
          );
        })}
      </MapContainer>

      {/* Legend overlay */}
      <div className="pointer-events-none absolute bottom-3 left-3 z-[400] flex items-center gap-3 rounded-lg border border-slate-700/80 bg-slate-950/85 px-3 py-1.5 text-[11px] text-slate-300 backdrop-blur-sm">
        <span className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
          High (&ge;70)
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-amber-500" />
          Medium (45-69)
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-rose-500" />
          Low (&lt;45)
        </span>
      </div>
    </div>
  );
}
