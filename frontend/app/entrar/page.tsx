"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useStore } from "@/lib/store";

export default function EntrarPage() {
  const router = useRouter();
  const { login, loadDemo } = useStore();

  function enter(role: "admin" | "supervisor" | "empleado") {
    if (role === "admin") {
      loadDemo();
    } else if (role === "supervisor") {
      login({ role, name: "Nora Beltrán", area: "Norte", employeeId: "e13" });
    } else {
      login({ role, name: "Marco Díaz", area: "Norte", employeeId: "e2" });
    }
    router.push("/panel");
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-xl flex-col justify-center px-6">
      <Link href="/" className="text-sm font-semibold text-tide">Volver</Link>
      <h1 className="mt-4 text-4xl font-extrabold">Entrar al tablero</h1>
      <p className="mt-3 text-muted">
        Esta copia vive en el navegador para que puedas operarla ya. Con Supabase, cada persona entra con su correo y solo ve su empresa.
      </p>
      <div className="mt-8 grid gap-3">
        <button className="rounded-md bg-navy px-4 py-3 text-left font-semibold text-white" onClick={() => enter("admin")}>Administrador de Andina Vigilancia</button>
        <button className="rounded-md border border-line bg-card px-4 py-3 text-left font-semibold" onClick={() => enter("supervisor")}>Supervisor del área Norte</button>
        <button className="rounded-md border border-line bg-card px-4 py-3 text-left font-semibold" onClick={() => enter("empleado")}>Marco Díaz, solo su malla</button>
      </div>
    </main>
  );
}
