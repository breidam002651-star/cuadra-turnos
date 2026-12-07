"""Pasa un mensaje de WhatsApp a JSON. No calcula turnos."""

from __future__ import annotations

import json
import os
import re
import urllib.request
from datetime import date, timedelta

WEEKDAYS = {
    "lunes": 0,
    "martes": 1,
    "miercoles": 2,
    "miércoles": 2,
    "jueves": 3,
    "viernes": 4,
    "sabado": 5,
    "sábado": 5,
    "domingo": 6,
}

SYSTEM_PROMPT = (
    "Clasifica un mensaje de novedad laboral. Responde solo JSON, sin texto extra. "
    'Forma: {"intent":"ausencia|cambio|consulta|desconocido","date":"YYYY-MM-DD o null","shift":"manana|tarde|noche o null"}. '
    "Hoy es {today}. No inventes personas ni horarios."
)


def fold(text: str) -> str:
    table = str.maketrans("áéíóúüñ", "aeiouun")
    return text.lower().translate(table)


def parse_message(text: str, today: date | None = None) -> dict:
    today = today or date.today()
    raw = (text or "").strip()
    low = fold(raw)
    intent = "desconocido"
    if any(token in low for token in ("no puedo", "no voy", "falto", "enferm", "incapac", "permiso", "ausente", "no trabajo")):
        intent = "ausencia"
    elif any(token in low for token in ("cambio", "cambiar", "permut", "reemplazo")):
        intent = "cambio"
    elif any(token in low for token in ("horario", "cuando trabajo", "que turno", "mi malla", "mis turnos", "cuando me toca")):
        intent = "consulta"

    cleaned = low
    shift = None
    for label, phrases in (
        ("noche", ("turno de la noche", "turno noche", "en la noche")),
        ("tarde", ("turno de la tarde", "turno tarde", "en la tarde")),
        ("manana", ("turno de la manana", "turno manana", "en la manana")),
    ):
        if any(phrase in cleaned for phrase in phrases):
            shift = label
            for phrase in phrases:
                cleaned = cleaned.replace(phrase, " ")

    found = _date_from_text(cleaned, today)
    if intent == "desconocido" and found and shift:
        intent = "cambio"
    confidence = "alta" if intent != "desconocido" and (found or intent == "consulta") else "baja"
    parsed = {
        "intent": intent,
        "date": found.isoformat() if found else None,
        "shift": shift,
        "confidence": confidence,
    }
    if confidence == "baja" and os.environ.get("LLM_API_KEY"):
        refined = _ask_model(raw, today)
        if refined:
            return refined
    return parsed


def _date_from_text(low: str, today: date) -> date | None:
    iso = re.search(r"(20\d{2})-(\d{2})-(\d{2})", low)
    if iso:
        return _safe_date(int(iso.group(1)), int(iso.group(2)), int(iso.group(3)))
    numeric = re.search(r"\b(\d{1,2})[/-](\d{1,2})(?:[/-](\d{2,4}))?\b", low)
    if numeric:
        year = today.year
        if numeric.group(3):
            year = int(numeric.group(3))
            if year < 100:
                year += 2000
        return _safe_date(year, int(numeric.group(2)), int(numeric.group(1)))
    if "pasado manana" in low:
        return today + timedelta(days=2)
    if re.search(r"\bmanana\b", low):
        return today + timedelta(days=1)
    if re.search(r"\bhoy\b", low):
        return today
    for name, index in WEEKDAYS.items():
        if fold(name) in low:
            delta = (index - today.weekday()) % 7
            return today + timedelta(days=delta)
    return None


def _safe_date(year: int, month: int, day: int) -> date | None:
    try:
        return date(year, month, day)
    except ValueError:
        return None


def _ask_model(text: str, today: date) -> dict | None:
    provider = os.environ.get("LLM_PROVIDER", "gemini").lower()
    try:
        if provider == "deepseek":
            content = _deepseek(text, today)
        else:
            content = _gemini(text, today)
    except Exception:
        return None
    return _read_json(content)


def _gemini(text: str, today: date) -> str:
    model = os.environ.get("LLM_MODEL", "gemini-2.0-flash")
    key = os.environ["LLM_API_KEY"]
    url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent?key={key}"
    body = {
        "contents": [{"parts": [{"text": SYSTEM_PROMPT.format(today=today.isoformat()) + "\nMensaje: " + text[:500]}]}],
        "generationConfig": {"temperature": 0, "maxOutputTokens": 80},
    }
    request = urllib.request.Request(url, data=json.dumps(body).encode(), headers={"content-type": "application/json"})
    with urllib.request.urlopen(request, timeout=12) as response:
        payload = json.loads(response.read().decode())
    return payload["candidates"][0]["content"]["parts"][0]["text"]


def _deepseek(text: str, today: date) -> str:
    model = os.environ.get("LLM_MODEL", "deepseek-chat")
    request = urllib.request.Request(
        "https://api.deepseek.com/chat/completions",
        data=json.dumps(
            {
                "model": model,
                "temperature": 0,
                "max_tokens": 80,
                "messages": [
                    {"role": "system", "content": SYSTEM_PROMPT.format(today=today.isoformat())},
                    {"role": "user", "content": text[:500]},
                ],
            }
        ).encode(),
        headers={
            "content-type": "application/json",
            "authorization": f"Bearer {os.environ['LLM_API_KEY']}",
        },
    )
    with urllib.request.urlopen(request, timeout=12) as response:
        payload = json.loads(response.read().decode())
    return payload["choices"][0]["message"]["content"]


def _read_json(content: str) -> dict | None:
    match = re.search(r"\{.*\}", content, re.S)
    if not match:
        return None
    try:
        data = json.loads(match.group(0))
    except json.JSONDecodeError:
        return None
    intent = data.get("intent")
    if intent not in {"ausencia", "cambio", "consulta", "desconocido"}:
        return None
    shift = data.get("shift")
    if shift not in {None, "manana", "tarde", "noche"}:
        shift = None
    day = data.get("date")
    if day in ("null", ""):
        day = None
    if day is not None and not re.fullmatch(r"20\d{2}-\d{2}-\d{2}", str(day)):
        day = None
    return {"intent": intent, "date": day, "shift": shift, "confidence": "modelo"}
