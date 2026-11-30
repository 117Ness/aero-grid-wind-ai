"use client";

import { useEffect, useState } from "react";
import { Activity, Compass, Cpu, Radio, Wind, Zap } from "lucide-react";
import { isSupabaseConfigured, supabase } from "@/lib/supabase";
import type { TelemetryReading } from "@/lib/types";

interface LiveTelemetryCardProps {
  selectedSiteId: string | null;
  selectedSiteName?: string;
}

export default function LiveTelemetryCard({
  selectedSiteId,
  selectedSiteName,
}: LiveTelemetryCardProps) {
  const [latest, setLatest] = useState<TelemetryReading | null>(null);
  const [history, setHistory] = useState<TelemetryReading[]>([]);
  const [channelStatus, setChannelStatus] = useState<string>(
    isSupabaseConfigured ? "CONNECTING" : "DEMO_MODE"
  );

  useEffect(() => {
    const client = supabase;
    if (!isSupabaseConfigured || !client) {
      return;
    }

    let isMounted = true;

    const loadInitial = async () => {
      let query = client
        .from("telemetry_readings")
        .select("id, site_id, wind_speed_ms, power_w, rotor_rpm, wind_dir_deg, recorded_at")
        .order("recorded_at", { ascending: false })
        .limit(5);

      if (selectedSiteId) {
        query = query.eq("site_id", selectedSiteId);
      }

      const { data, error } = await query;
      if (!isMounted || error || !data || data.length === 0) return;
      setLatest(data[0] as TelemetryReading);
      setHistory(data as TelemetryReading[]);
    };

    void loadInitial();

    const channel = client
      .channel("telemetry-readings-live")
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "telemetry_readings",
        },
        (payload) => {
          const reading = payload.new as TelemetryReading;
          if (selectedSiteId && reading.site_id !== selectedSiteId) {
            return;
          }
          setLatest(reading);
          setHistory((prev) => [reading, ...prev].slice(0, 5));
        }
      )
      .subscribe((status) => {
        if (!isMounted) return;
        setChannelStatus(status);
      });

    return () => {
      isMounted = false;
      void client.removeChannel(channel);
    };
  }, [selectedSiteId]);

  const handleSimulatePulse = () => {
    const simulatedWind = Number((2.2 + Math.random() * 2.8).toFixed(2));
    const simulatedPower = Number(
      Math.min(700, 0.5 * 1.116 * simulatedWind ** 3 * 1.91 * 1.5 * 0.2).toFixed(1)
    );
    const pulse: TelemetryReading = {
      id: Date.now(),
      site_id: selectedSiteId ?? "AERO_01",
      wind_speed_ms: simulatedWind,
      power_w: simulatedPower,
      rotor_rpm: Math.round(simulatedWind * 36),
      wind_dir_deg: Math.round(295 + Math.random() * 30),
      recorded_at: new Date().toISOString(),
    };
    setLatest(pulse);
    setHistory((prev) => [pulse, ...prev].slice(0, 5));
  };

  const isLive = isSupabaseConfigured && channelStatus === "SUBSCRIBED";

  return (
    <section className="rounded-xl border border-slate-800 bg-slate-900/90 p-5">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-4">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-slate-700 bg-slate-950 text-emerald-400">
            <Radio className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-100">
              Phase 2 IoT Live Telemetry
            </h2>
            <p className="text-xs text-slate-400">
              Supabase Realtime stream (<code className="text-slate-300">telemetry_readings</code>)
              {selectedSiteName ? ` · ${selectedSiteId} (${selectedSiteName})` : ""}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          {!isSupabaseConfigured && (
            <button
              type="button"
              onClick={handleSimulatePulse}
              className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:border-emerald-500/50 hover:text-emerald-300 cursor-pointer"
            >
              Simulate Sensor Pulse
            </button>
          )}
          <span
            className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-medium ${
              isLive
                ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                : "border-amber-500/40 bg-amber-500/10 text-amber-300"
            }`}
          >
            <span
              className={`h-2 w-2 rounded-full ${
                isLive ? "animate-pulse bg-emerald-400" : "bg-amber-400"
              }`}
            />
            {isLive ? "Realtime Connected" : "Waiting for sensor / Demo Mode"}
          </span>
        </div>
      </div>

      {latest ? (
        <div className="mt-4 space-y-4">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-3">
              <div className="flex items-center gap-1.5 text-[11px] uppercase tracking-wider text-slate-400">
                <Wind className="h-3.5 w-3.5 text-sky-400" />
                Live Wind
              </div>
              <p className="mt-1 font-mono text-xl font-bold text-slate-100">
                {latest.wind_speed_ms.toFixed(2)}{" "}
                <span className="text-xs font-normal text-slate-400">m/s</span>
              </p>
            </div>

            <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-3">
              <div className="flex items-center gap-1.5 text-[11px] uppercase tracking-wider text-slate-400">
                <Zap className="h-3.5 w-3.5 text-emerald-400" />
                Power Output
              </div>
              <p className="mt-1 font-mono text-xl font-bold text-emerald-400">
                {latest.power_w.toFixed(1)}{" "}
                <span className="text-xs font-normal text-slate-400">W</span>
              </p>
            </div>

            <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-3">
              <div className="flex items-center gap-1.5 text-[11px] uppercase tracking-wider text-slate-400">
                <Activity className="h-3.5 w-3.5 text-amber-400" />
                Rotor Speed
              </div>
              <p className="mt-1 font-mono text-xl font-bold text-slate-100">
                {latest.rotor_rpm ?? "—"}{" "}
                <span className="text-xs font-normal text-slate-400">RPM</span>
              </p>
            </div>

            <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-3">
              <div className="flex items-center gap-1.5 text-[11px] uppercase tracking-wider text-slate-400">
                <Compass className="h-3.5 w-3.5 text-violet-400" />
                Bearing
              </div>
              <p className="mt-1 font-mono text-xl font-bold text-slate-100">
                {latest.wind_dir_deg !== null ? `${latest.wind_dir_deg.toFixed(0)}°` : "—"}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
            <span>
              Last packet from <strong className="text-slate-200">{latest.site_id}</strong> at{" "}
              <span className="font-mono text-slate-300">
                {new Date(latest.recorded_at).toLocaleTimeString()}
              </span>
            </span>
            <span className="font-mono text-[11px] text-slate-500">
              Buffer: {history.length} recent frame{history.length === 1 ? "" : "s"}
            </span>
          </div>
        </div>
      ) : (
        <div className="mt-4 flex flex-col items-start justify-between gap-3 rounded-lg border border-dashed border-slate-700 bg-slate-950/50 p-4 sm:flex-row sm:items-center">
          <div className="flex items-center gap-3">
            <Cpu className="h-5 w-5 shrink-0 text-slate-500" />
            <div className="text-xs text-slate-400">
              <p className="font-medium text-slate-200">
                Waiting for sensor / Demo Mode
              </p>
              <p className="mt-0.5">
                {isSupabaseConfigured
                  ? "Subscribed to telemetry_readings INSERT stream. Waiting for MCU uplink packet..."
                  : "Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY in web/.env.local to enable live hardware streaming."}
              </p>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
