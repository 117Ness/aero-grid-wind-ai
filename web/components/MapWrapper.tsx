"use client";

import dynamic from "next/dynamic";
import type { SiteRecord } from "@/lib/types";

const SiteMap = dynamic(() => import("./SiteMap"), {
  ssr: false,
  loading: () => (
    <div className="flex h-[460px] w-full items-center justify-center rounded-xl border border-slate-800 bg-slate-900/80 text-sm text-slate-400">
      Initializing geospatial Leaflet canvas...
    </div>
  ),
});

interface MapWrapperProps {
  sites: SiteRecord[];
  selectedSiteId: string | null;
  onSelectSite: (site: SiteRecord) => void;
}

export default function MapWrapper({
  sites,
  selectedSiteId,
  onSelectSite,
}: MapWrapperProps) {
  return (
    <SiteMap
      sites={sites}
      selectedSiteId={selectedSiteId}
      onSelectSite={onSelectSite}
    />
  );
}
