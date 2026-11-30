# Aero-Grid Wind AI — System Architecture

Aero-Grid is a full-stack micro-wind turbine siting, techno-economic estimation, and real-time telemetry platform designed for low-wind, high-roughness rural and semi-urban environments.

## End-to-End Architecture Flowchart

```mermaid
flowchart LR
    classDef ingestion fill:#0f172a,stroke:#38bdf8,stroke-width:2px,color:#f8fafc
    classDef pipeline fill:#0f172a,stroke:#a78bfa,stroke-width:2px,color:#f8fafc
    classDef physics fill:#0f172a,stroke:#f59e0b,stroke-width:2px,color:#f8fafc
    classDef api fill:#0f172a,stroke:#10b981,stroke-width:2px,color:#f8fafc
    classDef web fill:#064e3b,stroke:#34d399,stroke-width:2px,color:#ecfdf5
    classDef iot fill:#1e1b4b,stroke:#818cf8,stroke-width:2px,color:#e0e7ff

    subgraph S1["1. Data Ingestion"]
        direction TB
        W["fetch_weather_data.py\nOpen-Meteo & ERA5 Reanalysis"]:::ingestion
        SP["fetch_spatial_data.py\nOpenStreetMap & Open-Elevation"]:::ingestion
    end

    subgraph S2["2. Spatial-Weather Pipeline"]
        direction TB
        M["merge_spatial_weather.py"]:::pipeline
        CSV[("data/site_master_dataset.csv")]:::pipeline
        M --> CSV
    end

    subgraph S3["3. Physics & CAD Validation"]
        direction TB
        EV["evaluate_vawt_sites.py\nVAWT Physics & Payback Model"]:::physics
        CAD["Design/micro-wind.SLDPRT\nSolidWorks CAD & Rotor Specs"]:::physics
    end

    subgraph S4["4. REST API & Web Dashboard"]
        direction TB
        API["api/main.py\nFastAPI Backend"]:::api
        WEB["web/ on Vercel\nNext.js App Router + React-Leaflet"]:::web
        API -->|"GET /api/sites & POST /api/estimate"| WEB
    end

    subgraph S5["5. Phase 2 IoT Telemetry Loop"]
        direction TB
        MCU["Anemometer + MCU\nEdge Sensor Node"]:::iot
        PG[("Supabase Postgres\ntelemetry_readings")]:::iot
        RT["Supabase Realtime\npostgres_changes"]:::iot
        MCU -->|"HTTPS / MQTT Insert"| PG
        PG -->|"WAL Replication"| RT
    end

    W --> M
    SP --> M
    CSV --> EV
    CSV --> API
    CAD -.->|"Cut-In & Swept Area Specs"| EV
    EV -.->|"Aligned Economics & Shear Law"| API
    WEB -.->|"Site Deployment"| MCU
    RT -->|"Live Wind & Power Stream"| WEB
```

## Stage Breakdown

| Stage | Component / Artifact | Responsibility |
| :--- | :--- | :--- |
| **1. Data Ingestion** | [fetch_weather_data.py](file:///D:/EPICS/aero-grid-wind-ai/fetch_weather_data.py), [fetch_spatial_data.py](file:///D:/EPICS/aero-grid-wind-ai/fetch_spatial_data.py) | Pulls multi-year hourly wind speed, gust, temperature, and air-density series alongside terrain elevation, slope, land cover, and surface roughness (`z0`). |
| **2. Data Pipeline** | [merge_spatial_weather.py](file:///D:/EPICS/aero-grid-wind-ai/merge_spatial_weather.py) -> `data/site_master_dataset.csv` | Joins spatial terrain attributes with aggregated weather metrics into the master site dataset. |
| **3. Physics & CAD Validation** | [evaluate_vawt_sites.py](file:///D:/EPICS/aero-grid-wind-ai/evaluate_vawt_sites.py), `Design/micro-wind.SLDPRT` | Validates 500W-700W Helical VAWT aerodynamics (`1.8 m/s` cut-in vs `4.0 m/s` HAWT), Rayleigh wind power density, and INR payback (`₹15,000` baseline capex, `₹8/kWh` tariff). |
| **4. FastAPI & Next.js UI** | `api/main.py`, `web/` (Vercel) | Exposes `/api/sites` and `/api/estimate` over CORS-enabled JSON, consumed by a dark industrial Next.js + React-Leaflet dashboard. |
| **5. Phase 2 IoT Loop** | Anemometer + MCU -> Supabase Postgres -> Supabase Realtime -> `web/` | Streams live field wind speed, rotor RPM, and power output via `telemetry_readings` `INSERT` events directly into the dashboard's `LiveTelemetryCard`. |
