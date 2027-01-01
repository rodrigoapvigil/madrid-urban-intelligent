"""
Generador reproducible de JSON estáticos del dashboard /madrid para Vercel.

Ejecución desde la raíz del repositorio:
    python scripts/generate_static_dashboard_data.py

Lee exactamente la misma fuente de datos que el backend (backend/main.py + backend/data.py)
y genera los agregados mensuales shardeados por año, perfil y mes en frontend/public/data/,
junto con manifest.json (fecha_corte_observado, fecha_inicio_proyeccion, versión y tamaños).
"""
from __future__ import annotations

import json
import math
import os
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
BACKEND_DIR = ROOT / "backend"
OUT_DIR = ROOT / "frontend" / "public" / "data"

sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(BACKEND_DIR))

import data  # noqa: E402
import main as api_main  # noqa: E402

FECHA_CORTE_OBSERVADO = "2026-11"
FECHA_INICIO_PROYECCION = "2026-12"

PROFILE_CONFIG = {
    "alquiler": {
        "op": "alquiler",
        "interest": "Alquiler",
        "categories": ["Precio", "Precio m²"],
    },
    "compra": {
        "op": "venta",
        "interest": "Compra-venta",
        "categories": ["Precio", "Precio m²"],
    },
    "venta": {
        "op": "venta",
        "interest": "Venta",
        "categories": ["Precio", "Precio m²"],
    },
    "inversion": {
        "op": "inversion",
        "interest": "Inversión",
        "categories": ["Rentabilidad"],
    },
}


def sanitize(obj: Any) -> Any:
    if isinstance(obj, float):
        if math.isnan(obj) or math.isinf(obj):
            return None
        return obj
    if isinstance(obj, dict):
        return {str(k): sanitize(v) for k, v in obj.items()}
    if isinstance(obj, (list, tuple)):
        return [sanitize(v) for v in obj]
    if hasattr(obj, "item"):
        return sanitize(obj.item())
    return obj


def write_json(path: Path, payload: Any) -> int:
    path.parent.mkdir(parents=True, exist_ok=True)
    text = json.dumps(sanitize(payload), ensure_ascii=False, separators=(",", ":"))
    path.write_text(text, encoding="utf-8")
    return path.stat().st_size


def main() -> None:
    preserve = {"context-territories.json"}
    if OUT_DIR.exists():
        for p in sorted(OUT_DIR.rglob("*"), reverse=True):
            if p.is_file() and p.name not in preserve:
                p.unlink()
    OUT_DIR.mkdir(parents=True, exist_ok=True)

    filters_payload = api_main.get_filters()
    years = [int(y) for y in filters_payload.get("years", [])]
    months_by_year = filters_payload.get("months_by_year", {})
    districts = list(filters_payload.get("districts", []))

    neighborhoods_map = {"Todos": api_main.get_neighborhoods("Todos")}
    for d in districts:
        neighborhoods_map[d] = api_main.get_neighborhoods(d)
    all_barrios = neighborhoods_map["Todos"]

    file_sizes: dict[str, int] = {}
    file_sizes["filters.json"] = write_json(
        OUT_DIR / "filters.json",
        {"filters": filters_payload, "neighborhoods": neighborhoods_map},
    )

    # Datos estáticos por zona independientes de año/mes
    connectivity: dict[str, Any] = {"Todos|Todos": api_main.get_connectivity_analysis("Todos", "Todos")}
    interest_impact: dict[str, Any] = {"Todos|Todos": api_main.get_interest_rate_impact("Todos", "Todos")}
    zone_liquidity: dict[str, Any] = {}

    for d in districts:
        connectivity[f"{d}|Todos"] = api_main.get_connectivity_analysis(d, "Todos")
        interest_impact[f"{d}|Todos"] = api_main.get_interest_rate_impact(d, "Todos")
        zone_liquidity[f"distrito|{d}"] = api_main.get_zone_liquidity(d, "distrito")

    for b in all_barrios:
        connectivity[f"Todos|{b}"] = api_main.get_connectivity_analysis("Todos", b)
        interest_impact[f"Todos|{b}"] = api_main.get_interest_rate_impact("Todos", b)
        zone_liquidity[f"barrio|{b}"] = api_main.get_zone_liquidity(b, "barrio")

    file_sizes["zones.json"] = write_json(
        OUT_DIR / "zones.json",
        {
            "connectivity": connectivity,
            "interestRateImpact": interest_impact,
            "zoneLiquidity": zone_liquidity,
        },
    )

    # Sharding por año / perfil / mes
    for year in years:
        months = months_by_year.get(str(year), list(data.MONTH_NAMES.values()))
        for profile_id, cfg in PROFILE_CONFIG.items():
            op = cfg["op"]
            interest = cfg["interest"]
            categories = cfg["categories"]

            # 1) Bundle anual del perfil (series, heatmap, liquidity, seasonal, affordability, scatter, riskReturn)
            series_map: dict[str, Any] = {
                "madrid": api_main.get_series(year=year, op=op)
            }
            for d in districts:
                series_map[f"distrito|{d}"] = api_main.get_series(year=year, op=op, zona=d, tipo_zona="distrito")
            for b in all_barrios:
                series_map[f"barrio|{b}"] = api_main.get_series(year=year, op=op, zona=b, tipo_zona="barrio")

            heatmap_map = {
                "distrito": api_main.api_heatmap(year=year, op=profile_id, level="distrito"),
                "barrio": api_main.api_heatmap(year=year, op=profile_id, level="barrio"),
            }

            liquidity_map = {}
            if profile_id == "venta":
                liquidity_map = {
                    "distrito": api_main.get_liquidity(year=year, level="distrito"),
                    "barrio": api_main.get_liquidity(year=year, level="barrio"),
                }

            seasonal_trend = api_main.api_seasonal_trend(anio=year, op=profile_id) if profile_id == "alquiler" else []
            affordability_map: dict[str, Any] = {}
            scatter_map: dict[str, Any] = {}
            risk_return_map: dict[str, Any] = {}

            for month_name in months:
                month_num = data.MONTH_IDS.get(month_name, 1)
                if profile_id == "alquiler":
                    affordability_map[month_name] = api_main.get_affordability(year=year, month=month_name, op=profile_id)
                if profile_id != "inversion":
                    for lvl in ("distrito", "barrio"):
                        scatter_map[f"{month_name}|{lvl}"] = api_main.get_scatter_opportunity(
                            year=year, month=month_name, op=op, level=lvl
                        )
                if profile_id == "inversion":
                    risk_return_map[f"{month_name}|distrito|Todos"] = api_main.get_risk_return_matrix(
                        year=year, month=month_name, level="distrito", district="Todos"
                    )
                    risk_return_map[f"{month_name}|barrio|Todos"] = api_main.get_risk_return_matrix(
                        year=year, month=month_name, level="barrio", district="Todos"
                    )
                    for d in districts:
                        risk_return_map[f"{month_name}|barrio|{d}"] = api_main.get_risk_return_matrix(
                            year=year, month=month_name, level="barrio", district=d
                        )

                # 2) Archivo mensual (kpis, map, rankings)
                kpis_map: dict[str, Any] = {
                    "Todos|Todos": api_main.get_kpis(year=year, month=month_name, op=op, district="Todos", barrio="Todos")
                }
                for d in districts:
                    kpis_map[f"{d}|Todos"] = api_main.get_kpis(year=year, month=month_name, op=op, district=d, barrio="Todos")
                for b in all_barrios:
                    kpis_map[f"Todos|{b}"] = api_main.get_kpis(year=year, month=month_name, op=op, district="Todos", barrio=b)

                map_payload = api_main.get_map(year=year, month=month_name, interest=interest)

                rankings_map: dict[str, Any] = {}
                for cat in categories:
                    rankings_map[f"distrito|{cat}|Todos"] = api_main.get_rankings(
                        year=year, month=month_name, op=op, level="distrito", category=cat, district="Todos"
                    )
                    rankings_map[f"barrio|{cat}|Todos"] = api_main.get_rankings(
                        year=year, month=month_name, op=op, level="barrio", category=cat, district="Todos"
                    )
                    for d in districts:
                        rankings_map[f"barrio|{cat}|{d}"] = api_main.get_rankings(
                            year=year, month=month_name, op=op, level="barrio", category=cat, district=d
                        )

                rel_m = f"{year}/{profile_id}/m-{month_num}.json"
                file_sizes[rel_m] = write_json(
                    OUT_DIR / rel_m,
                    {"kpis": kpis_map, "map": map_payload, "rankings": rankings_map},
                )

            rel_b = f"{year}/{profile_id}/bundle.json"
            file_sizes[rel_b] = write_json(
                OUT_DIR / rel_b,
                {
                    "series": series_map,
                    "heatmap": heatmap_map,
                    "liquidity": liquidity_map,
                    "seasonalTrend": seasonal_trend,
                    "affordability": affordability_map,
                    "scatter": scatter_map,
                    "riskReturn": risk_return_map,
                },
            )

    forecast_meta: dict[str, Any] = {}
    fm_path = ROOT / "data" / "forecast_metrics.json"
    if fm_path.exists():
        try:
            forecast_meta = json.loads(fm_path.read_text(encoding="utf-8"))
        except Exception:
            forecast_meta = {}

    total_bytes = sum(file_sizes.values())
    manifest = {
        "version": f"{FECHA_CORTE_OBSERVADO}.2",
        "schema_version": "2.0-simple-conformal",
        "generated_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "fecha_corte_observado": FECHA_CORTE_OBSERVADO,
        "fecha_inicio_proyeccion": FECHA_INICIO_PROYECCION,
        "horizonte_publicado": "2026-12..2027-05 (h=6)",
        "horizonte_alta_fiabilidad": "2026-12..2027-02 (h=3)",
        "modelo_venta": "naive_last (barrio) / drift_3m acotado h<=3 (distrito)",
        "modelo_alquiler": "naive_last (h=1) / Ridge alpha=10 B2_spatial barrio y B0_lags distrito (h=2..3)",
        "intervalo_tipo": "conformal_empirico_rodante_90_95",
        "run_id": forecast_meta.get("run_id"),
        "years": years,
        "profiles": list(PROFILE_CONFIG.keys()),
        "file_count": len(file_sizes),
        "total_bytes": total_bytes,
        "total_mb": round(total_bytes / (1024 * 1024), 2),
        "max_file_bytes": max(file_sizes.values()) if file_sizes else 0,
        "files": file_sizes,
    }
    write_json(OUT_DIR / "manifest.json", manifest)
    print(f"Generated {len(file_sizes)} files, total={total_bytes/1024:.1f} KB ({manifest['total_mb']} MB), max_file={manifest['max_file_bytes']/1024:.1f} KB")


if __name__ == "__main__":
    main()
