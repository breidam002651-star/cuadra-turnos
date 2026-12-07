"use client";

import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { demoState } from "./demo";
import { addIso } from "./dates";
import { parseMessage } from "./parser";
import { rebalance, solveGreedy, type SolveInput, type SolveResult } from "./solver";
import type { AppState, Cell, Employee, Incident, Session } from "./types";

const KEY = "cuadra-malla-v1";

type Store = {
  state: AppState;
  ready: boolean;
  login: (session: Session) => void;
  logout: () => void;
  loadDemo: () => void;
  createCompany: (company: AppState["company"]) => void;
  saveRules: (company: AppState["company"], demand: AppState["demand"]) => void;
  saveEmployee: (employee: Employee) => void;
  removeEmployee: (id: string) => void;
  importEmployees: (rows: Employee[]) => void;
  toggleActive: (id: string) => void;
  blockDay: (id: string, day: string) => void;
  generate: (weekStart: string, days?: number) => Promise<SolveResult>;
  setCell: (employeeId: string, date: string, shiftId: string | null) => string | null;
  simulate: (text: string, today: string, employeeId?: string) => Incident;
  approve: (id: string) => Promise<string>;
  reject: (id: string) => void;
  clearNotice: () => void;
};

const Ctx = createContext<Store | null>(null);

export function Provider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AppState>(demoState);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const saved = localStorage.getItem(KEY);
    if (saved) {
      try {
        setState({ ...demoState, ...JSON.parse(saved), remote: false });
      } catch {
        setState(demoState);
      }
    }
    setReady(true);
  }, []);

  useEffect(() => {
    if (ready) localStorage.setItem(KEY, JSON.stringify(state));
  }, [ready, state]);

  const api = useMemo<Store>(() => {
    const patch = (recipe: (current: AppState) => AppState) => setState((current) => recipe(current));

    return {
      state,
      ready,
      clearNotice: () => patch((current) => ({ ...current, notice: "" })),
      login: (session) => patch((current) => ({ ...current, session, notice: "" })),
      logout: () => patch((current) => ({ ...current, session: null })),
      loadDemo: () => {
        const next = { ...demoState, session: adminSession() };
        setState(next);
        localStorage.setItem(KEY, JSON.stringify(next));
      },
      createCompany: (company) =>
        patch((current) => ({
          ...current,
          company,
          employees: [],
          assignments: [],
          incidents: [],
          demand: {},
          session: { role: "admin", name: "Administrador", area: "", employeeId: "" },
          notice: "Empresa creada en este navegador. Carga el personal para armar la primera malla.",
        })),
      saveRules: (company, demand) => patch((current) => ({ ...current, company, demand, notice: "Reglas guardadas." })),
      saveEmployee: (employee) =>
        patch((current) => {
          const employees = current.employees.some((item) => item.id === employee.id)
            ? current.employees.map((item) => (item.id === employee.id ? employee : item))
            : [...current.employees, employee];
          return { ...current, employees, notice: `${employee.fullName} quedó guardado.` };
        }),
      removeEmployee: (id) =>
        patch((current) => ({
          ...current,
          employees: current.employees.filter((item) => item.id !== id),
          assignments: current.assignments.filter((item) => item.employeeId !== id),
          notice: "Referencia de personal eliminada.",
        })),
      importEmployees: (rows) =>
        patch((current) => {
          const known = new Map(current.employees.map((item) => [item.phone || item.fullName.toLowerCase(), item]));
          const employees = [...current.employees];
          let added = 0;
          for (const row of rows) {
            const key = row.phone || row.fullName.toLowerCase();
            const previous = known.get(key);
            if (previous) {
              const index = employees.findIndex((item) => item.id === previous.id);
              employees[index] = { ...previous, ...row, id: previous.id, blocked: previous.blocked };
            } else {
              employees.push(row);
              known.set(key, row);
              added += 1;
            }
          }
          return { ...current, employees, notice: `Importación lista. ${added} personas nuevas, ${rows.length - added} actualizadas.` };
        }),
      toggleActive: (id) =>
        patch((current) => ({
          ...current,
          employees: current.employees.map((item) => (item.id === id ? { ...item, active: !item.active } : item)),
        })),
      blockDay: (id, day) =>
        patch((current) => ({
          ...current,
          employees: current.employees.map((item) =>
            item.id === id
              ? { ...item, blocked: item.blocked.includes(day) ? item.blocked.filter((value) => value !== day) : [...item.blocked, day] }
              : item,
          ),
          assignments: current.assignments.filter((item) => !(item.employeeId === id && item.date === day)),
          notice: "Bloqueo actualizado. Esa fecha no entra al solver.",
        })),
      generate: async (weekStart, days = 7) => {
        let assignments = state.assignments;
        let last: SolveResult | null = null;
        const weeks = Math.max(1, Math.ceil(days / 7));
        for (let week = 0; week < weeks; week += 1) {
          const start = addIso(weekStart, week * 7);
          const span = Math.min(7, days - week * 7);
          const snapshot = { ...state, assignments };
          const result = await runSolver(toInput(snapshot, start, span));
          last = result;
          const dates = new Set(Array.from({ length: span }, (_, index) => addIso(start, index)));
          const kept = assignments.filter((item) => !dates.has(item.date) || item.pinned);
          const pinned = new Set(kept.filter((item) => dates.has(item.date)).map((item) => `${item.employeeId}|${item.date}`));
          const fresh: Cell[] = result.assignments
            .filter((item) => dates.has(item.date) && !pinned.has(`${item.employee_id}|${item.date}`))
            .map((item) => ({ employeeId: item.employee_id, date: item.date, shiftId: item.shift_id }));
          assignments = [...kept, ...fresh];
        }
        const gaps = last?.coverage_gaps.length ?? 0;
        const engine = last?.engine ?? "greedy";
        setState((current) => ({
          ...current,
          assignments,
          notice: gaps
            ? `Malla ${engine === "ortools" ? "exacta" : "generada"} con huecos de cobertura. Revisa la demanda o el personal activo.`
            : `Malla ${engine === "ortools" ? "exacta" : "generada"} sin huecos de cobertura.`,
        }));
        return last ?? solveGreedy(toInput(state, weekStart, 7));
      },
      setCell: (employeeId, date, shiftId) => {
        const problem = shiftId ? invalidAssignment(state, employeeId, date, shiftId) : null;
        if (problem) {
          patch((current) => ({ ...current, notice: problem }));
          return problem;
        }
        patch((current) => ({
          ...current,
          notice: "",
          assignments: [
            ...current.assignments.filter((item) => !(item.employeeId === employeeId && item.date === date)),
            ...(shiftId ? [{ employeeId, date, shiftId, pinned: true }] : []),
          ],
        }));
        return null;
      },
      simulate: (text, today, employeeId) => {
        const parsed = parseMessage(text, today);
        const incident: Incident = {
          id: crypto.randomUUID(),
          employeeId: employeeId || state.session?.employeeId || state.employees[0]?.id || "",
          channel: "whatsapp",
          raw: text,
          parsed,
          status: parsed.intent === "consulta" ? "consultado" : "pendiente",
          createdAt: new Date().toISOString(),
          note: "",
        };
        patch((current) => ({ ...current, incidents: [incident, ...current.incidents], notice: "Mensaje interpretado. No se movió ningún turno." }));
        return incident;
      },
      approve: async (id) => {
        const incident = state.incidents.find((item) => item.id === id);
        if (!incident) return "La novedad ya no está.";
        if (!incident.parsed.date) {
          patch((current) => ({ ...current, notice: "Ese mensaje no trae una fecha. Pídela antes de aprobar." }));
          return "Sin fecha";
        }
        const weekStart = mondayOfIso(incident.parsed.date);
        const input = toInput(state, weekStart, 7);
        input.mode = "rebalance";
        input.current = inputAssignments(state, weekStart, 7);
        input.employee_id = incident.employeeId;
        input.date = incident.parsed.date;
        const result = await runSolver(input);
        const dates = new Set(Array.from({ length: 7 }, (_, index) => addIso(weekStart, index)));
        setState((current) => ({
          ...current,
          employees: current.employees.map((item) =>
            item.id === incident.employeeId && incident.parsed.intent === "ausencia"
              ? { ...item, blocked: [...new Set([...item.blocked, incident.parsed.date!])] }
              : item,
          ),
          assignments: [
            ...current.assignments.filter((item) => !dates.has(item.date)),
            ...result.assignments.filter((item) => dates.has(item.date)).map((item) => ({
              employeeId: item.employee_id,
              date: item.date,
              shiftId: item.shift_id,
            })),
          ],
          incidents: current.incidents.map((item) => (item.id === id ? { ...item, status: "aprobado", note: result.engine } : item)),
          notice: result.coverage_gaps.length
            ? "Reemplazo aplicado, pero quedó un hueco de cobertura."
            : "Reemplazo aplicado. El resto de la semana se conservó.",
        }));
        return "";
      },
      reject: (id) =>
        patch((current) => ({
          ...current,
          incidents: current.incidents.map((item) => (item.id === id ? { ...item, status: "rechazado" } : item)),
          notice: "Novedad rechazada. La malla no cambió.",
        })),
    };
  }, [ready, state]);

  return <Ctx.Provider value={api}>{children}</Ctx.Provider>;
}

export function useStore() {
  const value = useContext(Ctx);
  if (!value) throw new Error("Store fuera de proveedor");
  return value;
}

function adminSession(): Session {
  return { role: "admin", name: "Administrador", area: "", employeeId: "" };
}

function mondayOfIso(iso: string) {
  const [year, month, day] = iso.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  const offset = (date.getUTCDay() + 6) % 7;
  date.setUTCDate(date.getUTCDate() - offset);
  return date.toISOString().slice(0, 10);
}

function toInput(state: AppState, weekStart: string, days: number): SolveInput & { mode?: string; employee_id?: string; date?: string } {
  const previousDay = addIso(weekStart, -1);
  return {
    week_start: weekStart,
    days,
    max_weekly_hours: state.company.maxWeeklyHours,
    min_rest_hours: state.company.minRestHours,
    min_rest_days: state.company.minRestDays,
    shifts: state.shifts,
    employees: state.employees.map((employee) => ({
      id: employee.id,
      full_name: employee.fullName,
      role: employee.role,
      active: employee.active,
      blocked: employee.blocked,
    })),
    demand_rules: state.demand,
    locked: state.assignments
      .filter((item) => item.pinned && item.date >= weekStart && item.date < addIso(weekStart, days))
      .map((item) => ({ employee_id: item.employeeId, date: item.date, shift_id: item.shiftId })),
    previous: state.assignments
      .filter((item) => item.date === previousDay)
      .map((item) => ({ employee_id: item.employeeId, shift_id: item.shiftId })),
  };
}

function inputAssignments(state: AppState, weekStart: string, days: number) {
  const end = addIso(weekStart, days);
  return state.assignments
    .filter((item) => item.date >= weekStart && item.date < end)
    .map((item) => ({ employee_id: item.employeeId, date: item.date, shift_id: item.shiftId }));
}

async function runSolver(input: SolveInput & { mode?: string; employee_id?: string; date?: string }): Promise<SolveResult> {
  try {
    const response = await fetch("/api/solve", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(input),
    });
    if (response.ok) return (await response.json()) as SolveResult;
  } catch {
    /* el cálculo local cubre la vista si el motor no responde */
  }
  if (input.mode === "rebalance" && input.employee_id && input.date) return rebalance(input, input.employee_id, input.date);
  return solveGreedy(input);
}

function invalidAssignment(state: AppState, employeeId: string, date: string, shiftId: string) {
  const employee = state.employees.find((item) => item.id === employeeId);
  const shift = state.shifts.find((item) => item.id === shiftId);
  if (!employee || !shift) return "Turno no encontrado.";
  if (!employee.active) return "Esa persona está inactiva.";
  if (employee.blocked.includes(date)) return "Ese día está bloqueado.";
  const others = state.assignments.filter((item) => item.employeeId === employeeId && item.date !== date);
  const weekStart = mondayOfIso(date);
  const weekEnd = addIso(weekStart, 7);
  const weekHours = others
    .filter((item) => item.date >= weekStart && item.date < weekEnd)
    .reduce((sum, item) => sum + (state.shifts.find((shiftItem) => shiftItem.id === item.shiftId)?.hours ?? 0), 0);
  if (weekHours + shift.hours > state.company.maxWeeklyHours) return `Supera el tope de ${state.company.maxWeeklyHours} horas.`;
  const start = minutes(shift.start) + dayIndex(weekStart, date) * 1440;
  let end = minutes(shift.end) + dayIndex(weekStart, date) * 1440;
  if (end <= start) end += 1440;
  for (const item of others) {
    const neighbor = state.shifts.find((shiftItem) => shiftItem.id === item.shiftId);
    if (!neighbor) continue;
    const distance = Math.abs(dayIndex(weekStart, item.date) - dayIndex(weekStart, date));
    if (distance !== 1 && !(item.date === addIso(date, -1) || item.date === addIso(date, 1))) continue;
    const neighborDay = dayIndex(weekStart, item.date);
    const neighborStart = minutes(neighbor.start) + neighborDay * 1440;
    let neighborEnd = minutes(neighbor.end) + neighborDay * 1440;
    if (neighborEnd <= neighborStart) neighborEnd += 1440;
    const rest = item.date < date ? start - neighborEnd : neighborStart - end;
    if (rest < state.company.minRestHours * 60) return `Deben mediar ${state.company.minRestHours} horas desde el turno anterior o siguiente.`;
  }
  return null;
}

function minutes(value: string) {
  const [hour, minute] = value.split(":").map(Number);
  return hour * 60 + minute;
}

function dayIndex(origin: string, iso: string) {
  const [year, month, day] = iso.split("-").map(Number);
  const [oy, om, od] = origin.split("-").map(Number);
  const a = Date.UTC(year, month - 1, day);
  const b = Date.UTC(oy, om - 1, od);
  return Math.round((a - b) / 86400000);
}
