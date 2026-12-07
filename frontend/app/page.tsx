import Link from "next/link";

export default function HomePage() {
  return (
    <main className="mx-auto grid min-h-screen max-w-6xl items-center gap-12 px-6 py-16 md:grid-cols-[1.1fr_.9fr]">
      <div>
        <p className="text-sm font-semibold uppercase tracking-[0.18em] text-tide">Cuadra</p>
        <h1 className="mt-3 max-w-xl font-sans text-5xl font-extrabold leading-tight">La malla se calcula. El mensaje solo se interpreta.</h1>
        <p className="mt-5 max-w-lg text-lg text-muted">
          Turnos para un puesto o para 300 personas. Descanso de 12 horas, tope semanal y un día libre no se negocian. WhatsApp avisa la novedad; un coordinador aprueba el reemplazo.
        </p>
        <div className="mt-8 flex flex-wrap gap-3">
          <Link href="/entrar" className="rounded-md bg-navy px-5 py-3 font-semibold text-white">Abrir el tablero</Link>
          <Link href="/onboarding" className="rounded-md border border-line bg-card px-5 py-3 font-semibold">Crear mi empresa</Link>
        </div>
      </div>
      <section className="rounded-lg border border-line bg-card p-5 shadow-sm">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted">Semana en operación</p>
        <div className="mt-4 grid grid-cols-4 gap-2 text-sm">
          {["Lun", "Mar", "Mié", "Jue"].map((day) => (
            <div key={day} className="rounded-md bg-paper p-3">
              <p className="text-xs text-muted">{day}</p>
              <p className="mt-2 rounded bg-brass/15 px-2 py-1 font-semibold text-brass">Mañana</p>
              <p className="mt-2 rounded bg-tide/15 px-2 py-1 font-semibold text-tide">Tarde</p>
              <p className="mt-2 rounded bg-night px-2 py-1 font-semibold text-white">Noche</p>
            </div>
          ))}
        </div>
        <p className="mt-4 text-sm text-muted">Cobertura, horas ordinarias, nocturnas y dominicales salen de la misma malla. Nada se inventa en el chat.</p>
      </section>
    </main>
  );
}
