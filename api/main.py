"""
Aero-Grid Wind AI: FastAPI Backend
==================================
Lightweight REST API serving site viability data and turbine yield/ROI estimates.
"""

from __future__ import annotations

import math
from functools import lru_cache
from pathlib import Path
from typing import Literal, Optional

import numpy as np
import pandas as pd
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

# ── Constants aligned with evaluate_vawt_sites.py & app.py ───────────────────
DATA_PATH = Path(__file__).resolve().parent.parent / "data" / "site_master_dataset.csv"
API_REF_HEIGHT_M = 10.0
VAWT_CUT_IN_MS = 1.8
HAWT_CUT_IN_MS = 4.0
BASELINE_CAPEX_INR = 15000.0
TARIFF_INR_PER_KWH = 8.0
ENERGY_PATTERN_FACTOR = 1.91
ROTOR_SWEPT_AREA_M2 = 1.5 * 1.0  # Helical 1.5m H x 1.0m D

RATING_SPECS: dict[int, dict[str, float]] = {
    500: {"efficiency": 0.28, "capex_inr": 15000.0},
    700: {"efficiency": 0.20, "capex_inr": 15000.0},
    1000: {"efficiency": 0.30, "capex_inr": 28000.0},
    2000: {"efficiency": 0.32, "capex_inr": 55000.0},
}


class EstimateRequest(BaseModel):
    site_id: str = Field(..., min_length=1, description="Site identifier (e.g. AERO_01)")
    turbine_rating_w: float = Field(..., gt=0, description="Turbine rated power in Watts")
    hub_height_m: float = Field(..., gt=0, description="Hub height in meters")
    turbine_type: Literal["VAWT", "HAWT"] = Field(..., description="Turbine architecture")


class EstimateResponse(BaseModel):
    site_id: str
    hub_wind_speed_ms: float
    daily_kwh: float
    annual_savings_inr: float
    payback_years: Optional[float]
    recommended_type: Literal["VAWT", "HAWT"]
    below_cut_in: bool
    aep_kwh: float
    avg_power_w: float
    cut_in_ms: float
    capex_inr: float
    roughness_length_z0_m: float
    gust_ratio: float


app = FastAPI(
    title="Aero-Grid Wind AI API",
    description="Site viability & micro-wind techno-economic estimation API.",
    version="1.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


def _classify_viability(score: float) -> str:
    if score >= 70.0:
        return "High"
    if score >= 45.0:
        return "Medium"
    return "Low"


@lru_cache(maxsize=1)
def load_sites_df() -> pd.DataFrame:
    """Load and enrich data/site_master_dataset.csv."""
    if not DATA_PATH.exists():
        raise FileNotFoundError(f"Dataset not found at {DATA_PATH}")

    df = pd.read_csv(DATA_PATH)

    if "slope_category" in df.columns:
        df["slope_category"] = (
            df["slope_category"].astype(str).str.replace("Â°", "°", regex=False)
        )

    if "suitability_score" not in df.columns:
        wpd_min, wpd_max = df["avg_wpd_w_m2"].min(), df["avg_wpd_w_m2"].max()
        wpd_norm = (df["avg_wpd_w_m2"] - wpd_min) / (wpd_max - wpd_min + 1e-9)

        opc_min, opc_max = df["operable_hours_pct"].min(), df["operable_hours_pct"].max()
        opc_norm = (df["operable_hours_pct"] - opc_min) / (opc_max - opc_min + 1e-9)

        z0_inv = 1.0 / (df["roughness_length_z0_m"] + 0.01)
        z0_norm = (z0_inv - z0_inv.min()) / (z0_inv.max() - z0_inv.min() + 1e-9)

        df["suitability_score"] = np.round(
            (0.55 * wpd_norm + 0.30 * opc_norm + 0.15 * z0_norm) * 100.0, 2
        )

    if "viability_class" not in df.columns:
        df["viability_class"] = df["suitability_score"].apply(_classify_viability)

    return df


def log_wind_profile(v_ref: float, z_ref: float, z_hub: float, z0: float) -> float:
    """Logarithmic wind profile extrapolation using roughness length z0."""
    z0_safe = max(float(z0), 0.001)
    if z0_safe >= z_ref or z0_safe >= z_hub:
        return float(v_ref)
    denom = math.log(z_ref / z0_safe)
    if denom == 0.0:
        return float(v_ref)
    return float(v_ref) * (math.log(z_hub / z0_safe) / denom)


def _resolve_turbine_economics(rating_w: float, turbine_type: Literal["VAWT", "HAWT"]) -> tuple[float, float, float]:
    """Return (cut_in_ms, system_efficiency, capex_inr) for the requested hardware."""
    cut_in = VAWT_CUT_IN_MS if turbine_type == "VAWT" else HAWT_CUT_IN_MS
    rating_key = int(round(rating_w))
    if rating_key in RATING_SPECS:
        spec = RATING_SPECS[rating_key]
        eff = 0.20 if turbine_type == "VAWT" and rating_key == 700 else spec["efficiency"]
        return cut_in, eff, spec["capex_inr"]

    default_eff = 0.20 if turbine_type == "VAWT" else 0.28
    capex = BASELINE_CAPEX_INR if rating_w <= 700.0 else BASELINE_CAPEX_INR * (rating_w / 700.0)
    return cut_in, default_eff, round(capex, 2)


@app.get("/health")
def health_check() -> dict[str, str]:
    return {"status": "ok"}


@app.get("/api/sites")
def get_sites() -> list[dict]:
    df = load_sites_df()
    # Replace NaN/inf with None for valid JSON serialization
    clean_df = df.replace({np.nan: None})
    return clean_df.to_dict(orient="records")


@app.post("/api/estimate", response_model=EstimateResponse)
def estimate_turbine_yield(payload: EstimateRequest) -> EstimateResponse:
    df = load_sites_df()
    matches = df[df["site_id"] == payload.site_id]
    if matches.empty:
        raise HTTPException(status_code=404, detail=f"Site '{payload.site_id}' not found")

    row = matches.iloc[0]
    v_10m = float(row["avg_wind_speed_10m"])
    gust_10m = float(row["avg_gust_speed_10m"])
    z0 = float(row["roughness_length_z0_m"])
    rho = float(row["avg_air_density_kg_m3"]) if pd.notna(row.get("avg_air_density_kg_m3")) else 1.116

    v_hub = log_wind_profile(v_10m, API_REF_HEIGHT_M, payload.hub_height_m, z0)
    cut_in_ms, eff, capex_inr = _resolve_turbine_economics(
        payload.turbine_rating_w, payload.turbine_type
    )

    below_cut_in = v_hub < cut_in_ms
    if below_cut_in:
        avg_power_w = 0.0
    else:
        wpd = 0.5 * rho * (v_hub ** 3) * ENERGY_PATTERN_FACTOR
        raw_power_w = wpd * ROTOR_SWEPT_AREA_M2 * eff
        avg_power_w = min(raw_power_w, payload.turbine_rating_w)

    aep_kwh = (avg_power_w * 8760.0) / 1000.0
    daily_kwh = aep_kwh / 365.0
    annual_savings_inr = aep_kwh * TARIFF_INR_PER_KWH
    payback_years = round(capex_inr / annual_savings_inr, 2) if annual_savings_inr > 0 else None

    gust_ratio = (gust_10m / v_10m) if v_10m > 0 else 0.0
    recommended_type: Literal["VAWT", "HAWT"] = (
        "VAWT" if (z0 >= 0.3 or gust_ratio > 2.0) else "HAWT"
    )

    return EstimateResponse(
        site_id=payload.site_id,
        hub_wind_speed_ms=round(v_hub, 2),
        daily_kwh=round(daily_kwh, 3),
        annual_savings_inr=round(annual_savings_inr, 2),
        payback_years=payback_years,
        recommended_type=recommended_type,
        below_cut_in=below_cut_in,
        aep_kwh=round(aep_kwh, 2),
        avg_power_w=round(avg_power_w, 2),
        cut_in_ms=cut_in_ms,
        capex_inr=capex_inr,
        roughness_length_z0_m=round(z0, 4),
        gust_ratio=round(gust_ratio, 2),
    )
