"""
backend/services/pdf_generator.py
Generador del Informe de Negociación Inmobiliaria de DMIYC en plantilla A4 vertical de 4 zonas (1 página).
"""
import io
import os
from datetime import datetime

from reportlab.lib.pagesizes import A4
from reportlab.lib import colors
from reportlab.lib.units import mm
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.platypus import (
    BaseDocTemplate, Frame, PageTemplate, Paragraph, Spacer, Table, TableStyle
)
from reportlab.graphics.shapes import Drawing, String
from reportlab.graphics.charts.barcharts import VerticalBarChart

from backend.services.veredicto_engine import VeredictoResponse

_SERVICES_DIR = os.path.dirname(os.path.abspath(__file__))
_ROOT_DIR = os.path.normpath(os.path.join(_SERVICES_DIR, "..", ".."))
_LOGO_PATH = os.path.join(_ROOT_DIR, "frontend", "public", "dmiyc-logo-blue-rounded.png")

# Colores de plantilla
C_TEXT = colors.HexColor("#0A192F")
C_ACCENT = colors.HexColor("#0891B2")
C_METHOD_BG = colors.HexColor("#F1F5F9")
C_BORDER = colors.HexColor("#E2E8F0")
C_MUTED = colors.HexColor("#475569")
C_LIGHT_ROW = colors.HexColor("#F8FAFC")

# Textos fijos centralizados (única fuente)
TEMPLATE_TEXTS = {
    "brand": "DMIYC",
    "doc_title": "Informe de Negociación",
    "como_se_calcula_title": "Cómo se calcula",
    "como_se_calcula_body": (
        "Referencia = precio medio por m² del barrio en el último periodo con dato, "
        "ajustada de forma orientativa por estado, ascensor y tamaño. El rango razonable "
        "depende de la fiabilidad de los datos."
    ),
    "fuentes_title": "Fuentes",
    "fuentes_body": (
        "Banco de Datos del Ayuntamiento de Madrid (datos facilitados por Idealista, "
        "precio de oferta observado). Último dato observado: {periodo}."
    ),
    "aviso_title": "Aviso importante",
    "aviso_body": (
        "Este informe es una guía informativa y orientativa. No es una tasación, ni "
        "asesoramiento financiero, de inversión o inmobiliario, ni una garantía de precio. "
        "Contrasta siempre la información con un profesional antes de tomar decisiones."
    ),
    "footer_tpl": "DMIYC · Inteligencia de Mercado Inmobiliario · dmiyc.com · privacidad@dmiyc.com · Informe generado el {fecha} · Página 1 de 1",
}


def _fmt_es(val: float, decimals: int = 2, signed: bool = False) -> str:
    """Formatea un numero en es-ES: miles con punto y decimales con coma."""
    abs_val = abs(val)
    s = f"{abs_val:,.{decimals}f}"
    s = s.replace(",", "X").replace(".", ",").replace("X", ".")
    if signed:
        return f"−{s}" if val < 0 else f"+{s}"
    return f"−{s}" if val < 0 else s


def _fmt_pct_es(val: float) -> str:
    if val == 0:
        return "0,0 %"
    return f"{_fmt_es(val, 1, signed=True)} %"


def _crear_grafica_comparativa(veredicto: VeredictoResponse, is_alquiler: bool, height_mm: float = 36.0) -> Drawing:
    """Genera grafica vectorial compacta de barras comparando inmueble, ref. ajustada, limites y Madrid."""
    drawing = Drawing(180 * mm, height_mm * mm)
    vals = [
        round(veredicto.precio_m2_inmueble, 2),
        round(veredicto.ref_ajustada, 2),
        round(veredicto.rango_bajo, 2),
        round(veredicto.rango_alto, 2),
        round(veredicto.media_madrid, 2),
    ]
    max_val = max(vals) if vals else 100
    y_max = max_val * 1.28 if max_val > 0 else 100

    v_str = (veredicto.veredicto or "").lower()
    if "debajo" in v_str:
        c_user = colors.HexColor("#059669")
    elif "línea" in v_str or "linea" in v_str:
        c_user = C_ACCENT
    elif "muy por encima" in v_str:
        c_user = colors.HexColor("#DC2626")
    else:
        c_user = colors.HexColor("#D97706")

    chart = VerticalBarChart()
    chart.x = 20 * mm
    chart.y = 7 * mm
    chart.height = max(18.0, height_mm - 13.0) * mm
    chart.width = 152 * mm
    chart.data = [vals]
    chart.categoryAxis.categoryNames = [
        "Tu inmueble",
        "Ref. ajustada",
        "Lím. inferior",
        "Lím. superior",
        "Media Madrid",
    ]
    chart.categoryAxis.labels.fontName = "Helvetica"
    chart.categoryAxis.labels.fontSize = 8
    chart.categoryAxis.labels.fillColor = C_TEXT
    chart.valueAxis.valueMin = 0
    chart.valueAxis.valueMax = y_max
    chart.valueAxis.labels.fontName = "Helvetica"
    chart.valueAxis.labels.fontSize = 8
    chart.valueAxis.labels.fillColor = C_MUTED
    chart.valueAxis.labelTextFormat = lambda v: _fmt_es(v, 1 if is_alquiler else 0)
    chart.bars[0].fillColor = C_ACCENT
    chart.bars[(0, 0)].fillColor = c_user
    chart.bars[(0, 1)].fillColor = C_TEXT
    chart.bars[(0, 2)].fillColor = C_ACCENT
    chart.bars[(0, 3)].fillColor = C_MUTED
    chart.bars[(0, 4)].fillColor = colors.HexColor("#94A3B8")
    chart.barLabels.nudge = 3
    chart.barLabelFormat = lambda v: _fmt_es(v, 2 if is_alquiler else 0)
    chart.barLabels.fontName = "Helvetica-Bold"
    chart.barLabels.fontSize = 8
    chart.barLabels.fillColor = C_TEXT

    drawing.add(String(2 * mm, (height_mm - 4.5) * mm, "Escala (€/m²)", fontName="Helvetica-Bold", fontSize=8, fillColor=C_MUTED))
    drawing.add(chart)
    return drawing


def generar_dossier_pdf(veredicto: VeredictoResponse, precio_total: float, metros: float) -> bytes:
    """
    Genera el PDF del Informe de Negociacion DMIYC en plantilla A4 vertical con 4 zonas fijas (1 pagina).
    """
    is_alquiler = getattr(veredicto, "operacion", "Venta").lower() == "alquiler"
    unidad_total = "€/mes" if is_alquiler else "€"
    dec_m2 = 2 if is_alquiler else 0
    fmt_m2 = lambda v: _fmt_es(v, dec_m2)

    meses_es = {
        "01": "enero", "02": "febrero", "03": "marzo", "04": "abril",
        "05": "mayo", "06": "junio", "07": "julio", "08": "agosto",
        "09": "septiembre", "10": "octubre", "11": "noviembre", "12": "diciembre"
    }
    p_parts = (veredicto.periodo_dato or "").split("-")
    periodo_txt = f"{meses_es.get(p_parts[1], p_parts[1])} {p_parts[0]}" if len(p_parts) == 2 else veredicto.periodo_dato

    fecha_hoy = datetime.now().strftime("%d/%m/%Y")
    ref_code = f"DMIYC-{int(datetime.now().timestamp())}"
    modalidad_txt = getattr(veredicto, "operacion", "Venta")

    styles = getSampleStyleSheet()
    style_body = ParagraphStyle("BodyStyle", parent=styles["Normal"], fontName="Helvetica", fontSize=8.5, leading=11, textColor=C_TEXT)
    style_section_title = ParagraphStyle("SectionTitle", parent=styles["Normal"], fontName="Helvetica-Bold", fontSize=10, leading=12.5, textColor=C_TEXT, spaceBefore=4, spaceAfter=3)
    style_cell_right = ParagraphStyle("CellRight", parent=style_body, alignment=2)
    style_footnote = ParagraphStyle("FootnoteStyle", parent=styles["Normal"], fontName="Helvetica-Oblique", fontSize=8, leading=10.5, textColor=C_MUTED)
    style_box_title = ParagraphStyle("BoxTitle", parent=styles["Normal"], fontName="Helvetica-Bold", fontSize=8.5, leading=10.5, textColor=C_TEXT, spaceAfter=2)
    style_box_body = ParagraphStyle("BoxBody", parent=styles["Normal"], fontName="Helvetica", fontSize=8, leading=10, textColor=C_MUTED)

    # Dimensiones de pagina A4 (210 x 297 mm) con margenes laterales 15 mm
    page_w, page_h = A4
    margin_x = 15 * mm
    content_w = page_w - 2 * margin_x  # 180 mm

    header_h = 22 * mm
    top_pad = 6 * mm
    header_bottom_y = page_h - top_pad - header_h  # 269 mm

    footer_h = 14 * mm
    footer_top_y = footer_h  # 14 mm

    method_h = 38 * mm
    method_bottom_y = footer_top_y + 3 * mm  # 17 mm
    method_top_y = method_bottom_y + method_h  # 55 mm

    body_bottom_y = method_top_y + 4 * mm  # 59 mm
    body_top_y = header_bottom_y - 4 * mm  # 265 mm
    body_h = body_top_y - body_bottom_y  # 206 mm

    def _draw_fixed_zones(canvas, doc):
        canvas.saveState()
        # Fondo blanco
        canvas.setFillColor(colors.white)
        canvas.rect(0, 0, page_w, page_h, stroke=0, fill=1)

        # ZONA 1: CABECERA FIJA (22 mm)
        logo_size = 11 * mm
        logo_y = header_bottom_y + (header_h - logo_size) / 2.0 + 1 * mm
        if os.path.exists(_LOGO_PATH):
            canvas.drawImage(_LOGO_PATH, margin_x, logo_y, width=logo_size, height=logo_size, mask="auto")
            brand_x = margin_x + logo_size + 3 * mm
        else:
            brand_x = margin_x

        canvas.setFillColor(C_TEXT)
        canvas.setFont("Helvetica-Bold", 13)
        canvas.drawString(brand_x, header_bottom_y + 10.5 * mm, TEMPLATE_TEXTS["brand"])
        canvas.setFillColor(C_ACCENT)
        canvas.setFont("Helvetica-Bold", 12)
        canvas.drawCentredString(page_w / 2.0, header_bottom_y + 10.5 * mm, TEMPLATE_TEXTS["doc_title"])

        canvas.setFillColor(C_TEXT)
        canvas.setFont("Helvetica", 8)
        right_x = page_w - margin_x
        canvas.drawRightString(right_x, header_bottom_y + 14.5 * mm, f"Fecha: {fecha_hoy}")
        canvas.drawRightString(right_x, header_bottom_y + 10.0 * mm, f"Ref: {ref_code}")
        canvas.drawRightString(right_x, header_bottom_y + 5.5 * mm, f"Modalidad: {modalidad_txt}")

        # Linea fina #0891B2 debajo de la cabecera
        canvas.setStrokeColor(C_ACCENT)
        canvas.setLineWidth(1.0)
        canvas.line(margin_x, header_bottom_y, page_w - margin_x, header_bottom_y)

        # ZONA 3: BLOQUE DE METODO Y AVISO (38 mm, fondo #F1F5F9, borde #E2E8F0)
        col_w = content_w / 3.0
        method_table_data = [[
            [Paragraph(TEMPLATE_TEXTS["como_se_calcula_title"], style_box_title),
             Paragraph(TEMPLATE_TEXTS["como_se_calcula_body"], style_box_body)],
            [Paragraph(TEMPLATE_TEXTS["fuentes_title"], style_box_title),
             Paragraph(TEMPLATE_TEXTS["fuentes_body"].format(periodo=periodo_txt), style_box_body)],
            [Paragraph(TEMPLATE_TEXTS["aviso_title"], style_box_title),
             Paragraph(TEMPLATE_TEXTS["aviso_body"], style_box_body)],
        ]]
        t_method = Table(method_table_data, colWidths=[col_w, col_w, col_w], rowHeights=[method_h])
        t_method.setStyle(TableStyle([
            ("BACKGROUND", (0, 0), (-1, -1), C_METHOD_BG),
            ("BOX", (0, 0), (-1, -1), 0.75, C_BORDER),
            ("LINEAFTER", (0, 0), (1, 0), 0.5, C_BORDER),
            ("VALIGN", (0, 0), (-1, -1), "TOP"),
            ("TOPPADDING", (0, 0), (-1, -1), 4),
            ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
            ("LEFTPADDING", (0, 0), (-1, -1), 6),
            ("RIGHTPADDING", (0, 0), (-1, -1), 6),
        ]))
        t_method.wrapOn(canvas, content_w, method_h)
        t_method.drawOn(canvas, margin_x, method_bottom_y)

        # ZONA 4: PIE FIJO (14 mm)
        canvas.setStrokeColor(C_BORDER)
        canvas.setLineWidth(0.6)
        canvas.line(margin_x, footer_top_y, page_w - margin_x, footer_top_y)
        canvas.setFillColor(C_MUTED)
        canvas.setFont("Helvetica", 8)
        canvas.drawCentredString(page_w / 2.0, footer_top_y - 6.5 * mm, TEMPLATE_TEXTS["footer_tpl"].format(fecha=fecha_hoy))

        canvas.restoreState()

    # ZONA 2: CUERPO FLEXIBLE
    v_str = (veredicto.veredicto or "").lower()
    sujeto = "El alquiler indicado" if is_alquiler else "El precio indicado"
    if "debajo" in v_str:
        c_veredicto_bg = colors.HexColor("#DCFCE7")
        c_veredicto_text = colors.HexColor("#166534")
        veredicto_label = "POR DEBAJO DE LA REFERENCIA"
        veredicto_frase = f"{sujeto} está por debajo del rango razonable para esta zona."
    elif "línea" in v_str or "linea" in v_str:
        c_veredicto_bg = colors.HexColor("#E0F2FE")
        c_veredicto_text = C_ACCENT
        veredicto_label = "EN LÍNEA CON LA ZONA"
        veredicto_frase = f"{sujeto} está en línea con lo habitual para esta zona."
    elif "muy por encima" in v_str:
        c_veredicto_bg = colors.HexColor("#FEE2E2")
        c_veredicto_text = colors.HexColor("#991B1B")
        veredicto_label = "MUY POR ENCIMA DE LA REFERENCIA"
        veredicto_frase = f"{sujeto} está muy por encima del rango razonable para esta zona."
    else:
        c_veredicto_bg = colors.HexColor("#FEF3C7")
        c_veredicto_text = colors.HexColor("#92400E")
        veredicto_label = "POR ENCIMA DE LA REFERENCIA"
        veredicto_frase = f"{sujeto} está por encima del rango razonable para esta zona."

    if veredicto.precio_m2_inmueble < veredicto.rango_bajo and veredicto.rango_bajo > 0:
        dist_pct = ((veredicto.rango_bajo - veredicto.precio_m2_inmueble) / veredicto.rango_bajo) * 100
        distancia_txt = f"Está un {_fmt_es(dist_pct, 1)} % por debajo del límite del rango"
    elif veredicto.precio_m2_inmueble > veredicto.rango_alto and veredicto.rango_alto > 0:
        dist_pct = ((veredicto.precio_m2_inmueble - veredicto.rango_alto) / veredicto.rango_alto) * 100
        distancia_txt = f"Está un {_fmt_es(dist_pct, 1)} % por encima del límite del rango"
    else:
        distancia_txt = "Está dentro del rango razonable"

    def _build_body_elements(chart_h_mm: float):
        elems = []

        # 1. Bloque de datos del inmueble en una fila de 4 celdas: Zona, Precio, Superficie (con media zona), Precio por m²
        zona_label = (
            f"{veredicto.distrito_nombre} (Distrito)"
            if veredicto.barrio_nombre == veredicto.distrito_nombre
            else f"{veredicto.barrio_nombre} ({veredicto.distrito_nombre})"
        )
        style_cell_label = ParagraphStyle("CL", parent=style_body, fontName="Helvetica-Bold", fontSize=8, leading=9.5, textColor=C_MUTED)
        style_cell_value = ParagraphStyle("CV", parent=style_body, fontName="Helvetica-Bold", fontSize=9.5, leading=11.5, textColor=C_TEXT)
        style_cell_sub = ParagraphStyle("CS", parent=style_body, fontName="Helvetica", fontSize=8, leading=9.5, textColor=C_MUTED)

        col_w4 = content_w / 4.0
        datos_row = [[
            [Paragraph("Zona", style_cell_label), Paragraph(zona_label, ParagraphStyle("ZV", parent=style_body, fontName="Helvetica-Bold", fontSize=8.5, leading=10.5, textColor=C_TEXT))],
            [Paragraph("Precio", style_cell_label), Paragraph(f"{_fmt_es(precio_total, 0)} {unidad_total}", style_cell_value)],
            [Paragraph("Superficie", style_cell_label), Paragraph(f"{_fmt_es(metros, 0)} m²", style_cell_value), Paragraph(f"media zona: {_fmt_es(veredicto.superficie_media, 1)} m²", style_cell_sub)],
            [Paragraph("Precio por m²", style_cell_label), Paragraph(f"{fmt_m2(veredicto.precio_m2_inmueble)} €/m²", style_cell_value)],
        ]]
        t_datos = Table(datos_row, colWidths=[col_w4] * 4)
        t_datos.setStyle(TableStyle([
            ("BOX", (0, 0), (-1, -1), 0.6, C_BORDER),
            ("LINEAFTER", (0, 0), (2, 0), 0.4, C_BORDER),
            ("BACKGROUND", (0, 0), (-1, -1), C_LIGHT_ROW),
            ("VALIGN", (0, 0), (-1, -1), "TOP"),
            ("TOPPADDING", (0, 0), (-1, -1), 4),
            ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
            ("LEFTPADDING", (0, 0), (-1, -1), 6),
            ("RIGHTPADDING", (0, 0), (-1, -1), 6),
        ]))
        elems.append(t_datos)
        elems.append(Spacer(1, 5))

        # 2. Veredicto: badge de color, frase corta y línea de distancia al rango
        style_badge = ParagraphStyle(
            "Badge", parent=styles["Normal"],
            fontName="Helvetica-Bold", fontSize=8.5, leading=10.5,
            textColor=colors.white, alignment=1
        )
        style_vfrase = ParagraphStyle(
            "VFrase", parent=styles["Normal"],
            fontName="Helvetica-Bold", fontSize=9.5, leading=12,
            textColor=C_TEXT, alignment=1
        )
        style_vdist = ParagraphStyle(
            "VDist", parent=styles["Normal"],
            fontName="Helvetica", fontSize=8.5, leading=11,
            textColor=C_MUTED, alignment=1
        )
        t_badge = Table([[Paragraph(veredicto_label, style_badge)]], colWidths=[72 * mm])
        t_badge.setStyle(TableStyle([
            ("BACKGROUND", (0, 0), (-1, -1), c_veredicto_text),
            ("TOPPADDING", (0, 0), (-1, -1), 2.5),
            ("BOTTOMPADDING", (0, 0), (-1, -1), 2.5),
            ("LEFTPADDING", (0, 0), (-1, -1), 8),
            ("RIGHTPADDING", (0, 0), (-1, -1), 8),
        ]))
        t_badge.hAlign = "CENTER"

        veredicto_rows = [
            [t_badge],
            [Paragraph(veredicto_frase, style_vfrase)],
            [Paragraph(distancia_txt, style_vdist)],
        ]
        t_veredicto = Table(veredicto_rows, colWidths=[content_w])
        t_veredicto.setStyle(TableStyle([
            ("BACKGROUND", (0, 0), (-1, -1), c_veredicto_bg),
            ("BOX", (0, 0), (-1, -1), 1.0, c_veredicto_text),
            ("ALIGN", (0, 0), (-1, -1), "CENTER"),
            ("TOPPADDING", (0, 0), (-1, -1), 3),
            ("BOTTOMPADDING", (0, 0), (-1, -1), 3),
            ("LEFTPADDING", (0, 0), (-1, -1), 8),
            ("RIGHTPADDING", (0, 0), (-1, -1), 8),
        ]))
        elems.append(t_veredicto)
        elems.append(Spacer(1, 5))

        # 3. Rango razonable para su superficie, destacado en una caja
        style_rango_lbl = ParagraphStyle("RL", parent=styles["Normal"], fontName="Helvetica-Bold", fontSize=8, leading=10, textColor=C_ACCENT, alignment=1)
        style_rango_val = ParagraphStyle("RV", parent=styles["Normal"], fontName="Helvetica-Bold", fontSize=11, leading=13.5, textColor=C_TEXT, alignment=1)
        style_rango_sub = ParagraphStyle("RS", parent=styles["Normal"], fontName="Helvetica", fontSize=8, leading=10, textColor=C_MUTED, alignment=1)
        rango_rows = [
            [Paragraph(f"RANGO RAZONABLE PARA {_fmt_es(metros, 0)} m²", style_rango_lbl)],
            [Paragraph(f"{_fmt_es(veredicto.rango_total_bajo, 0)} – {_fmt_es(veredicto.rango_total_alto, 0)} {unidad_total}", style_rango_val)],
            [Paragraph(f"Equivalente por superficie: {fmt_m2(veredicto.rango_bajo)} – {fmt_m2(veredicto.rango_alto)} €/m²", style_rango_sub)],
        ]
        t_rango = Table(rango_rows, colWidths=[content_w])
        t_rango.setStyle(TableStyle([
            ("BOX", (0, 0), (-1, -1), 1.0, C_ACCENT),
            ("BACKGROUND", (0, 0), (-1, -1), colors.HexColor("#ECFEFF")),
            ("TOPPADDING", (0, 0), (-1, -1), 2.5),
            ("BOTTOMPADDING", (0, 0), (-1, -1), 2.5),
            ("LEFTPADDING", (0, 0), (-1, -1), 8),
            ("RIGHTPADDING", (0, 0), (-1, -1), 8),
        ]))
        elems.append(t_rango)
        elems.append(Spacer(1, 5))

        # 4. Tabla de cálculo compacta
        aj = veredicto.ajustes or {}
        est_pct = aj.get("estado", {}).get("pct", 0.0)
        est_val = aj.get("estado", {}).get("valor", "no_indicado")
        est_txt = (
            "a reformar" if est_val == "a_reformar"
            else "reformado" if est_val == "reformado"
            else "buen estado" if est_val == "buen_estado"
            else "no indicado"
        )
        asc_pct = aj.get("ascensor", {}).get("pct", 0.0)
        asc_val = aj.get("ascensor", {}).get("valor", "no_indicado")
        asc_txt = "sí" if asc_val == "si" else "no" if asc_val == "no" else "no indicado"
        tam_pct = aj.get("tamano", {}).get("pct", 0.0)
        margen_pct_txt = f"±{_fmt_es(veredicto.margen_aplicado * 100, 1)} % sobre referencia" if getattr(veredicto, "margen_aplicado", 0) else "Según dispersión y fiabilidad"

        style_th = ParagraphStyle("TH", parent=style_body, fontName="Helvetica-Bold", fontSize=8, leading=10, textColor=colors.white)
        style_th_r = ParagraphStyle("THR", parent=style_th, alignment=2)
        comp_rows = [
            [Paragraph("Concepto", style_th), Paragraph("Detalle", style_th), Paragraph("Valor", style_th_r)],
            [Paragraph(f"Referencia base · {veredicto.barrio_nombre}", style_body), Paragraph(f"Precio de oferta observado ({periodo_txt})", style_body), Paragraph(f"{fmt_m2(veredicto.ref_base)} €/m²", style_cell_right)],
            [Paragraph(f"Ajuste por estado · {est_txt}", style_body), Paragraph("Sobre la referencia", style_body), Paragraph(_fmt_pct_es(est_pct), style_cell_right)],
            [Paragraph(f"Ajuste por ascensor · {asc_txt}", style_body), Paragraph("Sobre la referencia", style_body), Paragraph(_fmt_pct_es(asc_pct), style_cell_right)],
            [Paragraph(f"Ajuste por tamaño · media {_fmt_es(veredicto.superficie_media, 1)} m²", style_body), Paragraph("Sobre la referencia", style_body), Paragraph(_fmt_pct_es(tam_pct), style_cell_right)],
            [Paragraph("<b>Referencia ajustada</b>", style_body), Paragraph("Base calibrada orientativa", style_body), Paragraph(f"<b>{fmt_m2(veredicto.ref_ajustada)} €/m²</b>", style_cell_right)],
            [Paragraph("<b>Rango</b>", style_body), Paragraph(margen_pct_txt, style_body), Paragraph(f"<b>{fmt_m2(veredicto.rango_bajo)} – {fmt_m2(veredicto.rango_alto)} €/m²</b>", style_cell_right)],
        ]
        t_comp = Table(comp_rows, colWidths=[68 * mm, 72 * mm, 40 * mm])
        t_comp.setStyle(TableStyle([
            ("BACKGROUND", (0, 0), (-1, 0), C_TEXT),
            ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, C_LIGHT_ROW]),
            ("BACKGROUND", (0, 5), (-1, 5), colors.HexColor("#ECFEFF")),
            ("BOX", (0, 0), (-1, -1), 0.5, C_BORDER),
            ("INNERGRID", (0, 0), (-1, -1), 0.4, C_BORDER),
            ("TOPPADDING", (0, 0), (-1, -1), 2.5),
            ("BOTTOMPADDING", (0, 0), (-1, -1), 2.5),
            ("LEFTPADDING", (0, 0), (-1, -1), 5),
            ("RIGHTPADDING", (0, 0), (-1, -1), 5),
        ]))
        elems.append(t_comp)
        elems.append(Spacer(1, 2))
        elems.append(Paragraph("Ajustes orientativos, no medidos.", style_footnote))
        elems.append(Spacer(1, 5))

        # 5. Gráfica comparativa
        elems.append(Paragraph("Comparativa visual (€/m²)", ParagraphStyle("GTitle", parent=style_body, fontName="Helvetica-Bold", fontSize=8.5, leading=10.5, textColor=C_TEXT, spaceAfter=2)))
        elems.append(_crear_grafica_comparativa(veredicto, is_alquiler, height_mm=chart_h_mm))
        elems.append(Spacer(1, 4))

        # 6. Línea de fiabilidad
        fiabilidad = "media" if (is_alquiler and veredicto.confianza == "alta") else veredicto.confianza
        if is_alquiler:
            tx_txt = (
                f"indicador de liquidez residencial ({_fmt_es(veredicto.num_transacciones, 0)} compraventas "
                f"en {veredicto.barrio_nombre}, {veredicto.anio_transacciones}), al no publicarse conteo oficial de contratos de alquiler por barrio"
                if veredicto.num_transacciones is not None
                else f"muestra de oferta disponible en {veredicto.barrio_nombre} (sin conteo oficial de contratos de alquiler por barrio)"
            )
        else:
            tx_txt = (
                f"{_fmt_es(veredicto.num_transacciones, 0)} compraventas registradas en "
                f"{veredicto.barrio_nombre} ({veredicto.anio_transacciones})"
                if veredicto.num_transacciones is not None
                else f"datos limitados en {veredicto.barrio_nombre}"
            )
        elems.append(Paragraph(
            f"<b>Fiabilidad de la referencia:</b> {fiabilidad} · basada en {tx_txt}. "
            f"Precio de oferta observado hasta {periodo_txt} (Ayuntamiento de Madrid · Idealista). "
            f"No considera planta, orientación ni calidad concreta.",
            style_body
        ))
        return elems

    # Garantizar estrictamente 1 pagina: si el cuerpo excede body_h, reducir altura de grafica
    for chart_h in (36.0, 31.0, 26.0):
        buffer = io.BytesIO()
        body_frame = Frame(
            margin_x,
            body_bottom_y,
            content_w,
            body_h,
            leftPadding=0,
            rightPadding=0,
            topPadding=0,
            bottomPadding=0,
            id="body_frame"
        )
        doc = BaseDocTemplate(
            buffer,
            pagesize=A4,
            title=f"{TEMPLATE_TEXTS['doc_title']} - {TEMPLATE_TEXTS['brand']}",
            author=TEMPLATE_TEXTS["brand"],
            pageTemplates=[PageTemplate(id="main", frames=[body_frame], onPage=_draw_fixed_zones)]
        )
        doc.build(_build_body_elements(chart_h))
        if doc.page <= 1:
            buffer.seek(0)
            return buffer.getvalue()

    buffer.seek(0)
    return buffer.getvalue()
