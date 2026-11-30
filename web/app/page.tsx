"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  Gauge,
  MapPin,
  RefreshCw,
  SlidersHorizontal,
  Table2,
  Wind,
  Zap,
} from "lucide-react";
import LiveTelemetryCard from "@/components/LiveTelemetryCard";
import MapWrapper from "@/components/MapWrapper";
import type {
  EstimateResponse,
  SiteRecord,
  TurbineType,
  ViabilityClass,
} from "@/lib/types";

const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, "") || "http://localhost:8000";

interface TurbineOption {
  id: string;
  label: string;
  ratingW: number;
  turbineType: TurbineType;
}

const TURBINE_OPTIONS: TurbineOption[] = [
  { id: "500w", label: "500W", ratingW: 500, turbineType: "HAWT" },
  { id: "700w-vawt", label: "700W VAWT", ratingW: 700, turbineType: "VAWT" },
  { id: "1kw", label: "1kW", ratingW: 1000, turbineType: "HAWT" },
  { id: "2kw", label: "2kW", ratingW: 2000, turbineType: "HAWT" },
];

const HUB_HEIGHT_OPTIONS = [10, 15, 20] as const;
const VIABILITY_OPTIONS: ViabilityClass[] = ["High", "Medium", "Low"];

const VIABILITY_BADGE_CLASSES: Record<ViabilityClass, string> = {
  High: "border-emerald-500/40 bg-emerald-500/15 text-emerald-300",
  Medium: "border-amber-500/40 bg-amber-500/15 text-amber-300",
  Low: "border-rose-500/40 bg-rose-500/15 text-rose-300",
};

export default function DashboardPage() {
  const [sites, setSites] = useState<SiteRecord[]>([]);
  const [sitesLoading, setSitesLoading] = useState<boolean>(true);
  const [sitesError, setSitesError] = useState<string | null>(null);

  // Filters
  const [selectedViabilities, setSelectedViabilities] = useState<ViabilityClass[]>([
    "High",
    "Medium",
    "Low",
  ]);
  const [minWindSpeed, setMinWindSpeed] = useState<number>(2.4);

  // Estimator controls
  const [selectedSiteId, setSelectedSiteId] = useState<string | null>(null);
  const [selectedTurbineId, setSelectedTurbineId] = useState<string>("700w-vawt");
  const [hubHeightM, setHubHeightM] = useState<number>(15);

  const [estimate, setEstimate] = useState<EstimateResponse | null>(null);
  const [estimateLoading, setEstimateLoading] = useState<boolean>(false);
  const [estimateError, setEstimateError] = useState<string | null>(null);

  // Collapsible table
  const [isTableOpen, setIsTableOpen] = useState<boolean>(false);

  const [refreshTick, setRefreshTick] = useState<number>(0);

  const handleRefreshSites = useCallback(() => {
    setSitesLoading(true);
    setRefreshTick((t) => t + 1);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    fetch(`${API_BASE_URL}/api/sites`, {
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (res) => {
        if (!res.ok) {
          throw new Error(`API returned ${res.status}`);
        }
        return (await res.json()) as SiteRecord[];
      })
      .then((data) => {
        setSites(data);
        setSitesError(null);
        if (data.length > 0) {
          const minWs =
            Math.floor(Math.min(...data.map((s) => s.avg_wind_speed_10m)) * 100) /
            100;
          setMinWindSpeed(minWs);
          const bestSite = [...data].sort(
            (a, b) => b.suitability_score - a.suitability_score
          )[0];
          setSelectedSiteId((prev) => prev ?? bestSite.site_id);
        }
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        const msg =
          err instanceof Error ? err.message : "Failed to connect to FastAPI backend";
        setSitesError(
          `Unable to reach FastAPI at ${API_BASE_URL} (${msg}). Start the API server to load site telemetry.`
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setSitesLoading(false);
        }
      });

    return () => controller.abort();
  }, [refreshTick]);

  const windRange = useMemo(() => {
    if (sites.length === 0) return { min: 2.0, max: 3.5 };
    const values = sites.map((s) => s.avg_wind_speed_10m);
    return {
      min: Math.floor(Math.min(...values) * 100) / 100,
      max: Math.ceil(Math.max(...values) * 100) / 100,
    };
  }, [sites]);

  const filteredSites = useMemo(() => {
    return sites.filter(
      (s) =>
        selectedViabilities.includes(s.viability_class) &&
        s.avg_wind_speed_10m >= minWindSpeed
    );
  }, [sites, selectedViabilities, minWindSpeed]);

  const effectiveSiteId = useMemo(() => {
    if (filteredSites.length === 0) return null;
    if (selectedSiteId && filteredSites.some((s) => s.site_id === selectedSiteId)) {
      return selectedSiteId;
    }
    return filteredSites[0].site_id;
  }, [filteredSites, selectedSiteId]);

  const activeSite = useMemo(
    () => sites.find((s) => s.site_id === effectiveSiteId) ?? null,
    [sites, effectiveSiteId]
  );

  const activeTurbine = useMemo(
    () =>
      TURBINE_OPTIONS.find((t) => t.id === selectedTurbineId) ?? TURBINE_OPTIONS[1],
    [selectedTurbineId]
  );

  // Run POST /api/estimate whenever effective site / turbine / hub height changes
  useEffect(() => {
    if (!effectiveSiteId) {
      return;
    }

    const controller = new AbortController();
    const runEstimate = async () => {
      try {
        await Promise.resolve();
        if (controller.signal.aborted) return;
        setEstimateLoading(true);
        setEstimateError(null);
        const res = await fetch(`${API_BASE_URL}/api/estimate`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: controller.signal,
          body: JSON.stringify({
            site_id: effectiveSiteId,
            turbine_rating_w: activeTurbine.ratingW,
            hub_height_m: hubHeightM,
            turbine_type: activeTurbine.turbineType,
          }),
        });
        if (!res.ok) {
          throw new Error(`Estimate API error (${res.status})`);
        }
        const data = (await res.json()) as EstimateResponse;
        setEstimate(data);
      } catch (err) {
        if (controller.signal.aborted) return;
        setEstimateError(
          err instanceof Error ? err.message : "Failed to compute estimate"
        );
      } finally {
        if (!controller.signal.aborted) {
          setEstimateLoading(false);
        }
      }
    };

    void runEstimate();
    return () => controller.abort();
  }, [effectiveSiteId, activeTurbine, hubHeightM]);

  const displayedEstimate = effectiveSiteId ? estimate : null;

  // Top KPI computations
  const kpis = useMemo(() => {
    const total = filteredSites.length;
    const highCount = filteredSites.filter((s) => s.viability_class === "High").length;
    const avgWind =
      total > 0
        ? filteredSites.reduce((sum, s) => sum + s.avg_wind_speed_10m, 0) / total
        : 0;
    const maxWpd =
      total > 0 ? Math.max(...filteredSites.map((s) => s.avg_wpd_w_m2)) : 0;
    return { total, highCount, avgWind, maxWpd };
  }, [filteredSites]);

  const toggleViability = (v: ViabilityClass) => {
    setSelectedViabilities((prev) =>
      prev.includes(v) ? prev.filter((item) => item !== v) : [...prev, v]
    );
  };

  const handleExportCsv = () => {
    if (filteredSites.length === 0) return;
    const headers: (keyof SiteRecord)[] = [
      "site_id",
      "site_name",
      "osm_village",
      "osm_district",
      "viability_class",
      "suitability_score",
      "avg_wind_speed_10m",
      "avg_wpd_w_m2",
      "operable_hours_pct",
      "roughness_length_z0_m",
      "prevailing_wind_dir_cardinal",
      "elevation_m",
      "slope_category",
      "latitude",
      "longitude",
    ];
    const escapeCell = (val: unknown) => {
      const str = String(val ?? "");
      return str.includes(",") || str.includes('"')
        ? `"${str.replace(/"/g, '""')}"`
        : str;
    };
    const csvRows = [
      headers.join(","),
      ...filteredSites.map((row) =>
        headers.map((h) => escapeCell(row[h])).join(",")
      ),
    ];
    const blob = new Blob([csvRows.join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `aero_grid_filtered_${filteredSites.length}_sites.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      {/* Top Header */}
      <header className="sticky top-0 z-30 border-b border-slate-800/80 bg-slate-950/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-[1600px] flex-wrap items-center justify-between gap-4 px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-emerald-500/40 bg-emerald-500/10 text-emerald-400">
              <Wind className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-lg font-bold tracking-tight text-white">
                AERO-GRID <span className="text-emerald-400">WIND AI</span>
              </h1>
              <p className="text-xs text-slate-400">
                Micro-Wind Siting &amp; Helical VAWT Techno-Economic Command Center
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3 text-xs">
            {activeSite && (
              <div className="hidden items-center gap-2 rounded-lg border border-slate-800 bg-slate-900 px-3 py-1.5 sm:flex">
                <MapPin className="h-3.5 w-3.5 text-emerald-400" />
                <span className="font-mono text-slate-400">{activeSite.site_id}</span>
                <span className="font-medium text-slate-200">{activeSite.site_name}</span>
              </div>
            )}
            <button
              type="button"
              onClick={handleRefreshSites}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 font-medium text-slate-300 transition hover:border-emerald-500/50 hover:text-white cursor-pointer"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${sitesLoading ? "animate-spin" : ""}`} />
              Sync API
            </button>
          </div>
        </div>
      </header>

      <div className="mx-auto grid max-w-[1600px] grid-cols-1 gap-6 px-6 py-6 lg:grid-cols-[340px_1fr]">
        {/* Sidebar */}
        <aside className="space-y-5">
          {/* Site Filters Card */}
          <div className="rounded-xl border border-slate-800 bg-slate-900/90 p-5 space-y-5">
            <div className="flex items-center gap-2 border-b border-slate-800 pb-3">
              <SlidersHorizontal className="h-4 w-4 text-emerald-400" />
              <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-200">
                Site Screening Filters
              </h2>
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-medium text-slate-400">
                Viability Classification
              </label>
              <div className="grid grid-cols-3 gap-2">
                {VIABILITY_OPTIONS.map((v) => {
                  const active = selectedViabilities.includes(v);
                  return (
                    <button
                      key={v}
                      type="button"
                      onClick={() => toggleViability(v)}
                      className={`rounded-lg border px-2.5 py-2 text-xs font-semibold transition cursor-pointer ${
                        active
                          ? VIABILITY_BADGE_CLASSES[v]
                          : "border-slate-800 bg-slate-950 text-slate-500 hover:border-slate-700"
                      }`}
                    >
                      {v}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <label htmlFor="min-wind-slider" className="font-medium text-slate-400">
                  Min Wind Speed @ 10m
                </label>
                <span className="font-mono font-semibold text-emerald-400">
                  {minWindSpeed.toFixed(2)} m/s
                </span>
              </div>
              <input
                id="min-wind-slider"
                type="range"
                min={windRange.min}
                max={windRange.max}
                step={0.01}
                value={minWindSpeed}
                onChange={(e) => setMinWindSpeed(parseFloat(e.target.value))}
                className="w-full accent-emerald-500 cursor-pointer"
              />
              <div className="flex justify-between font-mono text-[10px] text-slate-500">
                <span>{windRange.min.toFixed(2)} m/s</span>
                <span>{windRange.max.toFixed(2)} m/s</span>
              </div>
            </div>
          </div>

          {/* Hardware & Energy Estimator Card */}
          <div className="rounded-xl border border-slate-800 bg-slate-900/90 p-5 space-y-4">
            <div className="flex items-center gap-2 border-b border-slate-800 pb-3">
              <Gauge className="h-4 w-4 text-emerald-400" />
              <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-200">
                Hardware &amp; Energy Estimator
              </h2>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="site-select" className="block text-xs font-medium text-slate-400">
                Target Site
              </label>
              <select
                id="site-select"
                value={effectiveSiteId ?? ""}
                onChange={(e) => setSelectedSiteId(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-100 focus:border-emerald-500 focus:outline-none"
              >
                {filteredSites.map((s) => (
                  <option key={s.site_id} value={s.site_id}>
                    {s.site_id} — {s.site_name}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-400">
                Turbine Hardware Profile
              </label>
              <div className="grid grid-cols-2 gap-2">
                {TURBINE_OPTIONS.map((t) => {
                  const active = t.id === selectedTurbineId;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setSelectedTurbineId(t.id)}
                      className={`rounded-lg border px-2.5 py-2 text-left transition cursor-pointer ${
                        active
                          ? "border-emerald-500 bg-emerald-500/15 text-emerald-200"
                          : "border-slate-800 bg-slate-950 text-slate-400 hover:border-slate-700 hover:text-slate-200"
                      }`}
                    >
                      <div className="text-xs font-semibold">{t.label}</div>
                      <div className="text-[10px] font-mono text-slate-400">
                        {t.turbineType} · cut-in{" "}
                        {t.turbineType === "VAWT" ? "1.8" : "4.0"} m/s
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-400">
                Hub Height (Mast Elevation)
              </label>
              <div className="grid grid-cols-3 gap-2">
                {HUB_HEIGHT_OPTIONS.map((h) => {
                  const active = h === hubHeightM;
                  return (
                    <button
                      key={h}
                      type="button"
                      onClick={() => setHubHeightM(h)}
                      className={`rounded-lg border py-2 font-mono text-xs font-semibold transition cursor-pointer ${
                        active
                          ? "border-emerald-500 bg-emerald-500/15 text-emerald-300"
                          : "border-slate-800 bg-slate-950 text-slate-400 hover:border-slate-700"
                      }`}
                    >
                      {h}m
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Estimate Output */}
            <div className="border-t border-slate-800 pt-4 space-y-3">
              {estimateLoading && (
                <p className="text-xs text-slate-400 animate-pulse">
                  Computing log wind shear &amp; yield...
                </p>
              )}

              {estimateError && (
                <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-300">
                  {estimateError}
                </div>
              )}

              {displayedEstimate && !estimateLoading && (
                <>
                  {displayedEstimate.below_cut_in && (
                    <div className="flex items-start gap-2 rounded-lg border border-rose-500/40 bg-rose-500/15 p-3 text-xs text-rose-200">
                      <AlertTriangle className="h-4 w-4 shrink-0 text-rose-400 mt-0.5" />
                      <div>
                        <span className="font-semibold">Below Cut-In Speed:</span>{" "}
                        Hub wind ({displayedEstimate.hub_wind_speed_ms.toFixed(2)} m/s) is below{" "}
                        {displayedEstimate.cut_in_ms.toFixed(1)} m/s {activeTurbine.turbineType}{" "}
                        cut-in threshold. Zero generation expected.
                      </div>
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-2.5">
                    <div className="rounded-lg border border-slate-800 bg-slate-950 p-3">
                      <p className="text-[10px] uppercase tracking-wider text-slate-400">
                        Hub Wind @ {hubHeightM}m
                      </p>
                      <p className="mt-1 font-mono text-base font-bold text-sky-300">
                        {displayedEstimate.hub_wind_speed_ms.toFixed(2)} m/s
                      </p>
                    </div>

                    <div className="rounded-lg border border-slate-800 bg-slate-950 p-3">
                      <p className="text-[10px] uppercase tracking-wider text-slate-400">
                        Daily Yield
                      </p>
                      <p className="mt-1 font-mono text-base font-bold text-emerald-400">
                        {displayedEstimate.daily_kwh.toFixed(3)} kWh
                      </p>
                    </div>

                    <div className="rounded-lg border border-slate-800 bg-slate-950 p-3">
                      <p className="text-[10px] uppercase tracking-wider text-slate-400">
                        Annual Savings
                      </p>
                      <p className="mt-1 font-mono text-base font-bold text-slate-100">
                        ₹{displayedEstimate.annual_savings_inr.toLocaleString("en-IN")}
                      </p>
                    </div>

                    <div className="rounded-lg border border-slate-800 bg-slate-950 p-3">
                      <p className="text-[10px] uppercase tracking-wider text-slate-400">
                        Payback Period
                      </p>
                      <p className="mt-1 font-mono text-base font-bold text-amber-300">
                        {displayedEstimate.payback_years !== null
                          ? `${displayedEstimate.payback_years.toFixed(1)} yrs`
                          : "—"}
                      </p>
                    </div>
                  </div>

                  <div
                    className={`flex items-start gap-2 rounded-lg border p-3 text-xs ${
                      displayedEstimate.recommended_type === "VAWT"
                        ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-200"
                        : "border-amber-500/40 bg-amber-500/10 text-amber-200"
                    }`}
                  >
                    <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
                    <div>
                      <span className="font-semibold">
                        Recommended: {displayedEstimate.recommended_type}
                      </span>
                      <p className="mt-0.5 text-[11px] opacity-85">
                        z₀ = {displayedEstimate.roughness_length_z0_m.toFixed(3)} m · Gust ratio ={" "}
                        {displayedEstimate.gust_ratio.toFixed(2)}
                      </p>
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>
        </aside>

        {/* Main Workspace */}
        <main className="space-y-6">
          {sitesError && (
            <div className="flex items-center justify-between gap-4 rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs text-rose-200">
              <span>{sitesError}</span>
              <button
                type="button"
                onClick={handleRefreshSites}
                className="shrink-0 rounded-md border border-rose-400/40 bg-rose-500/20 px-3 py-1 font-semibold hover:bg-rose-500/30 cursor-pointer"
              >
                Retry
              </button>
            </div>
          )}

          {/* 4 Top KPI Cards */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <div className="rounded-xl border border-slate-800 bg-slate-900/90 p-5">
              <p className="text-xs font-medium uppercase tracking-wider text-slate-400">
                Total Filtered Sites
              </p>
              <div className="mt-2 flex items-baseline justify-between">
                <span className="font-mono text-3xl font-bold text-white">
                  {kpis.total}
                </span>
                <span className="text-xs text-slate-500">of {sites.length} surveyed</span>
              </div>
            </div>

            <div className="rounded-xl border border-slate-800 bg-slate-900/90 p-5">
              <p className="text-xs font-medium uppercase tracking-wider text-slate-400">
                High-Viability Sites
              </p>
              <div className="mt-2 flex items-baseline justify-between">
                <span className="font-mono text-3xl font-bold text-emerald-400">
                  {kpis.highCount}
                </span>
                <span className="text-xs text-emerald-500/80">
                  {kpis.total > 0
                    ? `${Math.round((kpis.highCount / kpis.total) * 100)}% share`
                    : "0%"}
                </span>
              </div>
            </div>

            <div className="rounded-xl border border-slate-800 bg-slate-900/90 p-5">
              <p className="text-xs font-medium uppercase tracking-wider text-slate-400">
                Avg Wind Speed (10m)
              </p>
              <div className="mt-2 flex items-baseline justify-between">
                <span className="font-mono text-3xl font-bold text-sky-300">
                  {kpis.avgWind.toFixed(2)}
                </span>
                <span className="text-xs text-slate-400">m/s mean</span>
              </div>
            </div>

            <div className="rounded-xl border border-slate-800 bg-slate-900/90 p-5">
              <p className="text-xs font-medium uppercase tracking-wider text-slate-400">
                Max Wind Power Density
              </p>
              <div className="mt-2 flex items-baseline justify-between">
                <span className="font-mono text-3xl font-bold text-amber-300">
                  {kpis.maxWpd.toFixed(1)}
                </span>
                <span className="flex items-center gap-1 text-xs text-slate-400">
                  <Zap className="h-3.5 w-3.5 text-amber-400" />
                  W/m²
                </span>
              </div>
            </div>
          </div>

          {/* Full-width Geospatial Map */}
          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-200">
                  Geospatial Site Viability Map
                </h2>
                <p className="text-xs text-slate-400">
                  Click any marker to inspect wind parameters and load the site into the
                  estimator.
                </p>
              </div>
              <span className="font-mono text-xs text-slate-400">
                Showing {filteredSites.length} active markers
              </span>
            </div>

            <MapWrapper
              sites={filteredSites}
              selectedSiteId={effectiveSiteId}
              onSelectSite={(site) => setSelectedSiteId(site.site_id)}
            />
          </section>

          {/* Phase 2 Live Telemetry */}
          <LiveTelemetryCard
            selectedSiteId={effectiveSiteId}
            selectedSiteName={activeSite?.site_name}
          />

          {/* Collapsible Site Data Table with CSV Export */}
          <section className="rounded-xl border border-slate-800 bg-slate-900/90">
            <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
              <button
                type="button"
                onClick={() => setIsTableOpen((prev) => !prev)}
                className="flex items-center gap-2.5 text-left cursor-pointer"
              >
                <Table2 className="h-4 w-4 text-emerald-400" />
                <span className="text-sm font-semibold uppercase tracking-wider text-slate-100">
                  Site Master Dataset ({filteredSites.length})
                </span>
                {isTableOpen ? (
                  <ChevronUp className="h-4 w-4 text-slate-400" />
                ) : (
                  <ChevronDown className="h-4 w-4 text-slate-400" />
                )}
              </button>

              <button
                type="button"
                onClick={handleExportCsv}
                disabled={filteredSites.length === 0}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:border-emerald-500/50 hover:text-emerald-300 disabled:opacity-40 cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" />
                Export CSV
              </button>
            </div>

            {isTableOpen && (
              <div className="overflow-x-auto border-t border-slate-800">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-950/80 text-[11px] uppercase tracking-wider text-slate-400">
                    <tr>
                      <th className="px-4 py-3">Site ID</th>
                      <th className="px-4 py-3">Site Name</th>
                      <th className="px-4 py-3">Village</th>
                      <th className="px-4 py-3">Viability</th>
                      <th className="px-4 py-3 text-right">Score</th>
                      <th className="px-4 py-3 text-right">Wind 10m</th>
                      <th className="px-4 py-3 text-right">WPD</th>
                      <th className="px-4 py-3 text-right">z₀ (m)</th>
                      <th className="px-4 py-3">Slope</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {filteredSites.map((site) => {
                      const isSelected = site.site_id === effectiveSiteId;
                      return (
                        <tr
                          key={site.site_id}
                          onClick={() => setSelectedSiteId(site.site_id)}
                          className={`cursor-pointer transition hover:bg-slate-800/50 ${
                            isSelected ? "bg-emerald-500/10" : ""
                          }`}
                        >
                          <td className="px-4 py-2.5 font-mono text-slate-300">
                            {site.site_id}
                          </td>
                          <td className="px-4 py-2.5 font-medium text-slate-100">
                            {site.site_name}
                          </td>
                          <td className="px-4 py-2.5 text-slate-300">
                            {site.osm_village}
                          </td>
                          <td className="px-4 py-2.5">
                            <span
                              className={`inline-block rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                                VIABILITY_BADGE_CLASSES[site.viability_class]
                              }`}
                            >
                              {site.viability_class}
                            </span>
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono text-slate-200">
                            {site.suitability_score.toFixed(1)}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono text-sky-300">
                            {site.avg_wind_speed_10m.toFixed(2)} m/s
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono text-amber-300">
                            {site.avg_wpd_w_m2.toFixed(2)} W/m²
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono text-slate-300">
                            {site.roughness_length_z0_m.toFixed(3)}
                          </td>
                          <td className="px-4 py-2.5 text-slate-400">
                            {site.slope_category}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </main>
      </div>
    </div>
  );
}
