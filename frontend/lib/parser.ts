export type ParsedMessage = {
  intent: "ausencia" | "cambio" | "consulta" | "desconocido";
  date: string | null;
  shift: "manana" | "tarde" | "noche" | null;
  confidence: "alta" | "baja";
};

const WEEKDAYS: Record<string, number> = {
  lunes: 0,
  martes: 1,
  miercoles: 2,
  jueves: 3,
  viernes: 4,
  sabado: 5,
  domingo: 6,
};

function fold(text: string) {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

function iso(day: Date) {
  return day.toISOString().slice(0, 10);
}

export function parseMessage(text: string, todayIso: string): ParsedMessage {
  const today = new Date(`${todayIso}T00:00:00Z`);
  const low = fold(text.trim());
  let intent: ParsedMessage["intent"] = "desconocido";
  if (["no puedo", "no voy", "falto", "enferm", "incapac", "permiso", "ausente", "no trabajo"].some((token) => low.includes(token))) {
    intent = "ausencia";
  } else if (["cambio", "cambiar", "permut", "reemplazo"].some((token) => low.includes(token))) {
    intent = "cambio";
  } else if (["horario", "cuando trabajo", "que turno", "mi malla", "mis turnos", "cuando me toca"].some((token) => low.includes(token))) {
    intent = "consulta";
  }

  let cleaned = low;
  let shift: ParsedMessage["shift"] = null;
  const phrases: [ParsedMessage["shift"], string[]][] = [
    ["noche", ["turno de la noche", "turno noche", "en la noche"]],
    ["tarde", ["turno de la tarde", "turno tarde", "en la tarde"]],
    ["manana", ["turno de la manana", "turno manana", "en la manana"]],
  ];
  for (const [label, list] of phrases) {
    if (list.some((phrase) => cleaned.includes(phrase))) {
      shift = label;
      for (const phrase of list) cleaned = cleaned.replaceAll(phrase, " ");
    }
  }

  const found = dateFrom(cleaned, today);
  if (intent === "desconocido" && found && shift) intent = "cambio";
  const confidence = intent !== "desconocido" && (found || intent === "consulta") ? "alta" : "baja";
  return { intent, date: found ? iso(found) : null, shift, confidence };
}

function dateFrom(low: string, today: Date) {
  const isoMatch = low.match(/(20\d{2})-(\d{2})-(\d{2})/);
  if (isoMatch) return safeDate(Number(isoMatch[1]), Number(isoMatch[2]), Number(isoMatch[3]));
  const numeric = low.match(/\b(\d{1,2})[/-](\d{1,2})(?:[/-](\d{2,4}))?\b/);
  if (numeric) {
    let year = today.getUTCFullYear();
    if (numeric[3]) {
      year = Number(numeric[3]);
      if (year < 100) year += 2000;
    }
    return safeDate(year, Number(numeric[2]), Number(numeric[1]));
  }
  if (low.includes("pasado manana")) return addDays(today, 2);
  if (/\bmanana\b/.test(low)) return addDays(today, 1);
  if (/\bhoy\b/.test(low)) return today;
  for (const [name, index] of Object.entries(WEEKDAYS)) {
    if (low.includes(name)) {
      const mondayIndex = (today.getUTCDay() + 6) % 7;
      return addDays(today, (index - mondayIndex + 7) % 7);
    }
  }
  return null;
}

function addDays(day: Date, count: number) {
  const next = new Date(day);
  next.setUTCDate(day.getUTCDate() + count);
  return next;
}

function safeDate(year: number, month: number, day: number) {
  const value = new Date(Date.UTC(year, month - 1, day));
  if (value.getUTCFullYear() !== year || value.getUTCMonth() !== month - 1 || value.getUTCDate() !== day) return null;
  return value;
}
