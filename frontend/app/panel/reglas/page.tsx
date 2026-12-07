"use client";

import { useState } from "react";
import { useStore } from "@/lib/store";

export default function ReglasPage() {
  const { state, saveRules } = useStore();
  const [company, setCompany] = useState(state.company);
  const [demand, setDemand] = useState(state.demand);
  const roles = [...new Set(state.employees.map((item) => item.role))];

  return (
    <section className="max-w-3xl">
      <h1 className="text-3xl font-extrabold">Reglas</h1>
      <p className="mt-1 text-sm text-muted">El solver no puede saltarse el descanso, el tope ni el día libre. La demanda es lo que intenta cubrir.</p>
      <form
        className="mt-6 grid gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          saveRules(company, demand);
        }}
      >
        <div className="grid gap-3 md:grid-cols-3">
          <label className="text-sm">Horas máximas por semana
            <input className="field mt-1" type="number" min={1} max={84} value={company.maxWeeklyHours} onChange={(event) => setCompany({ ...company, maxWeeklyHours: Number(event.target.value) })} />
          </label>
          <label className="text-sm">Descanso mínimo (horas)
            <input className="field mt-1" type="number" min={8} max={24} value={company.minRestHours} onChange={(event) => setCompany({ ...company, minRestHours: Number(event.target.value) })} />
          </label>
          <label className="text-sm">Días libres por semana
            <input className="field mt-1" type="number" min={1} max={3} value={company.minRestDays} onChange={(event) => setCompany({ ...company, minRestDays: Number(event.target.value) })} />
          </label>
        </div>
        <div className="overflow-auto rounded-lg border border-line bg-card">
          <table className="min-w-full text-sm">
            <thead className="bg-paper text-left">
              <tr>
                <th className="px-3 py-2">Rol</th>
                {state.shifts.map((shift) => <th key={shift.id} className="px-3 py-2">{shift.name}<span className="block text-xs font-normal text-muted">{shift.start}–{shift.end}</span></th>)}
              </tr>
            </thead>
            <tbody>
              {roles.map((role) => (
                <tr key={role} className="border-t border-line">
                  <td className="px-3 py-2 font-semibold">{role}</td>
                  {state.shifts.map((shift) => (
                    <td key={shift.id} className="px-3 py-2">
                      <input
                        className="field h-10 w-24"
                        type="number"
                        min={0}
                        max={300}
                        value={demand[role]?.[shift.id] ?? 0}
                        onChange={(event) => setDemand({
                          ...demand,
                          [role]: { ...demand[role], [shift.id]: Number(event.target.value) },
                        })}
                      />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <button className="w-fit rounded-md bg-navy px-4 py-2 font-semibold text-white">Guardar reglas</button>
      </form>
    </section>
  );
}
