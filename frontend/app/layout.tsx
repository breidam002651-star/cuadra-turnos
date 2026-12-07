import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Provider } from "@/lib/store";
import "./globals.css";

export const metadata: Metadata = {
  title: "Cuadra — malla de turnos",
  description: "Programación de turnos para equipos de 1 a 300 personas, con novedades por WhatsApp.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="es">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link href="https://fonts.googleapis.com/css2?family=Manrope:wght@400;500;600;700;800&display=swap" rel="stylesheet" />
      </head>
      <body>
        <Provider>{children}</Provider>
      </body>
    </html>
  );
}
