"""
Envío mensual de alertas por zona de DMIYC usando la API transaccional de Brevo.

Modo por defecto: dry-run (no envía correos ni llama al endpoint transaccional).
Para enviar de verdad (respetando el límite gratuito de 300/día):
    python scripts/send_monthly_alerts.py --send

Variables de entorno necesarias:
    BREVO_API_KEY              Clave API v3 de Brevo (obligatoria en modo real)
    BREVO_LIST_ID              ID de lista en Brevo (por defecto: 3)
    BREVO_MONTHLY_TEMPLATE_ID  ID de plantilla transaccional (por defecto: 2)
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import sys
import unicodedata
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
DATA_DIR = ROOT / "frontend" / "public" / "data"
TERRITORIES_PATH = ROOT / "frontend" / "lib" / "madrid-seo-territories.json"
SENT_LOG_PATH = ROOT / "scripts" / ".sent_alerts_log.json"

BREVO_API_BASE = "https://api.brevo.com/v3"
ZONE_KPI_ALIASES = {
    "valderrivas": "valderribas",
    "villaverde alto casco historico de villaverde": "villaverde alto casco historico de villaverde",
}
MESES_ES = {
    1: "enero",
    2: "febrero",
    3: "marzo",
    4: "abril",
    5: "mayo",
    6: "junio",
    7: "julio",
    8: "agosto",
    9: "septiembre",
    10: "octubre",
    11: "noviembre",
    12: "diciembre",
}


def normalize_text(value: str) -> str:
    nfkd = unicodedata.normalize("NFKD", (value or "").strip().lower())
    cleaned = "".join(ch for ch in nfkd if not unicodedata.combining(ch))
    return re.sub(r"[\s,\-]+", " ", cleaned).strip()


def mask_email(email: str) -> str:
    if "@" not in email:
        return "***"
    local, domain = email.split("@", 1)
    prefix = local[:2] if len(local) > 2 else local[:1]
    return f"{prefix}***@{domain}"


def format_es_number(val: float, decimals: int = 0) -> str:
    rounded = round(val) if decimals == 0 else round(val, decimals)
    if decimals == 0:
        int_part = str(int(rounded))
        dec_part = ""
    else:
        raw = f"{rounded:.{decimals}f}".rstrip("0").rstrip(".")
        if "." in raw:
            int_part, dec_part = raw.split(".", 1)
        else:
            int_part, dec_part = raw, ""
    with_dots = ""
    for idx, ch in enumerate(reversed(int_part)):
        if idx > 0 and idx % 3 == 0:
            with_dots = "." + with_dots
        with_dots = ch + with_dots
    return f"{with_dots},{dec_part}" if dec_part else with_dots


def format_es_pct(val: float | None) -> str | None:
    if val is None:
        return None
    rounded = round(float(val), 1)
    sign = "+" if rounded > 0 else "−" if rounded < 0 else ""
    num = f"{abs(rounded):.1f}".replace(".", ",")
    return f"{sign}{num} %"


def build_detail(kpi: dict[str, Any] | None, decimals: int) -> tuple[str | None, str]:
    if not kpi or kpi.get("precio_m2") is None or float(kpi["precio_m2"]) <= 0:
        return None, "sin muestra suficiente este mes"
    precio_txt = format_es_number(float(kpi["precio_m2"]), decimals)
    v_mes = format_es_pct(kpi.get("variacion_mensual"))
    v_anual = format_es_pct(kpi.get("variacion_anual"))
    var_parts: list[str] = []
    if v_mes is not None:
        var_parts.append(f"{v_mes} este mes")
    if v_anual is not None:
        var_parts.append(f"{v_anual} en un año")
    if var_parts:
        return precio_txt, f"{precio_txt} €/m² ({', '.join(var_parts)})"
    return precio_txt, f"{precio_txt} €/m²"


def make_sent_key(period_iso: str, email: str) -> str:
    raw = f"{period_iso}|{email.strip().lower()}".encode("utf-8")
    return hashlib.sha256(raw).hexdigest()


def load_sent_log() -> dict[str, list[str]]:
    if not SENT_LOG_PATH.exists():
        return {}
    try:
        data = json.loads(SENT_LOG_PATH.read_text(encoding="utf-8"))
        return data if isinstance(data, dict) else {}
    except Exception:
        return {}


def save_sent_log(log_data: dict[str, list[str]]) -> None:
    SENT_LOG_PATH.write_text(
        json.dumps(log_data, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )


def brevo_request(
    method: str,
    path: str,
    api_key: str,
    payload: dict[str, Any] | None = None,
) -> dict[str, Any]:
    url = f"{BREVO_API_BASE}{path}"
    data = json.dumps(payload).encode("utf-8") if payload is not None else None
    headers = {
        "api-key": api_key,
        "Accept": "application/json",
    }
    if data is not None:
        headers["Content-Type"] = "application/json"
    req = urllib.request.Request(url, data=data, headers=headers, method=method)
    with urllib.request.urlopen(req, timeout=30) as resp:
        raw = resp.read().decode("utf-8")
        return json.loads(raw) if raw else {}


def fetch_list_contacts(list_id: int, api_key: str) -> list[dict[str, Any]]:
    contacts: list[dict[str, Any]] = []
    offset = 0
    limit = 500
    while True:
        res = brevo_request(
            "GET",
            f"/contacts/lists/{list_id}/contacts?limit={limit}&offset={offset}",
            api_key,
        )
        batch = res.get("contacts", [])
        contacts.extend(batch)
        if len(batch) < limit:
            break
        offset += limit
    return contacts


def index_kpis(kpis: dict[str, Any]) -> tuple[dict[str, Any], dict[str, Any]]:
    dist_map: dict[str, Any] = {}
    barrio_map: dict[str, Any] = {}
    for key, val in kpis.items():
        if "|" not in key:
            continue
        dist, barrio = key.split("|", 1)
        if barrio == "Todos" and dist != "Todos":
            dist_map[normalize_text(dist)] = val
        elif barrio != "Todos":
            barrio_map[normalize_text(barrio)] = val
    return dist_map, barrio_map


def load_static_month(period_iso: str) -> tuple[str, tuple[dict[str, Any], dict[str, Any]], tuple[dict[str, Any], dict[str, Any]]]:
    year_str, month_str = period_iso.split("-", 1)
    month_num = int(month_str)
    mes_label = f"{MESES_ES[month_num]} {year_str}"
    venta_path = DATA_DIR / year_str / "venta" / f"m-{month_num}.json"
    alquiler_path = DATA_DIR / year_str / "alquiler" / f"m-{month_num}.json"
    venta_kpis = json.loads(venta_path.read_text(encoding="utf-8")).get("kpis", {})
    alquiler_kpis = json.loads(alquiler_path.read_text(encoding="utf-8")).get("kpis", {})
    return mes_label, index_kpis(venta_kpis), index_kpis(alquiler_kpis)


def load_territory_index() -> dict[str, dict[str, str]]:
    data = json.loads(TERRITORIES_PATH.read_text(encoding="utf-8"))
    index: dict[str, dict[str, str]] = {}
    for d in data.get("distritos", []):
        name = d["nombre"]
        index[normalize_text(name)] = {
            "kind": "distrito",
            "nombre": name,
            "kpi_key": f"{name}|Todos",
            "url_ficha": f"https://dmiyc.com/madrid/distrito/{d['slug']}",
            "url_veredicto": f"https://dmiyc.com/madrid/veredicto?distrito={urllib.parse.quote(name)}",
        }
    for b in data.get("barrios", []):
        name = b["nombre"]
        index[normalize_text(name)] = {
            "kind": "barrio",
            "nombre": name,
            "kpi_key": f"Todos|{name}",
            "url_ficha": f"https://dmiyc.com/madrid/barrio/{b['slug']}",
            "url_veredicto": f"https://dmiyc.com/madrid/veredicto?zona={urllib.parse.quote(name)}",
        }
    return index


def build_contact_params(
    zone_info: dict[str, str],
    mes_label: str,
    venta_idx: tuple[dict[str, Any], dict[str, Any]],
    alquiler_idx: tuple[dict[str, Any], dict[str, Any]],
) -> dict[str, str]:
    norm_raw = normalize_text(zone_info["nombre"])
    norm_name = ZONE_KPI_ALIASES.get(norm_raw, norm_raw)
    map_idx = 0 if zone_info["kind"] == "distrito" else 1
    venta_val, venta_detalle = build_detail(venta_idx[map_idx].get(norm_name), decimals=0)
    alq_val, alquiler_detalle = build_detail(alquiler_idx[map_idx].get(norm_name), decimals=2)

    parts: list[str] = []
    if venta_val is not None:
        parts.append(f"venta {venta_val} €/m²")
    if alq_val is not None:
        parts.append(f"alquiler {alq_val} €/m²")
    resumen_precios = ", ".join(parts) if parts else "sin muestra suficiente este mes"

    return {
        "zona": zone_info["nombre"],
        "mes": mes_label,
        "resumen_precios": resumen_precios,
        "venta_detalle": venta_detalle,
        "alquiler_detalle": alquiler_detalle,
        "url_ficha": zone_info["url_ficha"],
        "url_veredicto": zone_info["url_veredicto"],
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="Envío mensual de alertas DMIYC vía Brevo.")
    parser.add_argument(
        "--send",
        action="store_true",
        help="Envía los correos reales por Brevo (sin este flag ejecuta dry-run).",
    )
    parser.add_argument(
        "--list-id",
        type=int,
        default=int(os.environ.get("BREVO_LIST_ID", "3")),
        help="ID de la lista en Brevo (por defecto: 3).",
    )
    parser.add_argument(
        "--template-id",
        type=int,
        default=int(os.environ.get("BREVO_MONTHLY_TEMPLATE_ID", "2")),
        help="ID de plantilla transaccional en Brevo (por defecto: 2).",
    )
    parser.add_argument(
        "--daily-limit",
        type=int,
        default=300,
        help="Máximo de envíos diarios (plan gratuito Brevo: 300).",
    )
    parser.add_argument(
        "--period",
        type=str,
        default=None,
        help="Periodo YYYY-MM (por defecto: fecha_corte_observado en manifest.json).",
    )
    parser.add_argument(
        "--mock-contacts-json",
        type=str,
        default=None,
        help="Archivo JSON local con contactos de prueba (solo para dry-run offline).",
    )
    args = parser.parse_args()

    if args.send and args.mock_contacts_json:
        print("Error: --send no puede combinarse con --mock-contacts-json.", file=sys.stderr)
        return 1

    manifest = json.loads((DATA_DIR / "manifest.json").read_text(encoding="utf-8"))
    period_iso = args.period or manifest["fecha_corte_observado"]
    mes_label, venta_kpis, alquiler_kpis = load_static_month(period_iso)
    territory_index = load_territory_index()

    api_key = os.environ.get("BREVO_API_KEY", "").strip()
    if args.mock_contacts_json:
        contacts = json.loads(Path(args.mock_contacts_json).read_text(encoding="utf-8"))
    else:
        if not api_key:
            print(
                "Error: falta la variable de entorno BREVO_API_KEY para leer la lista de Brevo.",
                file=sys.stderr,
            )
            return 1
        contacts = fetch_list_contacts(args.list_id, api_key)

    mode_label = "ENVÍO REAL (--send)" if args.send else "DRY-RUN (sin envío real)"
    print(f"=== DMIYC Alertas Mensuales | {mode_label} | Periodo: {mes_label} ({period_iso}) ===")
    print(f"Contactos leídos de la lista #{args.list_id}: {len(contacts)}")

    sent_log = load_sent_log()
    already_sent_hashes = set(sent_log.get(period_iso, []))

    pending: list[tuple[str, str, dict[str, str]]] = []
    skipped_already_sent = 0
    skipped_missing_zona: list[str] = []
    skipped_unknown_zona: list[tuple[str, str]] = []
    skipped_blacklisted: list[str] = []

    for c in contacts:
        email = str(c.get("email", "")).strip()
        if not email:
            continue
        if c.get("emailBlacklisted"):
            skipped_blacklisted.append(mask_email(email))
            continue
        attrs = c.get("attributes") or {}
        zona_raw = str(attrs.get("ZONA") or "").strip()
        if not zona_raw:
            skipped_missing_zona.append(mask_email(email))
            continue
        zone_info = territory_index.get(normalize_text(zona_raw))
        if not zone_info:
            skipped_unknown_zona.append((mask_email(email), zona_raw))
            continue
        sent_hash = make_sent_key(period_iso, email)
        if sent_hash in already_sent_hashes:
            skipped_already_sent += 1
            continue
        params = build_contact_params(zone_info, mes_label, venta_kpis, alquiler_kpis)
        pending.append((email, sent_hash, params))

    to_process = pending[: args.daily_limit]
    deferred_next_day = max(0, len(pending) - len(to_process))

    sent_count = 0
    failed_count = 0

    for idx, (email, sent_hash, params) in enumerate(to_process, start=1):
        masked = mask_email(email)
        print(f"\n[{idx}/{len(to_process)}] {masked} | ZONA={params['zona']}")
        print(json.dumps(params, ensure_ascii=False, indent=2))
        if args.send:
            try:
                brevo_request(
                    "POST",
                    "/smtp/email",
                    api_key,
                    {
                        "to": [{"email": email}],
                        "templateId": args.template_id,
                        "params": params,
                    },
                )
                sent_count += 1
                already_sent_hashes.add(sent_hash)
                sent_log[period_iso] = sorted(already_sent_hashes)
                save_sent_log(sent_log)
            except urllib.error.HTTPError as exc:
                failed_count += 1
                print(f"  ERROR HTTP {exc.code} al enviar a {masked}", file=sys.stderr)
            except Exception as exc:
                failed_count += 1
                print(f"  ERROR al enviar a {masked}: {exc}", file=sys.stderr)

    print("\n--- Resumen ---")
    print(f"Pendientes de envío este periodo: {len(pending)}")
    if skipped_already_sent > 0:
        verb = "saltados" if args.send else "se saltarían"
        print(f"Ya enviados en {period_iso} ({verb}): {skipped_already_sent}")
    print(f"Procesados en esta ejecución (límite {args.daily_limit}/día): {len(to_process)}")
    if deferred_next_day > 0:
        print(f"Pendientes para el día siguiente por límite diario: {deferred_next_day}")
    if deferred_next_day > 0:
        print(f"Pendientes para el día siguiente por límite diario: {deferred_next_day}")
    if args.send:
        print(f"Enviados OK: {sent_count} | Errores: {failed_count}")
    if skipped_missing_zona:
        print(f"Saltados sin ZONA ({len(skipped_missing_zona)}): {', '.join(skipped_missing_zona)}")
    if skipped_unknown_zona:
        unknown_txt = ", ".join(f"{m} ({z})" for m, z in skipped_unknown_zona)
        print(f"Saltados con ZONA no encontrada ({len(skipped_unknown_zona)}): {unknown_txt}")
    if skipped_blacklisted:
        print(f"Saltados en lista negra/baja ({len(skipped_blacklisted)}): {', '.join(skipped_blacklisted)}")

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
