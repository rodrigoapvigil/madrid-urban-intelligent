"""
Descarga reproducible de los datasets abiertos de datos.madrid.es (Tanda 8.0).
Guarda los CSV crudos en data/raw_ayuntamiento_tanda8/ (excluido de Git).

Uso:
    python scripts/download_ayuntamiento_tanda8.py
"""
from __future__ import annotations

import json
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT_DIR = ROOT / "data" / "raw_ayuntamiento_tanda8"
HEADERS = {"User-Agent": "Mozilla/5.0 (DMIYC Tanda 8.0 Audit)"}

DATASETS = [
    {
        "key": "panel_indicadores",
        "package_id": "300087-0-indicadores-distritos",
        "filename": "panel_indicadores_acumulado.csv",
        "url": "https://datos.madrid.es/dataset/300087-0-indicadores-distritos/resource/300087-0-indicadores-distritos-csv/download/acumulado.csv",
    },
    {
        "key": "censo_locales",
        "package_id": "200085-0-censo-locales",
        "filename": "censo_locales.csv",
        "url": "https://datos.madrid.es/dataset/200085-0-censo-locales/resource/200085-1-censo-locales/download/200085-0-censo-locales_2_20261228_063101.csv",
    },
    {
        "key": "centros_educativos",
        "package_id": "300614-0-centros-educativos",
        "filename": "centros_educativos.csv",
        "url": "https://datos.madrid.es/dataset/300614-0-centros-educativos/resource/300614-1-centros-educativos-csv/download/300614-0-centros-educativos.csv",
    },
    {
        "key": "atencion_medica",
        "package_id": "212769-0-atencion-medica",
        "filename": "atencion_medica.csv",
        "url": "https://datos.madrid.es/dataset/212769-0-atencion-medica/resource/212769-0-atencion-medica-csv/download/212769-0-atencion-medica.csv",
    },
    {
        "key": "polideportivos",
        "package_id": "200186-0-polideportivos",
        "filename": "polideportivos.csv",
        "url": "https://datos.madrid.es/dataset/200186-0-polideportivos/resource/200186-0-polideportivos-csv/download/200186-0-polideportivos.csv",
    },
    {
        "key": "instalaciones_deportivas",
        "package_id": "200215-0-instalaciones-deportivas",
        "filename": "instalaciones_deportivas.csv",
        "url": "https://datos.madrid.es/dataset/200215-0-instalaciones-deportivas/resource/200215-0-instalaciones-deportivas-csv/download/200215-0-instalaciones-deportivas.csv",
    },
    {
        "key": "bibliotecas",
        "package_id": "201747-0-bibliobuses-bibliotecas",
        "filename": "bibliotecas.csv",
        "url": "https://datos.madrid.es/dataset/201747-0-bibliobuses-bibliotecas/resource/201747-1-bibliobuses-bibliotecas-csv/download/201747-0-bibliobuses-bibliotecas.csv",
    },
    {
        "key": "centros_culturales",
        "package_id": "200304-0-centros-culturales",
        "filename": "centros_culturales.csv",
        "url": "https://datos.madrid.es/dataset/200304-0-centros-culturales/resource/200304-1-centros-culturales-csv/download/200304-1-centros-culturales.csv",
    },
    {
        "key": "zonas_verdes_distrito",
        "package_id": "300266-0-arbolado-superficie",
        "filename": "zonas_verdes_distrito_2025.csv",
        "url": "https://datos.madrid.es/dataset/300266-0-arbolado-superficie/resource/300266-33-arbolado-superficie/download/03_superficiezonasverdesdistritoscalles_2025_v2.csv",
    },
]


def resolve_latest_locales_url() -> str | None:
    try:
        req = urllib.request.Request(
            "https://datos.madrid.es/api/3/action/package_show?id=200085-0-censo-locales",
            headers=HEADERS,
        )
        res = json.loads(urllib.request.urlopen(req, timeout=20).read().decode("utf-8"))
        for r in res["result"]["resources"]:
            is_csv = str(r.get("format", "")).upper() == "CSV" or str(r.get("url", "")).lower().endswith(".csv")
            if is_csv and (
                str(r.get("name", "")).strip() == "200085-1-censo-locales"
                or str(r.get("description", "")).strip() == "Locales"
            ):
                return r["url"]
    except Exception:
        return None
    return None


def main() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    for ds in DATASETS:
        url = ds["url"]
        if ds["key"] == "censo_locales":
            latest = resolve_latest_locales_url()
            if latest:
                url = latest
        dest = OUT_DIR / ds["filename"]
        print(f"Descargando {ds['key']} -> {dest.name} ...", flush=True)
        req = urllib.request.Request(url, headers=HEADERS)
        with urllib.request.urlopen(req, timeout=120) as resp:
            data = resp.read()
        dest.write_bytes(data)
        print(f"  OK ({len(data) / (1024 * 1024):.2f} MB) | {url}", flush=True)


if __name__ == "__main__":
    main()
