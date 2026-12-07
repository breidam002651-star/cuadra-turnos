import type { AppState } from "./types";

export const demoState: AppState = {
  remote: false,
  company: {
    name: "Andina Vigilancia",
    nit: "900123456-7",
    timezone: "America/Bogota",
    maxWeeklyHours: 48,
    minRestHours: 12,
    minRestDays: 1,
  },
  shifts: [
    { id: "manana", name: "Mañana", start: "06:00", end: "14:00", hours: 8, night: false },
    { id: "tarde", name: "Tarde", start: "14:00", end: "22:00", hours: 8, night: false },
    { id: "noche", name: "Noche", start: "22:00", end: "06:00", hours: 8, night: true },
  ],
  demand: {
    Vigilante: { manana: 3, tarde: 3, noche: 2 },
    Supervisor: { manana: 1, tarde: 1, noche: 0 },
    Recepcion: { manana: 1, tarde: 1, noche: 0 },
  },
  employees: [
    person("e1", "Helena Ríos", "Vigilante", "Norte", "+573001110001"),
    person("e2", "Marco Díaz", "Vigilante", "Norte", "+573001110002"),
    person("e3", "Lucía Peña", "Vigilante", "Norte", "+573001110003"),
    person("e4", "Andrés Cano", "Vigilante", "Norte", "+573001110004"),
    person("e5", "Vera Solano", "Vigilante", "Norte", "+573001110005"),
    person("e6", "Iván Mora", "Vigilante", "Norte", "+573001110006"),
    person("e7", "Paula Nieto", "Vigilante", "Centro", "+573001110007"),
    person("e8", "Samuel Ortiz", "Vigilante", "Centro", "+573001110008"),
    person("e9", "Elena Cruz", "Vigilante", "Centro", "+573001110009"),
    person("e10", "Tomás Beltrán", "Vigilante", "Centro", "+573001110010"),
    person("e11", "Camila Duarte", "Vigilante", "Centro", "+573001110011"),
    person("e12", "Julián Pardo", "Vigilante", "Centro", "+573001110012"),
    person("e13", "Nora Beltrán", "Supervisor", "Norte", "+573001110013"),
    person("e14", "Hugo Castaño", "Supervisor", "Centro", "+573001110014"),
    person("e15", "Irene Melo", "Supervisor", "Norte", "+573001110015"),
    person("e16", "Sara Quintero", "Recepcion", "Norte", "+573001110016"),
    person("e17", "Emilio Ruiz", "Recepcion", "Centro", "+573001110017"),
    person("e18", "Lina Ospina", "Recepcion", "Norte", "+573001110018"),
  ],
  assignments: [],
  incidents: [],
  session: null,
  notice: "",
};

function person(id: string, fullName: string, role: string, area: string, phone: string) {
  return { id, fullName, role, area, documentId: "", phone, active: true, blocked: [] as string[] };
}
