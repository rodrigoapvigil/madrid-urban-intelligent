"""
Generador de contexto territorial estático para fichas SEO (Tanda 8.1).

Lee los CSV crudos de data/raw_ayuntamiento_tanda8/ (descargados con
scripts/download_ayuntamiento_tanda8.py) y genera:
    frontend/public/data/context-territories.json

Uso:
    python scripts/generate_static_context_data.py
"""
from __future__ import annotations

import csv
import json
import re
import unicodedata
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
RAW_DIR = ROOT / "data" / "raw_ayuntamiento_tanda8"
TERRITORIES_PATH = ROOT / "frontend" / "lib" / "madrid-seo-territories.json"
GEOJSON_PATH = ROOT / "frontend" / "public" / "barrios_polygons.geojson"
OUT_PATH = ROOT / "frontend" / "public" / "data" / "context-territories.json"

BARRIO_ALIASES = {
    "valderrivas": "valderribas",
    "valderribas": "valderrivas",
    "palos de moguer": "palos de la frontera",
    "san andres": "villaverde alto casco historico de villaverde",
    "villaverde alto c h": "villaverde alto casco historico de villaverde",
    "casco h vallecas": "casco historico de vallecas",
    "casco historico vallecas": "casco historico de vallecas",
    "casco h vicalvaro": "casco historico de vicalvaro",
    "casco historico vicalvaro": "casco historico de vicalvaro",
    "casco historico": "casco historico de vicalvaro",
    "ambroz": "casco historico de vicalvaro",
    "casco h barajas": "casco historico de barajas",
    "el pilar": "pilar",
    "concepcion": "la concepcion",
    "las aguilas": "aguilas",
    "pena grande": "penagrande",
    "los angeles": "angeles",
    "peseta": "buenavista",
}

PANEL_TARGETS = {
    "habitantes": "Número habitantes",
    "densidad_hab_ha": "Población densidad (hab./ha.)",
    "edad_media": "Edad media de la población",
    "pob_65_plus": "Población de 65 años y más",
    "pob_0_14": "Población de 0 a 14 años",
    "tamano_hogar": "Tamaño medio del hogar",
    "renta_media_hogar": "Renta neta media anual de los hogares (Urban Audit)",
    "tasa_paro": "Tasa absoluta de paro registrado (febrero)",
}

EQUIPMENT_FILES = [
    ("educativos", "centros_educativos.csv"),
    ("salud", "atencion_medica.csv"),
    ("polideportivos", "polideportivos.csv"),
    ("instalaciones_deportivas", "instalaciones_deportivas.csv"),
    ("bibliotecas", "bibliotecas.csv"),
    ("culturales", "centros_culturales.csv"),
]


def norm_banco(value: str) -> str:
    cleaned = re.sub(r"^\d+\.\s*", "", (value or "").strip())
    return norm(cleaned)


def norm(value: str) -> str:
    nfkd = unicodedata.normalize("NFKD", (value or "").strip().lower())
    cleaned = "".join(ch for ch in nfkd if not unicodedata.combining(ch))
    return re.sub(r"[\s,\-\.]+", " ", cleaned).strip()


def parse_es_float(raw: str) -> float | None:
    s = (raw or "").strip()
    if not s or s in ("-", "—", "..", "N/D", "n.d."):
        return None
    if "," in s and "." in s:
        s = s.replace(".", "").replace(",", ".")
    elif "," in s:
        s = s.replace(",", ".")
    elif re.match(r"^\d{1,3}(\.\d{3})+$", s):
        s = s.replace(".", "")
    try:
        return float(s)
    except ValueError:
        return None


def open_csv_rows(path: Path) -> list[dict[str, str]]:
    for enc in ("utf-8-sig", "cp1252", "latin-1"):
        try:
            with path.open("r", encoding=enc, newline="") as f:
                sample = f.read(4096)
                f.seek(0)
                delim = ";" if sample.count(";") >= sample.count(",") else ","
                return list(csv.DictReader(f, delimiter=delim))
        except UnicodeDecodeError:
            continue
    raise RuntimeError(f"No se pudo decodificar {path}")


def point_in_ring(lon: float, lat: float, ring: list[list[float]]) -> bool:
    inside = False
    n = len(ring)
    if n < 3:
        return False
    j = n - 1
    for i in range(n):
        xi, yi = ring[i][0], ring[i][1]
        xj, yj = ring[j][0], ring[j][1]
        intersects = ((yi > lat) != (yj > lat)) and (
            lon < (xj - xi) * (lat - yi) / ((yj - yi) or 1e-12) + xi
        )
        if intersects:
            inside = not inside
        j = i
    return inside


def load_geojson_polygons() -> list[tuple[int, list[list[list[float]]]]]:
    gj = json.loads(GEOJSON_PATH.read_text(encoding="utf-8"))
    polys: list[tuple[int, list[list[list[float]]]]] = []
    for feat in gj.get("features", []):
        props = feat.get("properties") or {}
        cod = int(props["COD_BAR"])
        geom = feat.get("geometry") or {}
        gtype = geom.get("type")
        coords = geom.get("coordinates") or []
        if gtype == "Polygon":
            polys.append((cod, [coords[0]]))
        elif gtype == "MultiPolygon":
            polys.append((cod, [poly[0] for poly in coords if poly]))
    return polys


def find_barrio_by_point(lon: float, lat: float, polys: list[tuple[int, list[list[list[float]]]]]) -> int | None:
    for cod, rings in polys:
        for ring in rings:
            if point_in_ring(lon, lat, ring):
                return cod
    return None


def main() -> None:
    territories = json.loads(TERRITORIES_PATH.read_text(encoding="utf-8"))
    distritos_by_cod = {int(d["cod_distrito"]): d for d in territories["distritos"]}
    barrios_by_cod = {int(b["cod_barrio"]): b for b in territories["barrios"]}
    dist_by_norm = {norm(d["nombre"]): d for d in territories["distritos"]}
    barrio_by_norm = {norm(b["nombre"]): b for b in territories["barrios"]}
    for alias, target in BARRIO_ALIASES.items():
        if target in barrio_by_norm and alias not in barrio_by_norm:
            barrio_by_norm[alias] = barrio_by_norm[target]

    polys = load_geojson_polygons()

    # 1. PANEL DE INDICADORES
    panel_rows = open_csv_rows(RAW_DIR / "panel_indicadores_acumulado.csv")
    ind_to_key = {v: k for k, v in PANEL_TARGETS.items()}
    panel_barrio: dict[int, dict[str, tuple[int, float]]] = defaultdict(dict)
    panel_distrito: dict[int, dict[str, tuple[int, float]]] = defaultdict(dict)
    panel_madrid: dict[str, tuple[int, float]] = {}

    for r in panel_rows:
        ind_full = (r.get("indicador_completo") or "").strip()
        key = ind_to_key.get(ind_full)
        if not key:
            continue
        yr_raw = (r.get("año") or "").strip()
        if not yr_raw.isdigit():
            continue
        yr = int(yr_raw)
        val = parse_es_float(r.get("valor_indicador") or "")
        if val is None:
            continue

        cb = (r.get("cod_barrio") or "").strip()
        bn = (r.get("barrio") or "").strip()
        cd = (r.get("cod_distrito") or "").strip()
        dn = (r.get("distrito") or "").strip()

        if bn or (cb and cb not in ("0", "000")):
            b_obj = barrios_by_cod.get(int(cb)) if cb.isdigit() else None
            if not b_obj:
                b_obj = barrio_by_norm.get(norm(bn))
            if b_obj:
                cod = int(b_obj["cod_barrio"])
                prev = panel_barrio[cod].get(key)
                if prev is None or yr >= prev[0]:
                    panel_barrio[cod][key] = (yr, val)
        elif dn or (cd and cd not in ("0", "000")):
            d_obj = distritos_by_cod.get(int(cd)) if cd.isdigit() else None
            if not d_obj:
                d_obj = dist_by_norm.get(norm(dn))
            if d_obj:
                cod = int(d_obj["cod_distrito"])
                prev = panel_distrito[cod].get(key)
                if prev is None or yr >= prev[0]:
                    panel_distrito[cod][key] = (yr, val)
        else:
            prev = panel_madrid.get(key)
            if prev is None or yr >= prev[0]:
                panel_madrid[key] = (yr, val)

    def format_panel_block(raw_map: dict[str, tuple[int, float]]) -> dict[str, Any]:
        hab_entry = raw_map.get("habitantes")
        hab_val = hab_entry[1] if hab_entry else None
        p65_entry = raw_map.get("pob_65_plus")
        p014_entry = raw_map.get("pob_0_14")
        out: dict[str, Any] = {}
        for k in ("habitantes", "densidad_hab_ha", "edad_media", "tamano_hogar", "renta_media_hogar", "tasa_paro"):
            if k in raw_map:
                yr, v = raw_map[k]
                decimals = 0 if k in ("habitantes", "renta_media_hogar") else 2 if k in ("edad_media", "tasa_paro") else 1
                out[k] = {"valor": round(v, decimals) if decimals else int(round(v)), "anio": yr}
        if hab_val and hab_val > 0 and p65_entry:
            out["pct_65_plus"] = {"valor": round((p65_entry[1] / hab_val) * 100, 1), "anio": p65_entry[0]}
        if hab_val and hab_val > 0 and p014_entry:
            out["pct_menores_15"] = {"valor": round((p014_entry[1] / hab_val) * 100, 1), "anio": p014_entry[0]}
        return out

    # 2. CENSO DE LOCALES (por nombre + alias, NUNCA por id_barrio_local)
    locales_barrio: dict[int, dict[str, int]] = defaultdict(lambda: {"abiertos": 0, "cerrados": 0, "total": 0})
    locales_distrito: dict[int, dict[str, int]] = defaultdict(lambda: {"abiertos": 0, "cerrados": 0, "total": 0})
    locales_madrid = {"abiertos": 0, "cerrados": 0, "total": 0}

    with (RAW_DIR / "censo_locales.csv").open("r", encoding="utf-8-sig", newline="") as f:
        for r in csv.DictReader(f, delimiter=";"):
            bn = (r.get("desc_barrio_local") or "").strip()
            b_obj = barrio_by_norm.get(norm(bn))
            if not b_obj:
                continue
            cod_b = int(b_obj["cod_barrio"])
            cod_d = int(b_obj["cod_distrito"])
            sit = (r.get("desc_situacion_local") or "").strip()

            locales_barrio[cod_b]["total"] += 1
            locales_distrito[cod_d]["total"] += 1
            locales_madrid["total"] += 1
            if sit == "Abierto":
                locales_barrio[cod_b]["abiertos"] += 1
                locales_distrito[cod_d]["abiertos"] += 1
                locales_madrid["abiertos"] += 1
            elif sit == "Cerrado":
                locales_barrio[cod_b]["cerrados"] += 1
                locales_distrito[cod_d]["cerrados"] += 1
                locales_madrid["cerrados"] += 1

    def format_locales_block(counts: dict[str, int], hab: float | None) -> dict[str, Any]:
        ab = counts["abiertos"]
        ce = counts["cerrados"]
        denom = ab + ce
        return {
            "abiertos": ab,
            "cerrados": ce,
            "abiertos_por_1000_hab": round((ab / hab) * 1000, 1) if hab and hab > 0 else None,
            "pct_cerrados": round((ce / denom) * 100, 1) if denom > 0 else None,
            "fecha": "2026-12-28",
        }

    # 3. EQUIPAMIENTOS (6 directorios, BARRIO + alias + fallback GeoJSON punto-en-polígono)
    equip_barrio: dict[int, dict[str, dict[str, Any]]] = defaultdict(
        lambda: {k: {"count": 0, "ejemplos": []} for k, _ in EQUIPMENT_FILES}
    )
    equip_distrito: dict[int, dict[str, int]] = defaultdict(
        lambda: {k: 0 for k, _ in EQUIPMENT_FILES}
    )
    equip_madrid: dict[str, int] = {k: 0 for k, _ in EQUIPMENT_FILES}
    geo_fallback_used = 0

    for eq_key, filename in EQUIPMENT_FILES:
        rows = open_csv_rows(RAW_DIR / filename)
        for r in rows:
            bn = (r.get("BARRIO") or "").strip()
            b_obj = barrio_by_norm.get(norm(bn))
            if not b_obj:
                lat = parse_es_float(r.get("LATITUD") or "")
                lon = parse_es_float(r.get("LONGITUD") or "")
                if lat is not None and lon is not None:
                    matched_cod = find_barrio_by_point(lon, lat, polys)
                    if matched_cod and matched_cod in barrios_by_cod:
                        b_obj = barrios_by_cod[matched_cod]
                        geo_fallback_used += 1
            if not b_obj:
                continue
            cod_b = int(b_obj["cod_barrio"])
            cod_d = int(b_obj["cod_distrito"])
            nombre = (r.get("NOMBRE") or "").strip()
            bucket = equip_barrio[cod_b][eq_key]
            bucket["count"] += 1
            if nombre and len(bucket["ejemplos"]) < 5 and nombre not in bucket["ejemplos"]:
                bucket["ejemplos"].append(nombre)
            equip_distrito[cod_d][eq_key] += 1
            equip_madrid[eq_key] += 1

    # 4. ZONAS VERDES POR DISTRITO (2025)
    zv_distrito: dict[int, dict[str, Any]] = {}
    zv_total_m2 = 0.0
    for r in open_csv_rows(RAW_DIR / "zonas_verdes_distrito_2025.csv"):
        cd = (r.get("Nº Distrito") or "").strip()
        dn = (r.get("DISTRITO") or "").strip()
        if not cd and not dn:
            continue
        d_obj = distritos_by_cod.get(int(cd)) if cd.isdigit() else dist_by_norm.get(norm(dn))
        if not d_obj:
            continue
        cod_d = int(d_obj["cod_distrito"])
        m2 = parse_es_float(r.get("m2 de ZONAS VERDES Y PARQUES en distrito") or "")
        ha = parse_es_float(r.get("ha de ZONAS VERDES Y PARQUES en distrito ") or r.get("ha de ZONAS VERDES Y PARQUES en distrito") or "")
        if m2 is None:
            continue
        zv_total_m2 += m2
        hab_d = panel_distrito[cod_d].get("habitantes", (0, None))[1]
        zv_distrito[cod_d] = {
            "m2_total": round(m2, 1),
            "ha_total": round(ha, 2) if ha is not None else round(m2 / 10000, 2),
            "m2_por_hab": round(m2 / hab_d, 1) if hab_d and hab_d > 0 else None,
            "anio": 2025,
        }

    hab_madrid = panel_madrid.get("habitantes", (0, None))[1]
    zv_madrid_m2_hab = round(zv_total_m2 / hab_madrid, 1) if hab_madrid and hab_madrid > 0 else None

    # 5. ESTADÍSTICA REGISTRAL INMOBILIARIA (Colegio de Registradores vía Banco de Datos, anual)
    reg_precio_b: dict[int, tuple[int, float]] = {}
    reg_precio_d: dict[int, tuple[int, float]] = {}
    reg_precio_m: tuple[int, float] | None = None

    def resolve_reg_target(dist_raw: str, bar_raw: str) -> tuple[str, int | None]:
        if bar_raw == "Ciudad de Madrid":
            return ("madrid", None)
        if bar_raw.lower() == "total" or norm_banco(bar_raw) == norm_banco(dist_raw):
            d_obj = dist_by_norm.get(norm_banco(dist_raw))
            return ("distrito", int(d_obj["cod_distrito"])) if d_obj else ("unknown", None)
        b_obj = barrio_by_norm.get(norm_banco(bar_raw))
        return ("barrio", int(b_obj["cod_barrio"])) if b_obj else ("unknown", None)

    for r in open_csv_rows(RAW_DIR / "registral_precio_m2_4_2_1_6.csv"):
        yr_raw = (r.get("Año") or "").strip()
        val = parse_es_float(r.get("Total") or "")
        if not yr_raw.isdigit() or val is None or val <= 0:
            continue
        yr = int(yr_raw)
        kind, cod = resolve_reg_target(r.get("Distrito") or "", r.get("Barrio") or "")
        if kind == "madrid":
            if reg_precio_m is None or yr >= reg_precio_m[0]:
                reg_precio_m = (yr, val)
        elif kind == "distrito" and cod is not None:
            prev = reg_precio_d.get(cod)
            if prev is None or yr >= prev[0]:
                reg_precio_d[cod] = (yr, val)
        elif kind == "barrio" and cod is not None:
            prev = reg_precio_b.get(cod)
            if prev is None or yr >= prev[0]:
                reg_precio_b[cod] = (yr, val)

    reg_tx_b: dict[int, tuple[int, int]] = {}
    reg_tx_d: dict[int, tuple[int, int]] = {}
    reg_tx_m: tuple[int, int] | None = None
    for r in open_csv_rows(RAW_DIR / "registral_transacciones_4_2_1_1.csv"):
        yr_raw = (r.get("Año") or "").strip()
        val = parse_es_float(r.get("Total") or "")
        if not yr_raw.isdigit() or val is None:
            continue
        yr, ival = int(yr_raw), int(round(val))
        kind, cod = resolve_reg_target(r.get("Distrito") or "", r.get("Barrio") or "")
        if kind == "madrid":
            if reg_tx_m is None or yr >= reg_tx_m[0]:
                reg_tx_m = (yr, ival)
        elif kind == "distrito" and cod is not None:
            prev = reg_tx_d.get(cod)
            if prev is None or yr >= prev[0]:
                reg_tx_d[cod] = (yr, ival)
        elif kind == "barrio" and cod is not None:
            prev = reg_tx_b.get(cod)
            if prev is None or yr >= prev[0]:
                reg_tx_b[cod] = (yr, ival)

    # Superficie construida (último año disponible por territorio -> tramo modal excluyendo Total)
    sup_raw_b: dict[int, dict[int, dict[str, float]]] = defaultdict(lambda: defaultdict(dict))
    sup_raw_d: dict[int, dict[int, dict[str, float]]] = defaultdict(lambda: defaultdict(dict))
    sup_raw_m: dict[int, dict[str, float]] = defaultdict(dict)
    for r in open_csv_rows(RAW_DIR / "registral_superficie_4_2_1_2.csv"):
        yr_raw = (r.get("Año") or "").strip()
        tramo = (r.get("Superficie construida") or "").strip()
        val = parse_es_float(r.get("Total") or "")
        if not yr_raw.isdigit() or not tramo or val is None:
            continue
        yr = int(yr_raw)
        kind, cod = resolve_reg_target(r.get("Distrito") or "", r.get("Barrio") or "")
        if kind == "madrid":
            sup_raw_m[yr][tramo] = val
        elif kind == "distrito" and cod is not None:
            sup_raw_d[cod][yr][tramo] = val
        elif kind == "barrio" and cod is not None:
            sup_raw_b[cod][yr][tramo] = val

    def extract_modal_surface(by_year: dict[int, dict[str, float]]) -> tuple[int, str, float] | None:
        if not by_year:
            return None
        yr = max(by_year.keys())
        buckets = by_year[yr]
        total = buckets.get("Total") or sum(v for k, v in buckets.items() if k != "Total")
        non_total = [(k, v) for k, v in buckets.items() if k != "Total"]
        if not non_total or not total:
            return None
        best_tramo, best_val = max(non_total, key=lambda kv: kv[1])
        return (yr, best_tramo.replace("m2", "m²"), round((best_val / total) * 100, 1))

    # Hipoteca media, interés y cuota mensual
    hip_raw_b: dict[int, dict[int, dict[str, float]]] = defaultdict(lambda: defaultdict(dict))
    hip_raw_d: dict[int, dict[int, dict[str, float]]] = defaultdict(lambda: defaultdict(dict))
    hip_raw_m: dict[int, dict[str, float]] = defaultdict(dict)
    for r in open_csv_rows(RAW_DIR / "registral_hipoteca_4_2_1_15.csv"):
        yr_raw = (r.get("Año") or "").strip()
        feat = (r.get("Características de la hipoteca") or "").strip()
        val = parse_es_float(r.get("Total") or "")
        if not yr_raw.isdigit() or not feat or val is None:
            continue
        yr = int(yr_raw)
        kind, cod = resolve_reg_target(r.get("Distrito") or "", r.get("Barrio") or "")
        if kind == "madrid":
            hip_raw_m[yr][feat] = val
        elif kind == "distrito" and cod is not None:
            hip_raw_d[cod][yr][feat] = val
        elif kind == "barrio" and cod is not None:
            hip_raw_b[cod][yr][feat] = val

    def format_registral_block(
        precio_entry: tuple[int, float] | None,
        tx_entry: tuple[int, int] | None,
        sup_by_year: dict[int, dict[str, float]],
        hip_by_year: dict[int, dict[str, float]],
    ) -> dict[str, Any]:
        sup_info = extract_modal_surface(sup_by_year)
        hip_yr = max(hip_by_year.keys()) if hip_by_year else None
        hip_map = hip_by_year.get(hip_yr, {}) if hip_yr else {}
        hip_imp = next((v for k, v in hip_map.items() if "Importe medio" in k), None)
        hip_tipo = next((v for k, v in hip_map.items() if "Tipo de inter" in k), None)
        hip_cuota = next((v for k, v in hip_map.items() if "plazo contratado" in k), None)
        return {
            "precio_declarado_m2": round(precio_entry[1], 2) if precio_entry else None,
            "anio_precio": precio_entry[0] if precio_entry else None,
            "transacciones": tx_entry[1] if tx_entry else None,
            "anio_transacciones": tx_entry[0] if tx_entry else None,
            "tramo_superficie_tipico": sup_info[1] if sup_info else None,
            "pct_tramo_superficie": sup_info[2] if sup_info else None,
            "hipoteca_media": int(round(hip_imp)) if hip_imp is not None else None,
            "tipo_interes_pct": round(hip_tipo, 2) if hip_tipo is not None else None,
            "cuota_mensual_plazo": int(round(hip_cuota)) if hip_cuota is not None else None,
            "anio_hipoteca": hip_yr,
        }

    # Construir JSON final indexado por slug
    out_barrios: dict[str, Any] = {}
    for b in territories["barrios"]:
        cod_b = int(b["cod_barrio"])
        cod_d = int(b["cod_distrito"])
        hab_b = panel_barrio[cod_b].get("habitantes", (0, None))[1]
        out_barrios[b["slug"]] = {
            "cod_barrio": cod_b,
            "nombre": b["nombre"],
            "distrito": b["distrito"],
            "distrito_slug": b["distrito_slug"],
            "panel": format_panel_block(panel_barrio[cod_b]),
            "locales": format_locales_block(locales_barrio[cod_b], hab_b),
            "equipamientos": equip_barrio[cod_b],
            "equipamientos_distrito": equip_distrito[cod_d],
            "zonas_verdes_distrito": zv_distrito.get(cod_d),
            "registral": format_registral_block(
                reg_precio_b.get(cod_b),
                reg_tx_b.get(cod_b),
                sup_raw_b[cod_b],
                hip_raw_b[cod_b],
            ),
            "registral_distrito": format_registral_block(
                reg_precio_d.get(cod_d),
                reg_tx_d.get(cod_d),
                sup_raw_d[cod_d],
                hip_raw_d[cod_d],
            ),
        }

    out_distritos: dict[str, Any] = {}
    for d in territories["distritos"]:
        cod_d = int(d["cod_distrito"])
        hab_d = panel_distrito[cod_d].get("habitantes", (0, None))[1]
        out_distritos[d["slug"]] = {
            "cod_distrito": cod_d,
            "nombre": d["nombre"],
            "panel": format_panel_block(panel_distrito[cod_d]),
            "locales": format_locales_block(locales_distrito[cod_d], hab_d),
            "equipamientos": equip_distrito[cod_d],
            "zonas_verdes": zv_distrito.get(cod_d),
            "registral": format_registral_block(
                reg_precio_d.get(cod_d),
                reg_tx_d.get(cod_d),
                sup_raw_d[cod_d],
                hip_raw_d[cod_d],
            ),
        }

    payload = {
        "generated_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "fuentes": {
            "panel": "Ayuntamiento de Madrid · Panel de indicadores de distritos y barrios (act. 20/10/2026)",
            "locales": "Ayuntamiento de Madrid · Censo de locales (act. 28/12/2026; criterio abierto: desc_situacion_local = 'Abierto')",
            "equipamientos": "Ayuntamiento de Madrid · Directorios de equipamientos (act. 27/12/2026)",
            "zonas_verdes": "Ayuntamiento de Madrid · Superficie de parques y zonas verdes por distrito (2025, act. 25/03/2026)",
            "registral": "Colegio de Registradores vía Banco de Datos del Ayuntamiento de Madrid (series 4.2.1.6, 4.2.1.1, 4.2.1.2 y 4.2.1.15; último año 2025)",
        },
        "madrid": {
            "panel": format_panel_block(panel_madrid),
            "locales": format_locales_block(locales_madrid, hab_madrid),
            "equipamientos": equip_madrid,
            "zonas_verdes": {
                "m2_total": round(zv_total_m2, 1),
                "m2_por_hab": zv_madrid_m2_hab,
                "anio": 2025,
            },
            "registral": format_registral_block(
                reg_precio_m,
                reg_tx_m,
                sup_raw_m,
                hip_raw_m,
            ),
        },
        "distritos": out_distritos,
        "barrios": out_barrios,
    }

    OUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    text = json.dumps(payload, ensure_ascii=False, separators=(",", ":"))
    OUT_PATH.write_text(text, encoding="utf-8")
    print(f"OK {OUT_PATH.relative_to(ROOT)}: {OUT_PATH.stat().st_size / 1024:.1f} KB")
    print(f"Barrios: {len(out_barrios)} | Distritos: {len(out_distritos)} | Geo fallback equipamientos: {geo_fallback_used}")
    print("Ejemplo Aluche:", json.dumps(out_barrios["aluche"], ensure_ascii=False))
    print("Ejemplo Atalaya:", json.dumps(out_barrios["atalaya"], ensure_ascii=False))


if __name__ == "__main__":
    main()
