"""API del motor y del webhook. El solver no usa el modelo de lenguaje."""

from __future__ import annotations

import hashlib
import hmac
import json
import os
import urllib.parse
import urllib.request
from datetime import date

from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import PlainTextResponse

from parser import parse_message
from solver import rebalance, solve

app = FastAPI(title="Cuadra", version="1.0.0")
origins = [item.strip() for item in os.environ.get("CORS_ORIGINS", "*").split(",") if item.strip()]
app.add_middleware(
    CORSMiddleware,
    allow_origins=origins or ["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


def _authorized(request: Request) -> None:
    expected = os.environ.get("SOLVER_API_KEY")
    if expected and request.headers.get("x-api-key") != expected:
        raise HTTPException(status_code=401, detail="Llave del motor inválida")


@app.get("/health")
def health() -> dict:
    return {"ok": True, "solver": "ortools"}


@app.post("/solve")
async def solve_route(request: Request) -> dict:
    _authorized(request)
    payload = await request.json()
    return solve(payload)


@app.post("/rebalance")
async def rebalance_route(request: Request) -> dict:
    _authorized(request)
    payload = await request.json()
    return rebalance(payload, payload["employee_id"], payload["date"])


@app.post("/parse")
async def parse_route(request: Request) -> dict:
    body = await request.json()
    today = date.fromisoformat(body["today"]) if body.get("today") else date.today()
    return parse_message(body.get("text") or "", today)


@app.get("/webhook/whatsapp")
async def verify(request: Request) -> PlainTextResponse:
    mode = request.query_params.get("hub.mode")
    token = request.query_params.get("hub.verify_token")
    challenge = request.query_params.get("hub.challenge", "")
    if mode == "subscribe" and token == os.environ.get("WHATSAPP_VERIFY_TOKEN"):
        return PlainTextResponse(challenge)
    raise HTTPException(status_code=403, detail="Verificación rechazada")


@app.post("/webhook/whatsapp")
async def incoming(request: Request) -> dict:
    raw = await request.body()
    secret = os.environ.get("WHATSAPP_APP_SECRET")
    signature = request.headers.get("x-hub-signature-256", "")
    if secret:
        expected = "sha256=" + hmac.new(secret.encode(), raw, hashlib.sha256).hexdigest()
        if not hmac.compare_digest(expected, signature):
            raise HTTPException(status_code=401, detail="Firma inválida")
    try:
        payload = json.loads(raw.decode() or "{}")
    except json.JSONDecodeError:
        raise HTTPException(status_code=400, detail="JSON inválido")
    handled = []
    for entry in payload.get("entry") or []:
        for change in entry.get("changes") or []:
            value = change.get("value") or {}
            for message in value.get("messages") or []:
                if message.get("type") not in (None, "text"):
                    continue
                phone = _e164(message.get("from") or "")
                text = ((message.get("text") or {}).get("body")) or ""
                handled.append(_handle_message(phone, text, message.get("id")))
    return {"received": len(handled), "results": handled}


def _handle_message(phone: str, text: str, message_id: str | None) -> dict:
    employee = _find_employee(phone)
    if not employee:
        return {"phone": phone, "status": "numero_desconocido"}
    parsed = parse_message(text, date.today())
    proposal = None
    status = "consultado" if parsed["intent"] == "consulta" else "pendiente"
    if parsed["intent"] in {"ausencia", "cambio"} and parsed.get("date"):
        proposal = _proposal(employee, parsed)
    _insert_incident(employee, phone, text, parsed, status, proposal, message_id)
    reply = _reply(employee, parsed, proposal)
    _send_whatsapp(phone, reply)
    return {"phone": phone, "employee_id": employee["id"], "parsed": parsed, "status": status}


def _proposal(employee: dict, parsed: dict) -> dict | None:
    company = _rest(
        "companies",
        {"id": f"eq.{employee['company_id']}", "select": "*"},
    )
    if not company:
        return None
    rules = company[0]
    employees = _rest(
        "employees",
        {"company_id": f"eq.{employee['company_id']}", "active": "eq.true", "select": "*"},
    ) or []
    shifts = _rest(
        "shift_templates",
        {"company_id": f"eq.{employee['company_id']}", "active": "eq.true", "select": "*"},
    ) or []
    if not shifts:
        return None
    week_start = _monday(parsed["date"])
    schedules = _rest(
        "schedules",
        {
            "company_id": f"eq.{employee['company_id']}",
            "work_date": f"gte.{week_start}",
            "select": "employee_id,work_date,shift_template_id",
        },
    ) or []
    payload = {
        "week_start": week_start,
        "days": 7,
        "max_weekly_hours": rules["max_weekly_hours"],
        "min_rest_hours": rules["min_rest_hours"],
        "min_rest_days": rules["min_rest_days"],
        "shifts": [
            {
                "id": item["id"],
                "name": item["name"],
                "start": item["start_time"][:5],
                "end": item["end_time"][:5],
                "hours": int(item["hours"]),
                "night": item["night"],
            }
            for item in shifts
        ],
        "employees": [
            {
                "id": item["id"],
                "full_name": item["full_name"],
                "role": item["role_name"],
                "active": True,
                "blocked": [],
            }
            for item in employees
        ],
        "current": [
            {
                "employee_id": item["employee_id"],
                "date": item["work_date"],
                "shift_id": item["shift_template_id"],
            }
            for item in schedules
        ],
        "time_limit_seconds": 8,
    }
    blocks = _rest(
        "availability_blocks",
        {"company_id": f"eq.{employee['company_id']}", "select": "employee_id,work_date"},
    ) or []
    by_employee: dict[str, list[str]] = {}
    for block in blocks:
        by_employee.setdefault(block["employee_id"], []).append(block["work_date"])
    for item in payload["employees"]:
        item["blocked"] = by_employee.get(item["id"], [])
    result = rebalance(payload, employee["id"], parsed["date"])
    replacement = next(
        (
            row
            for row in result["assignments"]
            if row["date"] == parsed["date"] and row["shift_id"] == _shift_of(schedules, employee["id"], parsed["date"])
            and row["employee_id"] != employee["id"]
        ),
        None,
    )
    return {"coverage_gaps": result["coverage_gaps"], "replacement": replacement, "engine": result["engine"]}


def _shift_of(schedules: list[dict], employee_id: str, day: str) -> str | None:
    for item in schedules:
        if item["employee_id"] == employee_id and item["work_date"] == day:
            return item["shift_template_id"]
    return None


def _reply(employee: dict, parsed: dict, proposal: dict | None) -> str:
    if parsed["intent"] == "consulta":
        return f"Hola {employee['full_name'].split()[0]}. Tu coordinador publica la malla en Cuadra. Si ya estás de turno, el tablero es la fuente."
    if parsed["intent"] == "ausencia" and parsed.get("date"):
        extra = " Hay un reemplazo posible." if proposal and proposal.get("replacement") else " Quedó pendiente de confirmación."
        return f"Registré tu ausencia para el {parsed['date']}." + extra
    if parsed["intent"] == "cambio" and parsed.get("date"):
        return f"Registré la solicitud de cambio para el {parsed['date']}. Un coordinador la revisa."
    return "Recibí tu mensaje. Escríbelo con el día, por ejemplo: no puedo ir mañana."


def _find_employee(phone: str) -> dict | None:
    if not _configured():
        return None
    rows = _rest(
        "employees",
        {"phone_e164": f"eq.{phone}", "active": "eq.true", "select": "id,company_id,full_name,role_name,phone_e164"},
    )
    return rows[0] if rows else None


def _insert_incident(employee, phone, text, parsed, status, proposal, message_id) -> None:
    if not _configured():
        return
    _rest(
        "incidents_log",
        method="POST",
        body={
            "company_id": employee["company_id"],
            "employee_id": employee["id"],
            "phone_e164": phone,
            "channel": "whatsapp",
            "raw_message": text[:2000],
            "parsed": parsed,
            "status": status,
            "proposal": proposal,
            "wa_message_id": message_id,
        },
    )


def _send_whatsapp(phone: str, text: str) -> None:
    token = os.environ.get("WHATSAPP_TOKEN")
    phone_id = os.environ.get("WHATSAPP_PHONE_NUMBER_ID")
    if not token or not phone_id:
        return
    body = {"messaging_product": "whatsapp", "to": phone.replace("+", ""), "type": "text", "text": {"body": text[:1000]}}
    request = urllib.request.Request(
        f"https://graph.facebook.com/v21.0/{phone_id}/messages",
        data=json.dumps(body).encode(),
        headers={"authorization": f"Bearer {token}", "content-type": "application/json"},
    )
    try:
        urllib.request.urlopen(request, timeout=10).read()
    except Exception:
        return


def _configured() -> bool:
    return bool(os.environ.get("SUPABASE_URL") and os.environ.get("SUPABASE_SERVICE_ROLE_KEY"))


def _rest(table: str, query: dict | None = None, method: str = "GET", body: dict | None = None) -> list | None:
    if not _configured():
        return None
    base = os.environ["SUPABASE_URL"].rstrip("/") + f"/rest/v1/{table}"
    if query and method == "GET":
        base += "?" + urllib.parse.urlencode(query)
    data = json.dumps(body).encode() if body is not None else None
    request = urllib.request.Request(
        base,
        data=data,
        method=method,
        headers={
            "apikey": os.environ["SUPABASE_SERVICE_ROLE_KEY"],
            "authorization": f"Bearer {os.environ['SUPABASE_SERVICE_ROLE_KEY']}",
            "content-type": "application/json",
            "prefer": "return=representation",
        },
    )
    try:
        with urllib.request.urlopen(request, timeout=12) as response:
            raw = response.read().decode()
            return json.loads(raw) if raw else []
    except Exception:
        return None


def _e164(value: str) -> str:
    digits = "".join(ch for ch in value if ch.isdigit())
    if digits.startswith("57") and len(digits) == 12:
        return "+" + digits
    if len(digits) == 10:
        return "+57" + digits
    return "+" + digits if digits else value


def _monday(iso: str) -> str:
    day = date.fromisoformat(iso)
    return (day.fromordinal(day.toordinal() - day.weekday())).isoformat()
