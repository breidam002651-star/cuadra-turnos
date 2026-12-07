export type Company = {
  name: string;
  nit: string;
  timezone: string;
  maxWeeklyHours: number;
  minRestHours: number;
  minRestDays: number;
};

export type Shift = {
  id: string;
  name: string;
  start: string;
  end: string;
  hours: number;
  night: boolean;
};

export type Employee = {
  id: string;
  fullName: string;
  role: string;
  area: string;
  documentId: string;
  phone: string;
  active: boolean;
  blocked: string[];
};

export type Cell = {
  employeeId: string;
  date: string;
  shiftId: string;
  pinned?: boolean;
};

export type Incident = {
  id: string;
  employeeId: string;
  channel: "whatsapp" | "web";
  raw: string;
  parsed: {
    intent: string;
    date: string | null;
    shift: string | null;
    confidence: string;
  };
  status: "pendiente" | "aprobado" | "rechazado" | "consultado";
  createdAt: string;
  note: string;
};

export type Session = {
  role: "admin" | "supervisor" | "empleado";
  name: string;
  area: string;
  employeeId: string;
};

export type AppState = {
  remote: boolean;
  company: Company;
  shifts: Shift[];
  demand: Record<string, Record<string, number>>;
  employees: Employee[];
  assignments: Cell[];
  incidents: Incident[];
  session: Session | null;
  notice: string;
};
