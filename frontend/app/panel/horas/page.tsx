"use client";

import { useEffect, useMemo, useState } from "react";
import { mondayOf, range } from "@/lib/dates";
import { useStore } from "@/lib/store";

export default function HorasPage() {
  const { state } = useStore();
  const [week, setWeek] = useState<string | null>(null);
  useEffect(() => setWeek((current) => current ?? mondayOf(new Date())), []);
  const start = week ?? "";
  const days = start ? range(start, 7) : [];
  const rows = useMemo(() => {
    return state.employees
      .filter((employee) => (state.session?.role === "empleado" ? employee.id === state.session.employeeId : true))
      .map((employee) => {
        const worked = state.assignments.filter((item) => item.employeeId === employee.id && days.includes(item.date));
        let hours = 0;
        let night = 0;
        let sunday = 0;
        for (const item of worked) {
          const shift = state.shifts.find((candidate) => candidate.id === item.shiftId);
          if (!shift) continue;
          hours += shift.hours;
          if (shift.night) night += shift.hours;
          if (new Date(`${item.date}T00:00:00Z`).getUTCDay() === 0) sunday += shift.hours;
        }
        const ordinary = Math.min(hours, state.company.maxWeeklyHours);
        return { employee, hours, ordinary, extra: Math.max(0, hours - state.company.maxWeeklyHours), night, sunday, shifts: worked.length };
      });
  }, [days, state.assignments, state.company.maxWeeklyHours, state.employees, state.session, state.shifts]);
  const totals = rows.reduce(
    (sum, row) => ({
      ordinary: sum.ordinary + row.ordinary,
      extra: sum.extra + row.extra,
      night: sum.night + row.night,
      sunday: sum.sunday + row.sunday,
    }),
    { ordinary: 0, extra: 0, night: 0, sunday: 0 },
  );

  function download() {
    const header = "nombre,rol,area,turnos,horas,ordinarias,extra,nocturnas,domingo";
    const body = rows.map((row) => [row.employee.fullName, row.employee.role, row.employee.area, row.shifts, row.hours, row.ordinary, row.extra, row.night, row.sunday].join(","));
    const blob = new Blob([[header, ...body].join("\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `horas-${start}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  if (!start) return null;

  return (
    <section>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-extrabold">Horas</h1>
          <p className="mt-1 text-sm text-muted">Semana del {start}. Lo que pasa del tope queda como extra.</p>
        </div>
        <div className="flex gap-2">
          <input className="field" type="date" value={start} onChange={(event) => setWeek(mondayOf(new Date(`${event.target.value}T12:00:00`)))} />
          <button className="rounded-md bg-navy px-4 py-2 font-semibold text-white" onClick={download}>Exportar CSV</button>
        </div>
      </div>
      <div className="mt-4 grid gap-3 sm:grid-cols-4">
        <Card label="Ordinarias" value={`${totals.ordinary} h`} />
        <Card label="Extra" value={`${totals.extra} h`} />
        <Card label="Nocturnas" value={`${totals.night} h`} />
        <Card label="Dominicales" value={`${totals.sunday} h`} />
      </div>
      <div className="mt-4 overflow-auto rounded-lg border border-line bg-card">
        <table className="min-w-full text-sm">
          <thead className="bg-paper text-left">
            <tr>{["Persona", "Rol", "Turnos", "Horas", "Ordinarias", "Extra", "Noche", "Domingo"].map((title) => <th key={title} className="px-3 py-2">{title}</th>)}</tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.employee.id} className="border-t border-line">
                <td className="px-3 py-2 font-semibold">{row.employee.fullName}</td>
                <td className="px-3 py-2">{row.employee.role}</td>
                <td className="px-3 py-2">{row.shifts}</td>
                <td className="px-3 py-2">{row.hours}</td>
                <td className="px-3 py-2">{row.ordinary}</td>
                <td className="px-3 py-2">{row.extra}</td>
                <td className="px-3 py-2">{row.night}</td>
                <td className="px-3 py-2">{row.sunday}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function Card({ label, value }: { label: string; value: string }) {
  return (
    <article className="rounded-lg border border-line bg-card p-4">
      <p className="text-xs font-semibold uppercase tracking-wide text-muted">{label}</p>
      <p className="mt-2 text-2xl font-extrabold">{value}</p>
    </article>
  );
}
