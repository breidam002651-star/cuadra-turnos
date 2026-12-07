"use client";

import { useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { Frame } from "@/components/frame";
import { useStore } from "@/lib/store";

export default function PanelLayout({ children }: { children: ReactNode }) {
  const { state, ready } = useStore();
  const router = useRouter();
  useEffect(() => {
    if (ready && !state.session) router.replace("/entrar");
  }, [ready, router, state.session]);
  if (!ready || !state.session) return <main className="grid min-h-screen place-items-center text-muted">Abriendo el tablero…</main>;
  return <Frame>{children}</Frame>;
}
