"""
Descarga reproducible de las 4 series registrales del Banco de Datos del Ayuntamiento
(Colegio de Registradores, Área E) en data/raw_ayuntamiento_tanda8/.

Uso:
    python scripts/download_registral_tanda8_2.py
"""
from __future__ import annotations

from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
OUT_DIR = ROOT / "data" / "raw_ayuntamiento_tanda8"

SERIES = [
    {
        "filename": "registral_precio_m2_4_2_1_6.csv",
        "url": "https://servpub.madrid.es/CSEBD_WBINTER/seleccionSerie.html?numSerie=0504020100060",
        "extra_selects": [("#select455", "Euros/m2"), ("#select627", "Total")],
    },
    {
        "filename": "registral_transacciones_4_2_1_1.csv",
        "url": "https://servpub.madrid.es/CSEBD_WBINTER/seleccionSerie.html?numSerie=0504020100010",
        "extra_selects": [("#select627", "Total viviendas")],
    },
    {
        "filename": "registral_superficie_4_2_1_2.csv",
        "url": "https://servpub.madrid.es/CSEBD_WBINTER/seleccionSerie.html?numSerie=0504020100020",
        "extra_checks": ["#check549"],
    },
    {
        "filename": "registral_hipoteca_4_2_1_15.csv",
        "url": "https://servpub.madrid.es/CSEBD_WBINTER/seleccionSerie.html?numSerie=0504020100150",
        "extra_checks": ["#check75"],
    },
]


def dismiss_cookies(page) -> None:
    page.evaluate(
        """() => {
            document.querySelectorAll('[id*="iam-cookie"], [class*="iam-cookie"]').forEach(el => el.remove());
        }"""
    )
    page.wait_for_timeout(200)


def download_one(page, cfg: dict, out_path: Path) -> None:
    print(f"Descargando {cfg['filename']} ...", flush=True)
    page.goto(cfg["url"], timeout=60000)
    page.wait_for_load_state("networkidle")
    dismiss_cookies(page)

    # 1. Años: últimos 4 años disponibles o Todos (#check40)
    page.locator("#check40").check()

    # 2. Distritos: seleccionar Ciudad de Madrid + los 21 distritos (#check186)
    page.locator("#check186").check()
    page.wait_for_function("document.querySelector('#select650').options.length > 0", timeout=20000)

    # 3. Barrios: Todos (#check650) + Totales (#checkTotales650)
    page.locator("#check650").check()
    tot_b = page.locator("#checkTotales650").first
    if tot_b.count() > 0 and not tot_b.is_checked():
        tot_b.check()

    # 4. Selectores específicos
    for sel_id, opt_label in cfg.get("extra_selects", []):
        page.eval_on_selector(
            sel_id,
            """(sel, label) => {
                for (const opt of sel.options) {
                    opt.selected = opt.text.trim() === label;
                }
                sel.dispatchEvent(new Event('change', { bubbles: true }));
            }""",
            opt_label,
        )

    for chk_id in cfg.get("extra_checks", []):
        loc = page.locator(chk_id).first
        if loc.count() > 0 and not loc.is_checked():
            loc.check()

    page.wait_for_timeout(400)
    with page.expect_download(timeout=60000) as dl_info:
        page.locator("#botonCsv").click()
    dl_info.value.save_as(str(out_path))
    print(f"  OK {out_path.name} ({out_path.stat().st_size / 1024:.1f} KB)", flush=True)


def main() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True, channel="msedge")
        context = browser.new_context(accept_downloads=True)
        page = context.new_page()
        for cfg in SERIES:
            download_one(page, cfg, OUT_DIR / cfg["filename"])
        browser.close()


if __name__ == "__main__":
    main()
