"use client";

import { useEffect, useMemo, useState } from "react";
import { addIso, dayLabel, mondayOf, range } from "@/lib/dates";
import { useStore } from "@/lib/store";

const PAGE = 24;

export default function MallaPage() {
  const { state, generate, setCell } = useStore();
  const [week, setWeek] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [role, setRole] = useState("Todos");
  const [page, setPage] = useState(0);
  const [busy, setBusy] = useState(false);
  const session = state.session;

  useEffect(() => setWeek(mondayOf(new Date())), []);

  const days = week ? range(week, 7) : [];
  const roles = ["Todos", ...new Set(state.employees.map((item) => item.role))];
  const rows = useMemo(() => {
    return state.employees
      .filter((employee) => employee.active)
      .filter((employee) => (session?.role === "empleado" ? employee.id === session.employeeId : true))
      .filter((employee) => (session?.role === "supervisor" && session.area ? employee.area === session.area : true))
      .filter((employee) => (role === "Todos" ? true : employee.role === role))
      .filter((employee) => `${employee.fullName} ${employee.area}`.toLowerCase().includes(query.toLowerCase()))
      .sort((a, b) => a.role.localeCompare(b.role) || a.fullName.localeCompare(b.fullName, "es"));
  }, [query, role, session, state.employees]);
  const visible = rows.slice(page * PAGE, page * PAGE + PAGE);
  const canEdit = session?.role !== "empleado";

  if (!week) return null;

  return (
    <section>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-extrabold">Malla</h1>
          <p className="mt-1 text-sm text-muted">{rows.length} personas en esta vista. Clic en una celda para fijar el turno.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button className="rounded-md border border-line bg-card px-3 py-2 text-sm font-semibold" onClick={() => { setWeek(addIso(week, -7)); setPage(0); }}>Semana anterior</button>
          <button className="rounded-md border border-line bg-card px-3 py-2 text-sm font-semibold" onClick={() => { setWeek(addIso(week, 7)); setPage(0); }}>Semana siguiente</button>
          {canEdit ? (
            <>
              <button className="rounded-md bg-navy px-3 py-2 text-sm font-semibold text-white" disabled={busy} onClick={() => run(7)}>Generar semana</button>
              <button className="rounded-md bg-tide px-3 py-2 text-sm font-semibold text-white" disabled={busy} onClick={() => run(28)}>Generar 4 semanas</button>
            </>
          ) : null}
        </div>
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        <input className="field max-w-xs" placeholder="Buscar persona o área" value={query} onChange={(event) => { setQuery(event.target.value); setPage(0); }} />
        {session?.role !== "empleado" ? (
          <select className="field max-w-[180px]" value={role} onChange={(event) => { setRole(event.target.value); setPage(0); }}>
            {roles.map((item) => <option key={item}>{item}</option>)}
          </select>
        ) : null}
      </div>
      <div className="mt-4 max-h-[70vh] overflow-auto rounded-lg border border-line bg-card">
        <table className="min-w-full border-separate border-spacing-0 text-sm">
          <thead>
            <tr>
              <th className="sticky left-0 top-0 z-20 min-w-56 border-b border-line bg-paper px-3 py-2 text-left">Persona</th>
              {days.map((day) => (
                <th key={day} className="sticky top-0 z-10 min-w-28 border-b border-l border-line bg-paper px-2 py-2 text-left capitalize">{dayLabel(day)}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {visible.map((employee) => (
              <tr key={employee.id}>
                <th className="sticky left-0 border-t border-line bg-card px-3 py-2 text-left font-semibold">
                  {employee.fullName}
                  <span className="mt-0.5 block text-xs font-medium text-muted">{employee.role}{employee.area ? ` · ${employee.area}` : ""}</span>
                </th>
                {days.map((day) => {
                  const cell = state.assignments.find((item) => item.employeeId === employee.id && item.date === day);
                  const shift = state.shifts.find((item) => item.id === cell?.shiftId);
                  const blocked = employee.blocked.includes(day);
                  return (
                    <td key={day} className="border-l border-t border-line p-1">
                      <button
                        type="button"
                        disabled={!canEdit || blocked}
                        onClick={() => cycle(employee.id, day, cell?.shiftId ?? null)}
                        className={`h-12 w-full rounded px-2 text-left text-xs font-bold ${tone(shift?.id, blocked)}`}
                      >
                        {blocked ? "Bloqueo" : shift?.name ?? "Libre"}
                        {cell?.pinned ? " · fijo" : ""}
                      </button>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="mt-3 flex items-center gap-2 text-sm">
        <button className="rounded border border-line px-3 py-2" disabled={page === 0} onClick={() => setPage((value) => value - 1)}>Anterior</button>
        <span>{page + 1} / {Math.max(1, Math.ceil(rows.length / PAGE))}</span>
        <button className="rounded border border-line px-3 py-2" disabled={(page + 1) * PAGE >= rows.length} onClick={() => setPage((value) => value + 1)}>Siguiente</button>
      </div>
    </section>
  );

  function cycle(employeeId: string, date: string, current: string | null) {
    const order = state.shifts.map((item) => item.id);
    const index = current ? order.indexOf(current) : -1;
    const next = index + 1 >= order.length ? null : order[index + 1];
    setCell(employeeId, date, next);
  }

  async function run(days: number) {
    setBusy(true);
    await generate(week!, days);
    setBusy(false);
  }
}

function tone(id: string | undefined, blocked: boolean) {
  if (blocked) return "bg-alert/10 text-alert";
  if (id === "manana") return "bg-brass/15 text-brass";
  if (id === "tarde") return "bg-tide/15 text-tide";
  if (id === "noche") return "bg-night text-white";
  return "bg-paper text-muted";
}
