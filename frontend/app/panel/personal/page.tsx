"use client";

import { useMemo, useState } from "react";
import { employeesFromFile } from "@/lib/import-file";
import { toE164 } from "@/lib/phone";
import { useStore } from "@/lib/store";
import type { Employee } from "@/lib/types";

const empty = (): Employee => ({
  id: crypto.randomUUID(),
  fullName: "",
  role: "Vigilante",
  area: "",
  documentId: "",
  phone: "",
  active: true,
  blocked: [],
});

export default function PersonalPage() {
  const { state, saveEmployee, removeEmployee, importEmployees, toggleActive, blockDay } = useStore();
  const [draft, setDraft] = useState<Employee>(empty);
  const [block, setBlock] = useState("");
  const [query, setQuery] = useState("");
  const roles = useMemo(() => [...new Set(["Vigilante", "Supervisor", "Recepcion", ...state.employees.map((item) => item.role)])], [state.employees]);
  const rows = state.employees.filter((item) => `${item.fullName} ${item.role} ${item.area} ${item.phone}`.toLowerCase().includes(query.toLowerCase()));

  return (
    <section className="grid gap-6">
      <div>
        <h1 className="text-3xl font-extrabold">Personal</h1>
        <p className="mt-1 text-sm text-muted">{state.employees.length} registros. El teléfono va en formato internacional para WhatsApp.</p>
      </div>
      <form
        className="grid gap-3 rounded-lg border border-line bg-card p-4 md:grid-cols-2"
        onSubmit={(event) => {
          event.preventDefault();
          saveEmployee({ ...draft, fullName: draft.fullName.trim(), phone: toE164(draft.phone), role: draft.role.trim() || "General" });
          setDraft(empty());
        }}
      >
        <input className="field" required placeholder="Nombre" value={draft.fullName} onChange={(event) => setDraft({ ...draft, fullName: event.target.value })} />
        <input className="field" list="roles" placeholder="Rol" value={draft.role} onChange={(event) => setDraft({ ...draft, role: event.target.value })} />
        <datalist id="roles">{roles.map((role) => <option key={role} value={role} />)}</datalist>
        <input className="field" placeholder="Área" value={draft.area} onChange={(event) => setDraft({ ...draft, area: event.target.value })} />
        <input className="field" placeholder="Documento" value={draft.documentId} onChange={(event) => setDraft({ ...draft, documentId: event.target.value })} />
        <input className="field md:col-span-2" placeholder="WhatsApp, ejemplo 3001110001" value={draft.phone} onChange={(event) => setDraft({ ...draft, phone: event.target.value })} />
        <div className="flex gap-2 md:col-span-2">
          <button className="rounded-md bg-navy px-4 py-2 font-semibold text-white">{state.employees.some((item) => item.id === draft.id) ? "Guardar cambios" : "Agregar"}</button>
          <button type="button" className="rounded-md border border-line px-4 py-2" onClick={() => setDraft(empty())}>Limpiar</button>
        </div>
      </form>
      <label className="block text-sm font-semibold">
        Importar CSV o Excel
        <input
          className="mt-2 block text-sm font-normal"
          type="file"
          accept=".csv,.xlsx,.xls"
          onChange={async (event) => {
            const file = event.target.files?.[0];
            if (!file) return;
            importEmployees(await employeesFromFile(file));
            event.target.value = "";
          }}
        />
      </label>
      <p className="text-sm text-muted">Columnas: nombre, rol, area, telefono, documento. Hay un ejemplo en ejemplos/empleados.csv.</p>
      <input className="field max-w-sm" placeholder="Filtrar" value={query} onChange={(event) => setQuery(event.target.value)} />
      <div className="overflow-auto rounded-lg border border-line bg-card">
        <table className="min-w-full text-sm">
          <thead className="bg-paper text-left">
            <tr>{["Nombre", "Rol", "Área", "WhatsApp", "Estado", ""].map((title) => <th key={title} className="px-3 py-2">{title}</th>)}</tr>
          </thead>
          <tbody>
            {rows.map((employee) => (
              <tr key={employee.id} className="border-t border-line">
                <td className="px-3 py-2 font-semibold">{employee.fullName}</td>
                <td className="px-3 py-2">{employee.role}</td>
                <td className="px-3 py-2">{employee.area}</td>
                <td className="px-3 py-2">{employee.phone}</td>
                <td className="px-3 py-2">{employee.active ? "Activo" : "Inactivo"}{employee.blocked.length ? ` · ${employee.blocked.length} bloqueos` : ""}</td>
                <td className="px-3 py-2">
                  <div className="flex flex-wrap gap-2">
                    <button className="font-semibold text-tide" onClick={() => setDraft(employee)}>Editar</button>
                    <button className="font-semibold" onClick={() => toggleActive(employee.id)}>{employee.active ? "Desactivar" : "Activar"}</button>
                    <button className="font-semibold text-alert" onClick={() => removeEmployee(employee.id)}>Eliminar</button>
                  </div>
                  <form className="mt-2 flex gap-2" onSubmit={(event) => { event.preventDefault(); if (block) { blockDay(employee.id, block); setBlock(""); } }}>
                    <input className="field h-9" type="date" value={block} onChange={(event) => setBlock(event.target.value)} />
                    <button className="text-xs font-semibold">Bloquear</button>
                  </form>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
