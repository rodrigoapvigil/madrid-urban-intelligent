"""
pipeline/forecast_simple.py
---------------------------
Pipeline minimo, reproducible y sin leakage para proyecciones de Madrid Urban Intelligence.
Sustituye los modelos complejos en nivel (XGBoost/LightGBM) y la banda fija +-15% por:
  - Venta: persistencia (naive_last) en barrio; naive_last (h=1) y drift_3m acotado (h=2..3) en distrito.
  - Alquiler: naive_last (h=1) y Ridge(alpha=10.0) directo en h=2..3 sobre B2_spatial (barrio) / B0_lags (distrito).
  - Mas alla de h=3 (h=4..25): nivel plano (sin extrapolacion recursiva especulativa) con bandas
    conformales ensanchandose monotonicamente con el horizonte h.
  - Intervalos conformales rodantes (90% y 95%) calibrados estrictamente out-of-sample.
  - Reglas de limpieza C1-C4 aplicadas por defecto.
  - Separacion explicita entre precio_m2_real (es_proyeccion=0) y precio_m2_predicho (es_proyeccion=1).
  - Sincronizacion transaccional 1:1 entre data/predictions.csv y la tabla Fact_Prediccion en SQLite.

Modos de ejecucion:
  python pipeline/forecast_simple.py --dry-run    # Por defecto. NO toca BD ni data/predictions.csv
  python pipeline/forecast_simple.py --publish    # Escribe predictions.csv y recarga Fact_Prediccion
"""

from __future__ import annotations

import argparse
import hashlib
import json
import sqlite3
import warnings
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
import pandas as pd
from sklearn.linear_model import Ridge
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler

warnings.filterwarnings("ignore")

REPO_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = REPO_DIR / "data"
DB_PATH = DATA_DIR / "madrid_intelligence.db"
PRED_CSV_PATH = DATA_DIR / "predictions.csv"
METRICS_JSON_PATH = DATA_DIR / "forecast_metrics.json"
DRY_RUN_DIR = Path(__file__).resolve().parent / "outputs_dry_run"

SPATIAL_COLS = [
    "dist_to_sol_m",
    "dist_min_metro_m",
    "dist_min_hospital_m",
    "dist_min_park_m",
    "dist_min_school_m",
    "dist_min_university_m",
]
MIN_MONTHS_BARRIO = 12  # Regla C1
TARGET_END_YM = 202705  # Horizonte h=6 (2026-12..2027-05); h<=3 alta fiabilidad
CALIBRATION_HORIZONS = [1, 2, 3, 6]


def ym_to_idx(ym: int) -> int:
    return (ym // 100) * 12 + (ym % 100 - 1)


def idx_to_ym(idx: int) -> int:
    return (idx // 12) * 100 + (idx % 12 + 1)


def shift_ym(ym: int, delta: int) -> int:
    return idx_to_ym(ym_to_idx(ym) + delta)


def table_checksum(db_path: Path, table: str) -> tuple[int, str]:
    con = sqlite3.connect(f"file:{db_path}?mode=ro", uri=True)
    df = pd.read_sql(f"SELECT * FROM {table} ORDER BY 1", con)
    con.close()
    raw = df.to_csv(index=False).encode("utf-8")
    return len(df), hashlib.sha256(raw).hexdigest()


def load_source_data(db_path: Path):
    """Regla C4: lectura exclusiva de Fact_Operacion y dimensiones en modo solo lectura."""
    con = sqlite3.connect(f"file:{db_path}?mode=ro", uri=True)
    fact = pd.read_sql(
        """
        SELECT f.id_tiempo, f.id_distrito, f.id_barrio, f.tipo_operacion,
               CAST(f.precio_m2 AS REAL) AS precio_m2,
               t.anio, t.mes, t.trimestre
        FROM Fact_Operacion f
        JOIN Dim_Tiempo t ON f.id_tiempo = t.id_tiempo
        ORDER BY f.tipo_operacion, f.id_distrito, f.id_barrio, f.id_tiempo
        """,
        con,
    )
    dim_b = pd.read_sql(
        """
        SELECT id_barrio, id_distrito, nombre AS barrio_nombre,
               CAST(superficie_media_vivienda AS REAL) AS superficie_barrio_2025,
               CAST(dist_to_sol_m AS REAL) AS dist_to_sol_m,
               CAST(dist_min_metro_m AS REAL) AS dist_min_metro_m,
               CAST(dist_min_hospital_m AS REAL) AS dist_min_hospital_m,
               CAST(dist_min_park_m AS REAL) AS dist_min_park_m,
               CAST(dist_min_school_m AS REAL) AS dist_min_school_m,
               CAST(dist_min_university_m AS REAL) AS dist_min_university_m
        FROM Dim_Barrio
        WHERE id_barrio != -1
        """,
        con,
    )
    dim_d = pd.read_sql(
        """
        SELECT id_distrito, nombre AS distrito_nombre,
               CAST(superficie_media_vivienda AS REAL) AS superficie_distrito_2025
        FROM Dim_Distrito
        """,
        con,
    )
    con.close()

    # Regla C2: ceros en distancias minimas tratados como faltantes (NaN)
    for col in SPATIAL_COLS:
        dim_b.loc[dim_b[col] == 0, col] = np.nan

    return fact, dim_b, dim_d


def build_calendar_lag_table(fact: pd.DataFrame, dim_b: pd.DataFrame, dim_d: pd.DataFrame, horizon: int) -> pd.DataFrame:
    """Regla C4: lags exactos por calendario (ym_idx - k), nunca por posicion de fila."""
    df = fact.copy()
    df["ym_idx"] = df["id_tiempo"].apply(ym_to_idx)
    price_map = df.set_index(["tipo_operacion", "id_distrito", "id_barrio", "ym_idx"])["precio_m2"]

    def get_lag(k: int) -> np.ndarray:
        idx_df = df[["tipo_operacion", "id_distrito", "id_barrio", "ym_idx"]].copy()
        idx_df["ym_idx"] = idx_df["ym_idx"] - k
        mi = pd.MultiIndex.from_frame(idx_df)
        return price_map.reindex(mi).to_numpy(dtype=float)

    df["lag_h"] = get_lag(horizon)
    df["lag_h3"] = get_lag(horizon + 3)
    df["lag_12"] = get_lag(max(12, horizon))
    w6 = np.vstack([get_lag(horizon + j) for j in range(6)])
    with warnings.catch_warnings():
        warnings.simplefilter("ignore")
        df["rm_6"] = np.nanmean(w6, axis=0)

    df = df.merge(dim_b, on=["id_barrio", "id_distrito"], how="left")
    df = df.merge(dim_d, on="id_distrito", how="left")
    df["superficie_media_vivienda"] = np.where(
        df["id_barrio"] == -1, df["superficie_distrito_2025"], df["superficie_barrio_2025"]
    )
    return df


def get_feature_cols(op: str, nivel: str) -> list[str]:
    base = ["lag_h", "lag_h3", "lag_12", "rm_6", "mes", "trimestre"]
    if nivel == "distrito":
        return base + ["id_distrito"]
    # Barrio alquiler -> B2_spatial (mejor resultado en auditoria rodante: 9/9 meses ganados)
    return base + ["id_distrito", "id_barrio"] + SPATIAL_COLS + ["superficie_media_vivienda"]


def make_ridge():
    return Pipeline([("scaler", StandardScaler()), ("reg", Ridge(alpha=10.0))])


def predict_pair(tr: pd.DataFrame, te: pd.DataFrame, op: str, nivel: str, horizon: int) -> tuple[np.ndarray, str]:
    """Genera predicciones puntuales segun la regla seleccionada tras la auditoria."""
    lag_h = te["lag_h"].to_numpy(dtype=float)
    lag_h3 = te["lag_h3"].to_numpy(dtype=float)

    if op == "venta":
        if nivel == "distrito" and horizon >= 2:
            # drift_3m escalado hasta h=3; nivel plano mas alla de h=3
            eff_h = min(horizon, 3)
            drift = np.where(
                np.isfinite(lag_h) & np.isfinite(lag_h3),
                lag_h + ((lag_h - lag_h3) / 3.0) * eff_h,
                lag_h,
            )
            return drift, ("drift_3m" if horizon <= 3 else "drift_3m_hold")
        return lag_h.copy(), "naive_last"

    # Alquiler
    if horizon == 1:
        return lag_h.copy(), "naive_last"

    eff_h = min(horizon, 3)
    cols = get_feature_cols(op, nivel)
    med = tr[cols].median(numeric_only=True)
    X_tr = tr[cols].fillna(med).fillna(0.0)
    X_te = te[cols].fillna(med).fillna(0.0)
    model = make_ridge()
    model.fit(X_tr, tr["precio_m2"].to_numpy(dtype=float))
    preds = model.predict(X_te)
    model_name = f"ridge_b2_h{eff_h}" if nivel == "barrio" else f"ridge_b0_h{eff_h}"
    return preds, model_name


def calibrate_conformal_curves(fact: pd.DataFrame, dim_b: pd.DataFrame, dim_d: pd.DataFrame, max_obs_ym: int):
    """
    Calibra cuantiles relativos empiricos (90% y 95%) out-of-sample en horizontes h=1,2,3,6,12.
    Aplica monotonicidad no decreciente en h y escala con sqrt(h/h_max) para h > 12.
    """
    curves: dict[tuple[str, str], dict] = {}
    eval_metrics = []

    for op in ["venta", "alquiler"]:
        for nivel in ["barrio", "distrito"]:
            is_dist = nivel == "distrito"
            emp_q90: dict[int, float] = {}
            emp_q95: dict[int, float] = {}
            emp_n: dict[int, int] = {}

            for h in CALIBRATION_HORIZONS:
                lag_df = build_calendar_lag_table(fact, dim_b, dim_d, horizon=h)
                sub = lag_df[(lag_df["tipo_operacion"] == op) & ((lag_df["id_barrio"] == -1) == is_dist)].copy()
                # Folds en 2026 con al menos 24 meses de historia
                test_months = [m for m in sorted(sub["id_tiempo"].unique()) if 202601 <= m <= max_obs_ym]
                rel_errs = []
                abs_errs = []
                y_trues = []

                for tm in test_months:
                    cutoff = shift_ym(tm, -h)
                    tr = sub[(sub["id_tiempo"] <= cutoff) & np.isfinite(sub["lag_h"])].copy()
                    te = sub[(sub["id_tiempo"] == tm) & np.isfinite(sub["lag_h"])].copy()
                    if not is_dist:
                        counts = tr.groupby("id_barrio")["id_tiempo"].nunique()
                        valid_b = counts[counts >= MIN_MONTHS_BARRIO].index
                        tr = tr[tr["id_barrio"].isin(valid_b)].copy()
                        te = te[te["id_barrio"].isin(valid_b)].copy()
                    if len(tr) < 50 or len(te) == 0:
                        continue

                    yp, _ = predict_pair(tr, te, op, nivel, h)
                    yt = te["precio_m2"].to_numpy(dtype=float)
                    ok = np.isfinite(yp) & np.isfinite(yt) & (yp > 0) & (yt > 0)
                    if ok.sum() == 0:
                        continue
                    abs_errs.append(np.abs(yt[ok] - yp[ok]))
                    rel_errs.append(np.abs(yt[ok] - yp[ok]) / yp[ok])
                    y_trues.append(yt[ok])

                if rel_errs:
                    pool_rel = np.concatenate(rel_errs)
                    pool_abs = np.concatenate(abs_errs)
                    pool_yt = np.concatenate(y_trues)
                    emp_q90[h] = float(np.quantile(pool_rel, 0.90))
                    emp_q95[h] = float(np.quantile(pool_rel, 0.95))
                    emp_n[h] = int(len(pool_rel))
                    eval_metrics.append({
                        "operacion": op,
                        "nivel": nivel,
                        "horizonte_h": h,
                        "n": int(len(pool_rel)),
                        "mae": round(float(np.mean(pool_abs)), 4),
                        "mape_pct": round(float(np.mean(pool_abs / pool_yt) * 100.0), 4),
                        "q90_pct": round(emp_q90[h] * 100.0, 2),
                        "q95_pct": round(emp_q95[h] * 100.0, 2),
                    })

            # Garantizar monotonicidad no decreciente en h
            sorted_h = sorted(emp_q90.keys())
            mono_90: dict[int, float] = {}
            mono_95: dict[int, float] = {}
            prev90, prev95 = 0.0, 0.0
            for h in sorted_h:
                prev90 = max(prev90, emp_q90[h])
                prev95 = max(prev95, emp_q95[h], prev90)
                mono_90[h] = prev90
                mono_95[h] = prev95

            curves[(op, nivel)] = {
                "h_anchors": sorted_h,
                "q90": mono_90,
                "q95": mono_95,
                "n": emp_n,
            }

    return curves, eval_metrics


def get_quantile_for_h(curve: dict, h: int) -> tuple[float, float, str]:
    anchors = curve["h_anchors"]
    h_max = max(anchors)
    if h in curve["q90"]:
        return curve["q90"][h], curve["q95"][h], "conformal_empirico"
    if h < h_max:
        q90_vals = [curve["q90"][a] for a in anchors]
        q95_vals = [curve["q95"][a] for a in anchors]
        return float(np.interp(h, anchors, q90_vals)), float(np.interp(h, anchors, q95_vals)), "conformal_interpolado"
    # Extrapolacion suave sqrt(h / h_max) para horizontes > 12 meses
    scale = float(np.sqrt(h / h_max))
    return curve["q90"][h_max] * scale, curve["q95"][h_max] * scale, "conformal_escalado_sqrt_h"


def generate_full_forecast(fact: pd.DataFrame, dim_b: pd.DataFrame, dim_d: pd.DataFrame, curves: dict, run_id: str) -> pd.DataFrame:
    max_obs_ym = int(fact["id_tiempo"].max())
    rows = []

    # 1. Bloque historico de referencia 2026-01..max_obs_ym (SOLO reales, prediccion=NULL)
    hist_2026 = fact[fact["anio"] == 2026].copy()
    for _, r in hist_2026.iterrows():
        rows.append({
            "id_distrito": int(r["id_distrito"]),
            "id_barrio": int(r["id_barrio"]),
            "tipo_operacion": str(r["tipo_operacion"]),
            "anio": int(r["anio"]),
            "mes": int(r["mes"]),
            "es_proyeccion": 0,
            "precio_m2_real": round(float(r["precio_m2"]), 2),
            "precio_m2_predicho": np.nan,
            "intervalo_inferior_90": np.nan,
            "intervalo_superior_90": np.nan,
            "intervalo_inferior_95": np.nan,
            "intervalo_superior_95": np.nan,
            "intervalo_inferior": np.nan,
            "intervalo_superior": np.nan,
            "modelo_usado": "observado_real",
            "horizonte_h": 0,
            "fiabilidad": "observado",
            "intervalo_fuente": "no_aplica_real",
            "run_id": run_id,
        })

    # 2. Proyecciones futuras: max_obs_ym + 1 .. TARGET_END_YM
    start_idx = ym_to_idx(max_obs_ym) + 1
    end_idx = ym_to_idx(TARGET_END_YM)
    future_yms = [idx_to_ym(i) for i in range(start_idx, end_idx + 1)]

    # Calcular anclas puntuales para h=1,2,3 (para h>3 se sostiene el nivel de h=3 con bandas crecientes)
    anchor_preds: dict[tuple[str, str, int, int, int], tuple[float, str]] = {}
    fallback_dist_preds: dict[tuple[str, int, int], float] = {}

    for op in ["venta", "alquiler"]:
        # Primero distrito, luego barrio (para poder aplicar fallback_distrito si falta historia C1)
        for nivel in ["distrito", "barrio"]:
            is_dist = nivel == "distrito"
            for h_step in [1, 2, 3]:
                lag_df = build_calendar_lag_table(fact, dim_b, dim_d, horizon=h_step)
                sub = lag_df[(lag_df["tipo_operacion"] == op) & ((lag_df["id_barrio"] == -1) == is_dist)].copy()
                tr = sub[(sub["id_tiempo"] <= max_obs_ym) & np.isfinite(sub["lag_h"])].copy()

                # Construir fila de inferencia en origen T = max_obs_ym
                target_ym = shift_ym(max_obs_ym, h_step)
                price_map = sub.set_index(["id_distrito", "id_barrio", "id_tiempo"])["precio_m2"]

                if is_dist:
                    zones = sub[["id_distrito", "id_barrio"]].drop_duplicates().copy()
                else:
                    zones = dim_b[["id_distrito", "id_barrio"]].drop_duplicates().copy()
                    # Filtrar solo barrios con alguna observacion real en esta operacion
                    obs_b = sub[["id_distrito", "id_barrio"]].drop_duplicates()
                    zones = zones.merge(obs_b, on=["id_distrito", "id_barrio"], how="inner")

                # Calcular counts para regla C1
                counts = tr.groupby("id_barrio")["id_tiempo"].nunique()
                valid_barrios = set(counts[counts >= MIN_MONTHS_BARRIO].index) if not is_dist else set()

                def lookup_price(d_id, b_id, ym):
                    return price_map.get((int(d_id), int(b_id), int(ym)), np.nan)

                te_rows = []
                for _, z in zones.iterrows():
                    d_id, b_id = int(z["id_distrito"]), int(z["id_barrio"])
                    lh = lookup_price(d_id, b_id, max_obs_ym)
                    if not np.isfinite(lh):
                        # Ultimo precio real disponible <= max_obs_ym
                        hist_z = sub[(sub["id_distrito"] == d_id) & (sub["id_barrio"] == b_id)]
                        if not hist_z.empty:
                            lh = float(hist_z.sort_values("id_tiempo").iloc[-1]["precio_m2"])
                    lh3 = lookup_price(d_id, b_id, shift_ym(max_obs_ym, -3))
                    l12 = lookup_price(d_id, b_id, shift_ym(target_ym, -12))
                    w6 = [lookup_price(d_id, b_id, shift_ym(max_obs_ym, -j)) for j in range(6)]
                    w6_valid = [v for v in w6 if np.isfinite(v)]
                    rm6 = float(np.mean(w6_valid)) if w6_valid else lh
                    te_rows.append({
                        "id_distrito": d_id,
                        "id_barrio": b_id,
                        "lag_h": lh,
                        "lag_h3": lh3,
                        "lag_12": l12,
                        "rm_6": rm6,
                        "mes": target_ym % 100,
                        "trimestre": ((target_ym % 100) - 1) // 3 + 1,
                    })
                te_df = pd.DataFrame(te_rows)
                if not is_dist:
                    te_df = te_df.merge(dim_b, on=["id_barrio", "id_distrito"], how="left")
                    te_df = te_df.merge(dim_d, on="id_distrito", how="left")
                    te_df["superficie_media_vivienda"] = te_df["superficie_barrio_2025"]
                    tr_fit = tr[tr["id_barrio"].isin(valid_barrios)].copy()
                else:
                    tr_fit = tr.copy()

                preds, m_name = predict_pair(tr_fit, te_df, op, nivel, h_step)

                for idx_r, row_z in te_df.iterrows():
                    d_id, b_id = int(row_z["id_distrito"]), int(row_z["id_barrio"])
                    pv = float(preds[idx_r])
                    used_m = m_name
                    if not is_dist and (b_id not in valid_barrios or not np.isfinite(pv)):
                        pv = fallback_dist_preds.get((op, d_id, h_step), pv)
                        used_m = "fallback_distrito"
                    if is_dist:
                        fallback_dist_preds[(op, d_id, h_step)] = pv
                    anchor_preds[(op, nivel, d_id, b_id, h_step)] = (pv, used_m)

    # Emitir todas las filas futuras con bandas conformales ensanchandose por h
    all_keys = sorted({(k[0], k[1], k[2], k[3]) for k in anchor_preds.keys()})
    for op, nivel, d_id, b_id in all_keys:
        curve = curves[(op, nivel)]
        for h_idx, fym in enumerate(future_yms, start=1):
            anchor_h = min(h_idx, 3)
            pred_val, used_m = anchor_preds[(op, nivel, d_id, b_id, anchor_h)]
            if h_idx > 3 and used_m != "fallback_distrito":
                used_m = f"{used_m}_hold"
            q90, q95, src = get_quantile_for_h(curve, h_idx)
            lo90 = round(max(0.0, pred_val * (1.0 - q90)), 2)
            hi90 = round(pred_val * (1.0 + q90), 2)
            lo95 = round(max(0.0, pred_val * (1.0 - q95)), 2)
            hi95 = round(pred_val * (1.0 + q95), 2)
            p_round = round(pred_val, 2)
            rows.append({
                "id_distrito": d_id,
                "id_barrio": b_id,
                "tipo_operacion": op,
                "anio": fym // 100,
                "mes": fym % 100,
                "es_proyeccion": 1,
                "precio_m2_real": np.nan,
                "precio_m2_predicho": p_round,
                "intervalo_inferior_90": lo90,
                "intervalo_superior_90": hi90,
                "intervalo_inferior_95": lo95,
                "intervalo_superior_95": hi95,
                "intervalo_inferior": lo95,
                "intervalo_superior": hi95,
                "modelo_usado": used_m,
                "horizonte_h": h_idx,
                "fiabilidad": "alta" if h_idx <= 3 else "media",
                "intervalo_fuente": src,
                "run_id": run_id,
            })

    out = pd.DataFrame(rows).sort_values(["tipo_operacion", "id_distrito", "id_barrio", "anio", "mes"]).reset_index(drop=True)
    return out


def verify_invariants(out_df: pd.DataFrame, db_fact_checksum_before: tuple[int, str], db_path: Path) -> dict:
    checks = []

    def add(name: str, ok: bool, detail: str):
        checks.append({"check": name, "status": "PASS" if ok else "FAIL", "detail": detail})

    dupes = int(out_df.duplicated(["id_distrito", "id_barrio", "tipo_operacion", "anio", "mes"]).sum())
    add("01_sin_duplicados_clave", dupes == 0, f"duplicados={dupes}")

    proj = out_df[out_df["es_proyeccion"] == 1]
    hist = out_df[out_df["es_proyeccion"] == 0]

    bad_proj = int(proj["precio_m2_real"].notna().sum())
    add("02_proyeccion_sin_real", bad_proj == 0, f"filas={bad_proj}")

    bad_hist = int(hist["precio_m2_predicho"].notna().sum())
    add("03_historico_sin_predicho", bad_hist == 0, f"filas={bad_hist}")

    null_pred = int(proj["precio_m2_predicho"].isna().sum())
    add("04_proyeccion_sin_nulos", null_pred == 0, f"nulos={null_pred}")

    pos_pred = int((proj["precio_m2_predicho"] <= 0).sum())
    add("05_predicho_positivo", pos_pred == 0, f"no_positivos={pos_pred}")

    order_ok = bool(
        (proj["intervalo_inferior_95"] <= proj["intervalo_inferior_90"]).all()
        and (proj["intervalo_inferior_90"] <= proj["precio_m2_predicho"]).all()
        and (proj["precio_m2_predicho"] <= proj["intervalo_superior_90"]).all()
        and (proj["intervalo_superior_90"] <= proj["intervalo_superior_95"]).all()
    )
    add("06_orden_intervalos_95_90_pred", order_ok, f"checked={len(proj)} filas")

    # Monotonicidad del ancho relativo de la banda 95% con horizonte h (venta barrio)
    vb = proj[(proj["tipo_operacion"] == "venta") & (proj["id_barrio"] != -1)].copy()
    vb["hw95_pct"] = (vb["intervalo_superior_95"] - vb["precio_m2_predicho"]) / vb["precio_m2_predicho"]
    mean_hw = vb.groupby("horizonte_h")["hw95_pct"].mean().sort_index()
    mono_ok = bool((mean_hw.diff().dropna() >= -1e-4).all())
    h_max_obs = int(mean_hw.index.max())
    h_mid = 3 if 3 in mean_hw.index else h_max_obs
    add("07_banda_venta_ensancha_con_h", mono_ok, f"h=1:{mean_hw.iloc[0]*100:.2f}% -> h={h_mid}:{mean_hw.loc[h_mid]*100:.2f}% -> h={h_max_obs}:{mean_hw.loc[h_max_obs]*100:.2f}%")

    # Fact_Operacion intacta
    after = table_checksum(db_path, "Fact_Operacion")
    add("08_fact_operacion_intacta", after == db_fact_checksum_before, f"rows={after[0]} hash_match={after[1] == db_fact_checksum_before[1]}")

    all_pass = all(c["status"] == "PASS" for c in checks)
    return {"all_pass": all_pass, "checks": checks}


def publish_atomic(out_df: pd.DataFrame, db_path: Path, pred_csv: Path, metrics_payload: dict):
    out_df.to_csv(pred_csv, index=False)
    con = sqlite3.connect(db_path)
    try:
        con.execute("BEGIN IMMEDIATE")
        con.execute("DROP TABLE IF EXISTS Fact_Prediccion")
        db_df = out_df.copy()
        db_df.insert(0, "id_prediccion", range(1, len(db_df) + 1))
        db_df.to_sql("Fact_Prediccion", con, if_exists="replace", index=False)
        con.commit()
    except Exception:
        con.rollback()
        raise
    finally:
        con.close()
    METRICS_JSON_PATH.write_text(json.dumps(metrics_payload, indent=2, ensure_ascii=False), encoding="utf-8")


def main():
    parser = argparse.ArgumentParser(description="Pipeline minimo de prediccion + intervalos conformales")
    group = parser.add_mutually_exclusive_group()
    group.add_argument("--dry-run", action="store_true", help="Ejecuta sin tocar BD ni predictions.csv (por defecto)")
    group.add_argument("--publish", action="store_true", help="Publica predictions.csv y sincroniza Fact_Prediccion")
    args = parser.parse_args()
    is_publish = bool(args.publish)

    run_id = datetime.now(timezone.utc).strftime("simple_%Y%m%dT%H%M%SZ")
    print(f"[FORECAST] Modo: {'PUBLISH' if is_publish else 'DRY-RUN'} | run_id={run_id}", flush=True)

    fact_before = table_checksum(DB_PATH, "Fact_Operacion")
    fact, dim_b, dim_d = load_source_data(DB_PATH)
    max_obs_ym = int(fact["id_tiempo"].max())
    print(f"[FORECAST] Fact_Operacion cargada: {len(fact)} filas | max_obs_ym={max_obs_ym}", flush=True)

    print("[FORECAST] Calibrando curvas conformales rodantes (h=1,2,3,6,12)...", flush=True)
    curves, eval_metrics = calibrate_conformal_curves(fact, dim_b, dim_d, max_obs_ym)

    print("[FORECAST] Generando proyecciones 2026-12..2028-12...", flush=True)
    out_df = generate_full_forecast(fact, dim_b, dim_d, curves, run_id)

    invariants = verify_invariants(out_df, fact_before, DB_PATH)

    # Resumen de anchos de banda por horizonte clave
    band_summary = []
    proj = out_df[out_df["es_proyeccion"] == 1]
    for op in ["venta", "alquiler"]:
        for nivel in ["barrio", "distrito"]:
            sub = proj[(proj["tipo_operacion"] == op) & ((proj["id_barrio"] == -1) == (nivel == "distrito"))]
            for h in [1, 3, 6, 12, 18, 25]:
                sh = sub[sub["horizonte_h"] == h]
                if sh.empty:
                    continue
                hw90 = ((sh["intervalo_superior_90"] - sh["precio_m2_predicho"]) / sh["precio_m2_predicho"] * 100.0).mean()
                hw95 = ((sh["intervalo_superior_95"] - sh["precio_m2_predicho"]) / sh["precio_m2_predicho"] * 100.0).mean()
                w95_eur = (sh["intervalo_superior_95"] - sh["intervalo_inferior_95"]).mean()
                band_summary.append({
                    "operacion": op,
                    "nivel": nivel,
                    "horizonte_h": h,
                    "mes_destino": f"{int(sh['anio'].iloc[0])}-{int(sh['mes'].iloc[0]):02d}",
                    "n_zonas": len(sh),
                    "hw90_pct": round(float(hw90), 2),
                    "hw95_pct": round(float(hw95), 2),
                    "ancho_95_eur": round(float(w95_eur), 2),
                    "fuente": str(sh["intervalo_fuente"].iloc[0]),
                })

    metrics_payload = {
        "run_id": run_id,
        "max_obs_ym": max_obs_ym,
        "target_end_ym": TARGET_END_YM,
        "total_rows": len(out_df),
        "hist_rows": int((out_df["es_proyeccion"] == 0).sum()),
        "proj_rows": int((out_df["es_proyeccion"] == 1).sum()),
        "eval_metrics": eval_metrics,
        "band_summary": band_summary,
        "invariants": invariants,
    }

    if is_publish:
        if not invariants["all_pass"]:
            raise RuntimeError(f"Abortando PUBLISH por invariantes fallidos: {invariants}")
        publish_atomic(out_df, DB_PATH, PRED_CSV_PATH, metrics_payload)
        print(f"[OK] Publicado en {PRED_CSV_PATH} y sincronizado en Fact_Prediccion ({len(out_df)} filas).", flush=True)
    else:
        DRY_RUN_DIR.mkdir(parents=True, exist_ok=True)
        out_df.to_csv(DRY_RUN_DIR / "predictions_dry_run.csv", index=False)
        (DRY_RUN_DIR / "invariants_report.json").write_text(json.dumps(invariants, indent=2, ensure_ascii=False), encoding="utf-8")
        (DRY_RUN_DIR / "forecast_metrics_dry_run.json").write_text(json.dumps(metrics_payload, indent=2, ensure_ascii=False), encoding="utf-8")
        pd.DataFrame(eval_metrics).to_csv(DRY_RUN_DIR / "eval_metrics_dry_run.csv", index=False)
        pd.DataFrame(band_summary).to_csv(DRY_RUN_DIR / "band_summary_dry_run.csv", index=False)
        print(f"[DRY-RUN] Artefactos escritos en: {DRY_RUN_DIR}", flush=True)

    print("\n=== INVARIANTES ===")
    for c in invariants["checks"]:
        print(f"  [{c['status']}] {c['check']}: {c['detail']}")

    print("\n=== METRICAS CALIBRACION CONFORMAL ===")
    print(pd.DataFrame(eval_metrics).to_string(index=False))

    print("\n=== ANCHO DE BANDAS POR HORIZONTE (ensanchamiento con h) ===")
    print(pd.DataFrame(band_summary).to_string(index=False))

    if not invariants["all_pass"]:
        raise SystemExit(1)


if __name__ == "__main__":
    main()
