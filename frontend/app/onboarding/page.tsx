"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useStore } from "@/lib/store";

export default function OnboardingPage() {
  const router = useRouter();
  const { createCompany } = useStore();
  const [name, setName] = useState("");
  const [nit, setNit] = useState("");
  const [hours, setHours] = useState(48);
  const [rest, setRest] = useState(12);

  return (
    <main className="mx-auto flex min-h-screen max-w-xl flex-col justify-center px-6">
      <Link href="/" className="text-sm font-semibold text-tide">Volver</Link>
      <h1 className="mt-4 text-4xl font-extrabold">Registrar la empresa</h1>
      <p className="mt-3 text-muted">Defines la jornada base. El personal y la demanda se cargan después. En producción este paso crea la empresa en Supabase y te deja como administrador.</p>
      <form
        className="mt-8 grid gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          createCompany({
            name: name.trim(),
            nit: nit.trim(),
            timezone: "America/Bogota",
            maxWeeklyHours: hours,
            minRestHours: rest,
            minRestDays: 1,
          });
          router.push("/panel/personal");
        }}
      >
        <input className="field" required placeholder="Nombre de la empresa" value={name} onChange={(event) => setName(event.target.value)} />
        <input className="field" placeholder="NIT" value={nit} onChange={(event) => setNit(event.target.value)} />
        <label className="text-sm">Tope de horas por semana
          <input className="field mt-1" type="number" min={1} max={84} value={hours} onChange={(event) => setHours(Number(event.target.value))} />
        </label>
        <label className="text-sm">Descanso mínimo entre turnos
          <input className="field mt-1" type="number" min={8} max={24} value={rest} onChange={(event) => setRest(Number(event.target.value))} />
        </label>
        <button className="rounded-md bg-navy px-4 py-3 font-semibold text-white">Crear y cargar personal</button>
      </form>
    </main>
  );
}
