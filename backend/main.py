from fastapi import FastAPI, Query, HTTPException, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field
from typing import Optional, List, Any, Dict
from collections import deque
import pandas as pd
import os
import sys
import re
import time
import logging

logger = logging.getLogger("uvicorn.error")

# Render puede arrancar `main:app` con `backend/` como directorio de trabajo.
# Añadir la raíz del repositorio permite resolver tanto `backend.services` como `data/`.
BACKEND_DIR = os.path.dirname(os.path.abspath(__file__))
PROJECT_ROOT = os.path.dirname(BACKEND_DIR)
if PROJECT_ROOT not in sys.path:
    sys.path.insert(0, PROJECT_ROOT)
if BACKEND_DIR not in sys.path:
    sys.path.insert(0, BACKEND_DIR)
import data

app = FastAPI(title="Madrid Urban Intelligence API")

# Configurar CORS para permitir peticiones desde dominios autorizados y entorno
default_origins = [
    "https://dmiyc.com",
    "https://www.dmiyc.com",
    "http://localhost:3000",
    "http://127.0.0.1:3000",
]

env_origins = [
    origin.strip()
    for origin in os.getenv("ALLOWED_ORIGINS", "").split(",")
    if origin.strip()
]

allowed_origins = list(dict.fromkeys(default_origins + env_origins))

# Rate Limiter en memoria con ventana deslizante y tope de IPs (anti-DoS)
_RATE_LIMIT_BUCKETS: Dict[str, deque] = {}
_MAX_RATE_LIMIT_KEYS = 5000


def _get_client_ip(request: Request) -> str:
    forwarded = request.headers.get("X-Forwarded-For", "")
    if forwarded:
        return forwarded.split(",")[0].strip()
    return request.client.host if request.client else "unknown"


def _rate_limit_rule(path: str) -> tuple[int, int]:
    """Devuelve (max_requests, window_seconds) según el coste del endpoint."""
    if path == "/api/chat":
        return (20, 60)
    if path in (
        "/api/veredicto/extraer-url",
        "/api/veredicto/evaluar",
        "/api/veredicto/crear-sesion-pago",
        "/api/veredicto/descargar-dossier",
        "/api/veredicto/descargar-dossier-gratis",
    ):
        return (25, 60)
    return (120, 60)


# Caché en memoria TTL para endpoints de agregados de solo lectura
_READ_CACHE: Dict[str, tuple[float, bytes, str]] = {}
_READ_CACHE_TTL_S = 600
_READ_CACHE_MAX_ENTRIES = 512
_CACHEABLE_PREFIXES = (
    "/api/filters",
    "/api/kpis",
    "/api/map",
    "/api/heatmap",
    "/api/rankings",
    "/api/series",
    "/api/affordability",
    "/api/seasonal-trend",
    "/api/scatter-opportunity",
    "/api/connectivity-analysis",
    "/api/risk-return-matrix",
    "/api/zone-liquidity",
)


@app.middleware("http")
async def read_cache_and_rate_limit_middleware(request: Request, call_next):
    path = request.url.path
    if path.startswith("/api/") and path != "/api/health" and request.method != "OPTIONS":
        max_req, window = _rate_limit_rule(path)
        client_ip = _get_client_ip(request)
        bucket_key = f"{client_ip}:{path if max_req < 120 else 'general'}"
        now = time.monotonic()

        if bucket_key not in _RATE_LIMIT_BUCKETS and len(_RATE_LIMIT_BUCKETS) >= _MAX_RATE_LIMIT_KEYS:
            oldest_key = next(iter(_RATE_LIMIT_BUCKETS))
            _RATE_LIMIT_BUCKETS.pop(oldest_key, None)

        timestamps = _RATE_LIMIT_BUCKETS.setdefault(bucket_key, deque())
        while timestamps and now - timestamps[0] > window:
            timestamps.popleft()

        if len(timestamps) >= max_req:
            return JSONResponse(
                status_code=429,
                content={"detail": "Demasiadas peticiones. Por favor, espera unos segundos."},
                headers={"Retry-After": str(window)},
            )
        timestamps.append(now)

    if request.method == "GET" and path in _CACHEABLE_PREFIXES:
        cache_key = f"{path}?{request.url.query}"
        now = time.monotonic()
        cached = _READ_CACHE.get(cache_key)
        if cached and now - cached[0] < _READ_CACHE_TTL_S:
            return Response(
                content=cached[1],
                media_type=cached[2],
                headers={"Cache-Control": "public, max-age=300, stale-while-revalidate=600", "X-Cache": "HIT"},
            )

        response = await call_next(request)
        if response.status_code == 200:
            body_chunks = [chunk async for chunk in response.body_iterator]
            body = b"".join(body_chunks)
            media_type = response.media_type or "application/json"
            if len(body) <= 2_000_000:
                if len(_READ_CACHE) >= _READ_CACHE_MAX_ENTRIES:
                    _READ_CACHE.pop(next(iter(_READ_CACHE)), None)
                _READ_CACHE[cache_key] = (now, body, media_type)
            return Response(
                content=body,
                status_code=200,
                media_type=media_type,
                headers={"Cache-Control": "public, max-age=300, stale-while-revalidate=600", "X-Cache": "MISS"},
            )
        return response

    return await call_next(request)


# Registrar CORSMiddleware DESPUÉS de rate_limit_middleware para que envuelva
# todas las respuestas (incluidos 429 y errores) con Access-Control-Allow-Origin.
app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_origin_regex=r"^https:\/\/(dmiyc|madrid-urban-intelligent)\.vercel\.app$",
    allow_credentials=True,
    allow_methods=["GET", "POST", "DELETE", "OPTIONS"],
    allow_headers=["Content-Type", "Authorization", "Accept", "X-Requested-With"],
)


@app.exception_handler(Exception)
async def global_exception_handler(request: Request, exc: Exception):
    return JSONResponse(
        status_code=500,
        content={"detail": "Error interno del servidor al procesar la solicitud."},
    )


# Middleware de Cabeceras de Seguridad HTTP (Hardening 100/100)
@app.middleware("http")
async def security_headers_middleware(request: Request, call_next):
    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["X-XSS-Protection"] = "1; mode=block"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    response.headers["Permissions-Policy"] = "geolocation=(), microphone=(), camera=()"
    if request.url.path.startswith("/api/"):
        response.headers["Content-Security-Policy"] = "default-src 'none'; frame-ancestors 'none'"
    if os.getenv("ENVIRONMENT", "").lower() == "production" or os.getenv("RENDER", "").lower() == "true":
        response.headers["Strict-Transport-Security"] = "max-age=31536000; includeSubDomains"
    return response

@app.get("/")
def read_root():
    return {"message": "Madrid Urban Intelligence API is running"}

@app.get("/api/health")
def health_check():
    """Endpoint ligero para monitorizar el backend y el acceso al almacén de datos."""
    health = {
        "status": "ok",
        "deployment_commit": os.getenv("RENDER_GIT_COMMIT", "local"),
        "database_available": os.path.exists(data.DB_PATH),
        "predictions_available": os.path.exists(data.PREDICTIONS_CSV_PATH),
    }
    if not health["database_available"]:
        health["status"] = "unhealthy"
        raise HTTPException(status_code=503, detail=health)
    return health

@app.get("/api/filters")
def get_filters():
    years = data.get_years()
    districts = data.get_districts()
    latest_year = max(years) if years else 2024
    months_by_year = {
        str(year): data.get_months_for_year(year)
        for year in years
    }
    latest_months = months_by_year.get(str(latest_year), list(data.MONTH_NAMES.values()))
    return {
        "years": years,
        "months": latest_months,
        "months_by_year": months_by_year,
        "districts": districts,
        "latest_observed_period": data.get_latest_observed_period(),
        "latest_period": {
            "year": latest_year,
            "month": latest_months[-1] if latest_months else "Diciembre",
        },
    }

@app.get("/api/neighborhoods")
def get_neighborhoods(district: str = "Todos"):
    return data.get_neighborhoods(district)

@app.get("/api/kpis")
def get_kpis(
    year: int = 2026,
    month: str = "Marzo",
    op: str = "Venta",
    district: str = "Todos",
    barrio: str = "Todos"
):
    p_m2, p_vivienda, v_mes, v_tri, v_anual, renta_media, sup_media, p_vivienda_venta, esfuerzo, estado, is_pred, rentabilidad, transactions = data.get_kpi_data(
        year, month, op, district, barrio
    )
    sin_muestra = bool(p_m2 is None or (float(p_m2) <= 0))
    district_name = None
    district_ref_m2 = None
    if sin_muestra:
        p_m2 = None
        p_vivienda = None
        estado = "Sin muestra suficiente"
        district_name, district_ref_m2 = data.get_district_ref_for_kpi(year, month, op, district, barrio)
    return {
        "precio_m2": p_m2,
        "precio_vivienda": p_vivienda,
        "variacion_mensual": v_mes,
        "variacion_trimestral": v_tri,
        "variacion_anual": v_anual,
        "renta_media": renta_media,
        "superficie_media": sup_media,
        "p_vivienda_venta": p_vivienda_venta,
        # Mantener ambos nombres para compatibilidad con clientes antiguos,
        # pero exponer la métrica con el significado correcto según la operación.
        "esfuerzo_alquiler": esfuerzo if (op.lower() == "alquiler" and not sin_muestra) else None,
        "esfuerzo_compra": esfuerzo if (op.lower() != "alquiler" and not sin_muestra) else None,
        "estado_mercado": estado,
        "is_prediction": is_pred,
        "rentabilidad": rentabilidad,
        "transacciones": transactions,
        "sin_muestra": sin_muestra,
        "district_name": district_name,
        "district_ref_m2": district_ref_m2,
    }

@app.get("/api/series")
def get_series(
    year: int = 2026,
    op: str = "Venta",
    zona: Optional[str] = None,
    tipo_zona: str = "distrito",
    zone_id: Optional[int] = None
):
    if zona and zona != "Todos":
        df = data.get_monthly_series(year, op, zona, tipo_zona, zone_id)
    else:
        df = data.get_madrid_average_series(year, op)
        if not df.empty:
            df['mes_nombre'] = df['mes'].map(data.MONTH_NAMES)
            
    if df.empty:
        return []
    
    return df.to_dict(orient="records")

@app.get("/api/rankings")
def get_rankings(
    year: int = 2026,
    month: str = "Marzo",
    op: str = "Venta",
    level: str = "barrio",
    category: str = "Precio",
    district: str = "Todos"
):
    df = data.get_rankings(year, month, op, level, category, district)
    if df.empty:
        return []
    return df.to_dict(orient="records")

@app.get("/api/map")
def get_map(
    year: int = 2026,
    month: str = "Marzo",
    interest: str = "Compra-venta"
):
    df_dist, df_barrio = data.get_map_data(year, month, interest)
    return {
        "districts": df_dist.to_dict(orient="records") if not df_dist.empty else [],
        "neighborhoods": df_barrio.to_dict(orient="records") if not df_barrio.empty else []
    }

@app.get("/api/affordability")
def get_affordability(year: int = 2026, month: str = "Marzo", op: str = "alquiler"):
    df = data.get_affordability_data(year, month, op)
    if df.empty: return []
    return df.to_dict(orient="records")

@app.get("/api/seasonal-trend")
def api_seasonal_trend(anio: int = 2026, op: str = "alquiler"):
    return data.get_seasonal_averages(anio, op)

@app.get("/api/debug-path")
def debug_path():
    if os.getenv("ENVIRONMENT") == "production" or os.getenv("RENDER") == "true":
        raise HTTPException(status_code=404, detail="Endpoint no disponible en producción.")
    return {"db_path": data.DB_PATH, "backend_dir": data._BACKEND_DIR}

@app.get("/api/heatmap")
def api_heatmap(year: int = 2026, op: str = "alquiler", level: str = "distrito"):
    return data.get_heatmap_data(year, op, level)

@app.get("/api/scatter-opportunity")
def get_scatter_opportunity(year: int = 2026, month: str = "Marzo", op: str = "alquiler", level: str = "distrito"):
    df = data.get_scatter_opportunity_data(year, month, op, level)
    if df.empty: return []
    return df.to_dict(orient="records")

@app.get("/api/connectivity-analysis")
def get_connectivity_analysis(district: str = "Todos", barrio: str = "Todos"):
    return data.get_connectivity_analysis(district, barrio)

@app.get("/api/liquidity")
def get_liquidity(year: int = 2026, level: str = "distrito"):
    return data.get_liquidity_data(year, level)

@app.get("/api/interest-rate-impact")
def get_interest_rate_impact(district: str = "Todos", barrio: str = "Todos"):
    return data.get_interest_rate_impact_data(district, barrio)

@app.get("/api/risk-return-matrix")
def get_risk_return_matrix(
    year: int = 2026,
    month: str = "Marzo",
    level: str = "distrito",
    district: str = "Todos"
):
    return data.get_risk_return_matrix_data(level=level, district=district, year=year, month=month)

@app.get("/api/zone-liquidity")
def get_zone_liquidity(name: str, level: str = "distrito"):
    return data.get_zone_liquidity_data(name, level)



try:
    from ambi_rag import get_llm, get_rag_context
    from langchain_classic.memory import ConversationBufferWindowMemory
    from langchain_core.prompts import PromptTemplate
    from ambi_prompts import SYSTEM_PROMPT
    AMBI_AVAILABLE = True
except Exception:
    AMBI_AVAILABLE = False

class ChatRequest(BaseModel):
    message: str = Field(..., min_length=1, max_length=2000)
    session_id: str = Field(..., min_length=1, max_length=128)

class ChatResponse(BaseModel):
    response: str
    session_id: str
    context: Optional[Dict[str, Any]] = None

# Diccionarios para almacenar la memoria y contexto por sesión con límite máximo (anti-DoS)
active_memories: Dict[str, Any] = {}
active_contexts: Dict[str, Any] = {}
MAX_CHAT_SESSIONS = 500

def _guard_chat_sessions(new_session_id: str):
    """Garantiza que el número de sesiones en memoria no exceda el límite permitido."""
    if new_session_id not in active_memories and len(active_memories) >= MAX_CHAT_SESSIONS:
        # Desalojar la sesión más antigua
        oldest_key = next(iter(active_memories))
        active_memories.pop(oldest_key, None)
        active_contexts.pop(oldest_key, None)

def extract_context(message: str, current_context: dict) -> dict:
    new_context = current_context.copy()
    msg_lower = message.lower()
    
    # Year
    for year in [2023, 2024, 2025, 2026]:
        if str(year) in msg_lower:
            new_context["year"] = year
            break

    # Month
    for m_num, m_name in data.MONTH_NAMES.items():
        if m_name.lower() in msg_lower:
            new_context["month"] = m_name
            break
            
    # Operation
    if "alquiler" in msg_lower or "arrendar" in msg_lower:
        new_context["op"] = "alquiler"
    elif "venta" in msg_lower or "comprar" in msg_lower or "compra" in msg_lower:
        new_context["op"] = "venta"
    elif "inversion" in msg_lower or "rentabilidad" in msg_lower or "invertir" in msg_lower:
        new_context["op"] = "inversion"
        
    # District
    m_norm = msg_lower.replace('á','a').replace('é','e').replace('í','i').replace('ó','o').replace('ú','u').replace('ü','u')
    for district in data.get_districts():
        if district == "Todos": continue
        d_norm = district.lower().replace('á','a').replace('é','e').replace('í','i').replace('ó','o').replace('ú','u')
        if d_norm in m_norm:
            new_context["district"] = district
            new_context["barrio"] = "Todos"
            break
            
    # Barrio
    try:
        conn = data._conn()
        df = pd.read_sql("SELECT b.nombre as barrio, d.nombre as distrito FROM Dim_Barrio b JOIN Dim_Distrito d ON b.id_distrito = d.id_distrito", conn)
        conn.close()
        for idx, row in df.iterrows():
            b_norm = row['barrio'].lower().replace('á','a').replace('é','e').replace('í','i').replace('ó','o').replace('ú','u').replace('ü','u')
            if b_norm in m_norm:
                new_context["district"] = row['distrito']
                new_context["barrio"] = row['barrio']
                break
    except Exception as e:
        print("Error extrayendo barrio:", e)
            
    return new_context


@app.post("/api/chat", response_model=ChatResponse)
def chat_endpoint(request: ChatRequest):
    session_id = request.session_id
    user_message = request.message
    
    if not AMBI_AVAILABLE:
        return ChatResponse(
            response="El asistente conversacional AMBI se encuentra actualmente en fase de calibración técnica. Puedes explorar todas las métricas, comparativas y gráficos directamente en el Dashboard interactivo.",
            session_id=session_id,
            context=None
        )

    # Obtener o crear la memoria para esta sesión
    if session_id not in active_memories:
        _guard_chat_sessions(session_id)
        active_memories[session_id] = ConversationBufferWindowMemory(k=5, return_messages=False)
        active_contexts[session_id] = {"year": 2026, "month": "Marzo", "op": "alquiler", "district": "Todos", "barrio": "Todos"}
        
    memory = active_memories[session_id]
    
    # Actualizar el contexto basado en el mensaje
    current_context = active_contexts[session_id]
    new_context = extract_context(user_message, current_context)
    active_contexts[session_id] = new_context
    
    try:
        # Fetch KPI data to inject real-time context
        barrio_val = new_context.get("barrio", "Todos")
        chosen_month = new_context.get("month", "Marzo")
        p_m2, p_vivienda, v_mes, v_tri, v_anual, renta_media, sup_media, p_vivienda_venta, esfuerzo, estado, is_pred, rentabilidad, transactions = data.get_kpi_data(
            new_context["year"], chosen_month, new_context["op"].capitalize(), new_context["district"], barrio_val
        )
        
        # 1. KPI Context
        lugar = new_context['district'] if barrio_val == "Todos" else f"el barrio de {barrio_val} (Distrito {new_context['district']})"
        op_val = new_context["op"].lower()
        mes_info = f" (mes de {chosen_month})"
        if op_val == "alquiler":
            kpi_context = f"[DATOS REALES DEL DASHBOARD: Para el año {new_context['year']}{mes_info} en {lugar} (Alquiler): El precio medio del alquiler es {p_m2:.2f} €/m² al mes. El alquiler mensual promedio de una vivienda es {p_vivienda:.0f} €/mes. La variación anual del alquiler es {v_anual:.2f}%. La renta media anual de los hogares en la zona es {renta_media:.0f} €/año (que equivale a {renta_media/12:.0f} €/mes). El esfuerzo de alquiler es {esfuerzo:.1f}% de los ingresos del hogar. Estado del mercado de alquiler: {estado}.]"
        elif op_val == "inversion":
            kpi_context = f"[DATOS REALES DEL DASHBOARD: Para el año {new_context['year']}{mes_info} en {lugar} (Inversión): La rentabilidad bruta anual promedio es {p_m2*100:.2f}%. El ticket medio de inversión para comprar una vivienda es {p_vivienda:.0f} €. La variación anual del precio es {v_anual:.2f}%. La renta media anual del hogar es {renta_media:.0f} €/año. Los años de amortización (GRM) son {1/p_m2 if p_m2 > 0 else 0:.1f} años. Estado del mercado: {estado}.]"
        else: # compra o venta
            kpi_context = f"[DATOS REALES DEL DASHBOARD: Para el año {new_context['year']}{mes_info} en {lugar} ({op_val.capitalize()}): El precio medio de venta es {p_m2:.2f} €/m². El precio total medio de una vivienda de compraventa es {p_vivienda:.0f} €. La variación anual del precio de venta es {v_anual:.2f}%. La renta media anual del hogar en la zona es {renta_media:.0f} €/año. Los años de esfuerzo necesarios para comprar son {esfuerzo:.1f} años. Estado del mercado: {estado}.]"
        
        # 2. RAG Context (Filtro Inteligente)
        rag_context = get_rag_context(user_message, new_context["district"], barrio_val)
        
        # Combinar Contextos
        combined_context = f"{kpi_context}\n\n[TEXTOS SOBRE INFRAESTRUCTURA (Usa descripciones cualitativas)]\n{rag_context}"
        
        # Obtener Historial
        chat_history = memory.load_memory_variables({})["history"]
        
        # Preparar Prompt final
        prompt_template = PromptTemplate(template=SYSTEM_PROMPT, input_variables=["context", "chat_history", "question"])
        final_prompt = prompt_template.format(
            context=combined_context,
            chat_history=chat_history,
            question=user_message
        )
        
        # Llamar al LLM
        llm = get_llm()
        answer_text = llm.invoke(final_prompt)
        
        # Guardar en memoria
        memory.save_context({"input": user_message}, {"output": answer_text})
        
        # Post-procesamiento
        import re
        answer_text = re.sub(r'\.0(?!\d)', '', answer_text) # Quitar decimales innecesarios
        answer_text = answer_text.replace('*', '') # Quitar asteriscos de markdown

        return ChatResponse(response=answer_text, session_id=session_id, context=new_context)
    except Exception as e:
        import logging
        logging.getLogger("uvicorn.error").error(f"Error interno en chat conversacional: {e}", exc_info=True)
        return ChatResponse(
            response="El motor conversacional ha experimentado una incidencia puntual. Puedes consultar todas las métricas, comparativas y gráficos directamente en el Dashboard interactivo.",
            session_id=session_id,
            context=new_context
        )

@app.delete("/api/chat/session/{session_id}")
def clear_session(session_id: str):
    if session_id in active_memories:
        del active_memories[session_id]
    if session_id in active_contexts:
        del active_contexts[session_id]
    return {"status": "ok"}

# ── Endpoints de El Veredicto ──────────────────────────────────────────────
try:
    from backend.services.veredicto_engine import VeredictoRequest, VeredictoResponse, evaluar_inmueble
    from backend.services.portal_parser import parse_portal_url, PortalParsedData
    from backend.services.payment_service import (
        crear_sesion_checkout, procesar_webhook_stripe, verificar_token_descarga, confirmar_pago_y_generar_token
    )
    from backend.services.pdf_generator import generar_dossier_pdf
except ImportError:
    from services.veredicto_engine import VeredictoRequest, VeredictoResponse, evaluar_inmueble
    from services.portal_parser import parse_portal_url, PortalParsedData
    from services.payment_service import (
        crear_sesion_checkout, procesar_webhook_stripe, verificar_token_descarga, confirmar_pago_y_generar_token
    )
    from services.pdf_generator import generar_dossier_pdf


class ExtraerUrlRequest(BaseModel):
    url: str = Field(..., min_length=8, max_length=2048)


@app.post("/api/veredicto/extraer-url", response_model=PortalParsedData)
async def extraer_datos_url(payload: ExtraerUrlRequest):
    """
    Extrae de forma automatica precio, metros y barrio desde un enlace
    de Idealista o Fotocasa con tolerancia a bloqueos (modo hibrido).
    """
    return await parse_portal_url(payload.url)


@app.post("/api/veredicto/evaluar")
async def evaluar_veredicto(req: VeredictoRequest):
    """
    Evalua el precio de un inmueble frente al historico oficial del Ayuntamiento de Madrid.
    Soporta evaluacion directa por campos o complementada por URL.
    """
    precio = req.precio
    metros = req.metros or req.superficie
    barrio = req.barrio or req.distrito
    operacion = req.tipo_operacion or req.operacion or "Venta"
    estado_inm = req.estado_inmueble or req.estado

    # Si se aporta URL y faltan datos, intentar extraerlos
    if req.url and (precio is None or metros is None or not barrio):
        parsed = await parse_portal_url(req.url)
        if precio is None and parsed.precio:
            precio = parsed.precio
        if metros is None and parsed.metros:
            metros = parsed.metros
        if not barrio and parsed.barrio:
            barrio = parsed.barrio
        if parsed.operacion:
            operacion = parsed.operacion

        # Si aun faltan datos, devolver respuesta indicando que requiere completar campos
        if precio is None or metros is None or not barrio:
            return {
                "requiere_manual": True,
                "mensaje": parsed.error_mensaje or "Por favor, completa precio, metros y barrio para emitir el veredicto.",
                "datos_extraidos": {
                    "precio": precio,
                    "metros": metros,
                    "barrio": barrio,
                    "operacion": operacion,
                    "titulo": parsed.titulo
                }
            }

    if precio is None or metros is None or (not barrio and not req.id_barrio):
        raise HTTPException(
            status_code=400,
            detail="Se requieren precio (> 0), metros (> 0) y barrio o distrito para emitir el veredicto."
        )

    try:
        resultado = evaluar_inmueble(
            precio=precio,
            metros=metros,
            zona_str=barrio or "",
            operacion=operacion,
            estado_inmueble=estado_inm,
            ascensor=req.ascensor,
            id_barrio=req.id_barrio,
        )
        return resultado
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))


class CrearSesionPagoPayload(BaseModel):
    tipo: str = Field(default="dossier", pattern="^(dossier|suscripcion)$")
    datos_inmueble: Dict[str, Any]
    success_url: Optional[str] = Field(default=None, max_length=512)
    cancel_url: Optional[str] = Field(default=None, max_length=512)


@app.post("/api/veredicto/crear-sesion-pago")
def crear_sesion_pago_endpoint(payload: CrearSesionPagoPayload):
    """
    Inicia la pasarela de pago seguro en Stripe Checkout para la compra
    del Dossier Oficial de Negociacion (4,90 €) o Suscripcion Pro (19 €/mes).
    """
    success_url = payload.success_url or "https://dmiyc.com/madrid/veredicto"
    cancel_url = payload.cancel_url or "https://dmiyc.com/madrid/veredicto"
    try:
        sesion = crear_sesion_checkout(
            tipo=payload.tipo,
            datos_inmueble=payload.datos_inmueble,
            success_url=success_url,
            cancel_url=cancel_url
        )
        return sesion
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except Exception as e:
        logger.error(f"Error creando sesion de pago: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail="Error interno al iniciar la sesión de pago.")


@app.post("/api/veredicto/webhook")
async def webhook_stripe(request: Request):
    """
    Recibe notificaciones de Stripe tras la confirmacion del pago.
    """
    payload_bytes = await request.body()
    sig_header = request.headers.get("stripe-signature", "")
    try:
        resultado = procesar_webhook_stripe(payload_bytes, sig_header)
        return resultado
    except Exception as e:
        logger.warning(f"Webhook de Stripe rechazado: {e}")
        raise HTTPException(status_code=400, detail="Firma o payload de webhook inválido.")


@app.get("/api/veredicto/confirmar-sesion")
def confirmar_sesion_endpoint(session_id: str = Query(..., description="ID de sesión de Stripe Checkout")):
    """
    Verifica con Stripe si la sesión de pago ha sido completada y devuelve el token firmado de descarga.
    """
    token, datos, status = confirmar_pago_y_generar_token(session_id)
    if status != "paid" or not token:
        raise HTTPException(
            status_code=402,
            detail=f"El pago no ha sido confirmado por la pasarela (estado: {status})."
        )
    return {
        "status": "ok",
        "token": token,
        "datos": datos
    }


@app.get("/api/veredicto/descargar-dossier-gratis")
def descargar_dossier_pdf_gratis_endpoint(
    precio: float = Query(..., gt=0),
    metros: float = Query(..., gt=0),
    barrio: str = Query(...),
    operacion: str = Query("Venta"),
    estado_inmueble: Optional[str] = Query(None),
    ascensor: Optional[bool] = Query(None),
):
    """
    Genera y descarga gratuitamente el Informe de Negociacion en PDF de DMIYC.
    """
    try:
        veredicto = evaluar_inmueble(
            precio=precio,
            metros=metros,
            zona_str=barrio,
            operacion=operacion,
            estado_inmueble=estado_inmueble,
            ascensor=ascensor,
        )
        pdf_bytes = generar_dossier_pdf(veredicto, precio_total=precio, metros=metros)
        safe_barrio = re.sub(r"[^A-Za-z0-9_-]", "_", veredicto.barrio_nombre or "Madrid")
        nombre_archivo = f"DMIYC_Informe_Negociacion_{safe_barrio}.pdf"
        return Response(
            content=pdf_bytes,
            media_type="application/pdf",
            headers={
                "Content-Disposition": f'attachment; filename="{nombre_archivo}"',
                "Cache-Control": "no-cache"
            }
        )
    except Exception as e:
        logger.error(f"Error generando dossier gratuito: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail="Error interno al generar el informe PDF.")


@app.get("/api/veredicto/descargar-dossier")
def descargar_dossier_pdf_endpoint(token: str = Query(..., description="Token de descarga firmado")):
    """
    Descarga el archivo PDF del Dossier Oficial de Negociacion tras validar el token de pago.
    """
    datos = verificar_token_descarga(token)
    if not datos:
        raise HTTPException(
            status_code=403,
            detail="El enlace de descarga es invalido o ha expirado. Por favor, solicita un nuevo acceso."
        )

    try:
        precio = float(datos.get("precio", 350000))
        metros = float(datos.get("metros", 80))
        barrio = str(datos.get("barrio", "Goya"))
        operacion = str(datos.get("operacion", "Venta"))

        veredicto = evaluar_inmueble(
            precio=precio,
            metros=metros,
            zona_str=barrio,
            operacion=operacion
        )
        pdf_bytes = generar_dossier_pdf(veredicto, precio_total=precio, metros=metros)

        safe_barrio = re.sub(r"[^A-Za-z0-9_-]", "_", veredicto.barrio_nombre or "Madrid")
        nombre_archivo = f"Dossier_Negociacion_{safe_barrio}.pdf"
        return Response(
            content=pdf_bytes,
            media_type="application/pdf",
            headers={
                "Content-Disposition": f'attachment; filename="{nombre_archivo}"',
                "Cache-Control": "no-cache"
            }
        )
    except Exception as e:
        logger.error(f"Error generando dossier de pago: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail="Error interno al generar el dossier PDF.")


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8001)

