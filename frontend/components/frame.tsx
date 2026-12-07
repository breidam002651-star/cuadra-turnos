"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import type { ReactNode } from "react";
import { useStore } from "@/lib/store";

const links = [
  ["/panel", "Malla"],
  ["/panel/personal", "Personal"],
  ["/panel/novedades", "Novedades"],
  ["/panel/horas", "Horas"],
  ["/panel/reglas", "Reglas"],
];

export function Frame({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { state, logout } = useStore();
  const session = state.session;
  const visible = links.filter(([, label]) => !(session?.role === "empleado" && (label === "Reglas" || label === "Personal")));

  return (
    <div className="min-h-screen md:grid md:grid-cols-[240px_1fr]">
      <aside className="border-b border-line bg-navy text-white md:min-h-screen md:border-b-0 md:border-r">
        <div className="flex items-center justify-between px-5 py-5 md:block">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-white/60">Cuadra</p>
            <p className="mt-1 font-extrabold">{state.company.name}</p>
          </div>
        </div>
        <nav className="flex gap-1 overflow-auto px-3 pb-3 md:block md:space-y-1">
          {visible.map(([href, label]) => (
            <Link
              key={href}
              href={href}
              className={`block whitespace-nowrap rounded-md px-3 py-2 text-sm font-semibold ${pathname === href ? "bg-white text-navy" : "text-white/80"}`}
            >
              {label}
            </Link>
          ))}
        </nav>
        <div className="hidden px-5 py-6 text-sm text-white/70 md:block">
          <p>{session?.name}</p>
          <p className="capitalize">{session?.role}{session?.area ? ` · ${session.area}` : ""}</p>
          <button
            className="mt-4 text-left font-semibold text-white"
            onClick={() => {
              logout();
              router.push("/");
            }}
          >
            Cerrar sesión
          </button>
        </div>
      </aside>
      <div>
        {state.notice ? <p className="border-b border-line bg-white px-5 py-3 text-sm">{state.notice}</p> : null}
        <div className="px-4 py-5 md:px-8">{children}</div>
      </div>
    </div>
  );
}
