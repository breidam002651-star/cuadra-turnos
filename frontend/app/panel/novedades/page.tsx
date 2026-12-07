"use client";

import { useState } from "react";
import { todayIso } from "@/lib/dates";
import { useStore } from "@/lib/store";

export default function NovedadesPage() {
  const { state, simulate, approve, reject } = useStore();
  const [text, setText] = useState("No puedo ir mañana, estoy enfermo");
  const [person, setPerson] = useState(state.session?.employeeId || state.employees[0]?.id || "");
  const [busy, setBusy] = useState("");
  const mine = state.session?.role === "empleado";
  const rows = state.incidents.filter((item) => (mine ? item.employeeId === state.session?.employeeId : true));

  return (
    <section className="grid gap-6">
      <div>
        <h1 className="text-3xl font-extrabold">Novedades</h1>
        <p className="mt-1 max-w-2xl text-sm text-muted">El mensaje se convierte en ausencia, cambio o consulta. Aprobar corre el reajuste matemático. Rechazar no toca la malla.</p>
      </div>
      <form
        className="grid gap-3 rounded-lg border border-line bg-card p-4"
        onSubmit={(event) => {
          event.preventDefault();
          simulate(text, todayIso(), person);
        }}
      >
        {!mine ? (
          <select className="field" value={person} onChange={(event) => setPerson(event.target.value)}>
            {state.employees.map((employee) => <option key={employee.id} value={employee.id}>{employee.fullName}</option>)}
          </select>
        ) : null}
        <textarea className="area" value={text} onChange={(event) => setText(event.target.value)} />
        <button className="w-fit rounded-md bg-navy px-4 py-2 font-semibold text-white">Interpretar mensaje</button>
      </form>
      <div className="grid gap-3">
        {rows.length === 0 ? <p className="text-sm text-muted">Todavía no hay mensajes.</p> : null}
        {rows.map((incident) => {
          const employee = state.employees.find((item) => item.id === incident.employeeId);
          return (
            <article key={incident.id} className="rounded-lg border border-line bg-card p-4">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p className="font-extrabold">{employee?.fullName ?? "Persona"}</p>
                <p className="text-xs uppercase tracking-wide text-muted">{incident.status} · {incident.channel}</p>
              </div>
              <p className="mt-2">{incident.raw}</p>
              <p className="mt-2 text-sm text-muted">
                {incident.parsed.intent}{incident.parsed.date ? ` · ${incident.parsed.date}` : ""}{incident.parsed.shift ? ` · ${incident.parsed.shift}` : ""} · lectura {incident.parsed.confidence}
              </p>
              {incident.status === "pendiente" && !mine ? (
                <div className="mt-3 flex gap-2">
                  <button
                    className="rounded-md bg-tide px-3 py-2 text-sm font-semibold text-white"
                    disabled={busy === incident.id}
                    onClick={async () => {
                      setBusy(incident.id);
                      await approve(incident.id);
                      setBusy("");
                    }}
                  >
                    Aprobar reemplazo
                  </button>
                  <button className="rounded-md border border-line px-3 py-2 text-sm font-semibold" onClick={() => reject(incident.id)}>Rechazar</button>
                </div>
              ) : null}
            </article>
          );
        })}
      </div>
    </section>
  );
}
