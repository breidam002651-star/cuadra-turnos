export type ShiftDef = {
  id: string;
  name: string;
  start: string;
  end: string;
  hours: number;
  night: boolean;
};

export type EmployeeDef = {
  id: string;
  full_name: string;
  role: string;
  active?: boolean;
  blocked?: string[];
};

export type Assignment = {
  employee_id: string;
  date: string;
  shift_id: string;
  role?: string;
};

export type SolveInput = {
  week_start: string;
  days?: number;
  max_weekly_hours?: number;
  min_rest_hours?: number;
  min_rest_days?: number;
  shifts: ShiftDef[];
  employees: EmployeeDef[];
  demand_rules?: Record<string, Record<string, number>>;
  demand?: { role: string; shift_id: string; date: string; required: number }[];
  locked?: { employee_id: string; date: string; shift_id: string }[];
  previous?: { employee_id: string; shift_id: string }[];
  current?: Assignment[];
  time_limit_seconds?: number;
};

export type SolveResult = {
  status: string;
  engine: string;
  assignments: Assignment[];
  coverage_gaps: {
    date: string;
    shift_id: string;
    role: string;
    required: number;
    assigned: number;
    missing: number;
  }[];
  metrics: {
    totals: { ordinary: number; extra: number; night: number; sunday: number };
    employees: {
      employee_id: string;
      name: string;
      role: string;
      hours: number;
      ordinary: number;
      extra: number;
      night: number;
      sunday: number;
      shifts: number;
    }[];
  };
};

function parseMinutes(value: string) {
  const [hour, minute] = value.split(":").map(Number);
  return hour * 60 + minute;
}

function datesOf(start: string, days: number) {
  const [year, month, day] = start.split("-").map(Number);
  const base = new Date(Date.UTC(year, month - 1, day));
  return Array.from({ length: days }, (_, index) => {
    const next = new Date(base);
    next.setUTCDate(base.getUTCDate() + index);
    return next.toISOString().slice(0, 10);
  });
}

function isSunday(iso: string) {
  return new Date(`${iso}T00:00:00Z`).getUTCDay() === 0;
}

function windowOf(dayIndex: number, shift: ShiftDef) {
  const start = dayIndex * 1440 + parseMinutes(shift.start);
  let end = dayIndex * 1440 + parseMinutes(shift.end);
  if (end <= start) end += 1440;
  return { start, end };
}

function demandIndex(input: SolveInput, days: string[], shifts: ShiftDef[], employees: EmployeeDef[]) {
  const found = new Map<string, number>();
  const shiftIndex = new Map(shifts.map((shift, index) => [shift.id, index]));
  const dayIndex = new Map(days.map((day, index) => [day, index]));
  if (input.demand?.length) {
    for (const item of input.demand) {
      if (!dayIndex.has(item.date) || !shiftIndex.has(item.shift_id)) continue;
      found.set(`${dayIndex.get(item.date)}|${shiftIndex.get(item.shift_id)}|${item.role}`, item.required);
    }
    return found;
  }
  const rules = input.demand_rules ?? {};
  const roles = new Set(employees.map((employee) => employee.role));
  for (const role of roles) {
    for (let day = 0; day < days.length; day += 1) {
      shifts.forEach((shift, index) => {
        const required = Number(rules[role]?.[shift.id] ?? 0);
        if (required) found.set(`${day}|${index}|${role}`, required);
      });
    }
  }
  return found;
}

function packageResult(
  input: SolveInput,
  days: string[],
  shifts: ShiftDef[],
  employees: EmployeeDef[],
  assignments: Assignment[],
): SolveResult {
  const demand = demandIndex(input, days, shifts, employees);
  const counts = new Map<string, number>();
  for (const item of assignments) {
    const key = `${item.date}|${item.shift_id}|${item.role}`;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const gaps = [];
  for (const [key, required] of demand) {
    const [dayIndex, shiftIndex, role] = key.split("|");
    const date = days[Number(dayIndex)];
    const shiftId = shifts[Number(shiftIndex)].id;
    const assigned = counts.get(`${date}|${shiftId}|${role}`) ?? 0;
    if (assigned < required) {
      gaps.push({ date, shift_id: shiftId, role, required, assigned, missing: required - assigned });
    }
  }
  const maxHours = input.max_weekly_hours ?? 48;
  const byShift = new Map(shifts.map((shift) => [shift.id, shift]));
  const totals = { ordinary: 0, extra: 0, night: 0, sunday: 0 };
  const rows = employees.map((employee) => {
    const worked = assignments.filter((item) => item.employee_id === employee.id);
    let hours = 0;
    let night = 0;
    let sunday = 0;
    for (const item of worked) {
      const shift = byShift.get(item.shift_id);
      if (!shift) continue;
      hours += shift.hours;
      if (shift.night) night += shift.hours;
      if (isSunday(item.date)) sunday += shift.hours;
    }
    const ordinary = Math.min(hours, maxHours);
    const extra = Math.max(0, hours - maxHours);
    totals.ordinary += ordinary;
    totals.extra += extra;
    totals.night += night;
    totals.sunday += sunday;
    return {
      employee_id: employee.id,
      name: employee.full_name,
      role: employee.role,
      hours,
      ordinary,
      extra,
      night,
      sunday,
      shifts: worked.length,
    };
  });
  return {
    status: "greedy",
    engine: "greedy",
    assignments,
    coverage_gaps: gaps,
    metrics: { totals, employees: rows },
  };
}

export function solveGreedy(input: SolveInput): SolveResult {
  const days = datesOf(input.week_start, input.days ?? 7);
  const shifts = input.shifts;
  const employees = input.employees.filter((employee) => employee.active !== false);
  const minRest = (input.min_rest_hours ?? 12) * 60;
  const maxHours = input.max_weekly_hours ?? 48;
  const minOffs = input.min_rest_days ?? 1;
  const demand = demandIndex(input, days, shifts, employees);
  const locks = new Map((input.locked ?? []).map((item) => [`${item.employee_id}|${item.date}`, item.shift_id]));
  const previous = new Map((input.previous ?? []).map((item) => [item.employee_id, item.shift_id]));
  const shiftById = new Map(shifts.map((shift) => [shift.id, shift]));
  const chosen = new Map<string, string>();
  const lastEnd = new Map<string, number | null>();
  const hours = new Map<string, number>();
  const offs = new Map<string, number>();
  const lastShift = new Map<string, string | null>();
  const nights = new Map<string, number>();
  const sundays = new Map<string, number>();

  for (const employee of employees) {
    hours.set(employee.id, 0);
    offs.set(employee.id, 0);
    nights.set(employee.id, 0);
    sundays.set(employee.id, 0);
    lastEnd.set(employee.id, null);
    lastShift.set(employee.id, null);
    const prev = previous.get(employee.id);
    const shift = prev ? shiftById.get(prev) : undefined;
    if (shift) {
      lastEnd.set(employee.id, windowOf(-1, shift).end);
      lastShift.set(employee.id, shift.id);
    }
  }

  const take = (employee: EmployeeDef, day: string, shift: ShiftDef, dayIndex: number) => {
    chosen.set(`${employee.id}|${day}`, shift.id);
    lastEnd.set(employee.id, windowOf(dayIndex, shift).end);
    hours.set(employee.id, (hours.get(employee.id) ?? 0) + shift.hours);
    lastShift.set(employee.id, shift.id);
    if (shift.night) nights.set(employee.id, (nights.get(employee.id) ?? 0) + 1);
    if (isSunday(day)) sundays.set(employee.id, (sundays.get(employee.id) ?? 0) + 1);
  };

  days.forEach((day, dayIndex) => {
    for (const employee of employees) {
      const locked = locks.get(`${employee.id}|${day}`);
      const blocked = (employee.blocked ?? []).includes(day);
      if (blocked || locked === "off") {
        offs.set(employee.id, (offs.get(employee.id) ?? 0) + 1);
        chosen.set(`${employee.id}|${day}`, "off");
        continue;
      }
      if (!locked || !shiftById.has(locked)) continue;
      const shift = shiftById.get(locked)!;
      const slot = windowOf(dayIndex, shift);
      const prev = lastEnd.get(employee.id);
      if ((prev != null && slot.start - prev < minRest) || (hours.get(employee.id) ?? 0) + shift.hours > maxHours) {
        offs.set(employee.id, (offs.get(employee.id) ?? 0) + 1);
        chosen.set(`${employee.id}|${day}`, "off");
        continue;
      }
      take(employee, day, shift, dayIndex);
    }

    const order = shifts
      .map((shift, index) => index)
      .sort((a, b) => Number(shifts[b].night) - Number(shifts[a].night) || shifts[a].start.localeCompare(shifts[b].start));
    const roles = [...new Set(employees.map((employee) => employee.role))].sort();
    for (const shiftIndex of order) {
      const shift = shifts[shiftIndex];
      for (const role of roles) {
        const required = demand.get(`${dayIndex}|${shiftIndex}|${role}`) ?? 0;
        if (required <= 0) continue;
        const already = employees.filter(
          (employee) => employee.role === role && chosen.get(`${employee.id}|${day}`) === shift.id,
        ).length;
        const need = required - already;
        if (need <= 0) continue;
        const pool = employees
          .filter((employee) => {
            if (employee.role !== role || chosen.has(`${employee.id}|${day}`)) return false;
            if ((offs.get(employee.id) ?? 0) + (days.length - dayIndex - 1) < minOffs) return false;
            const slot = windowOf(dayIndex, shift);
            const prev = lastEnd.get(employee.id);
            if (prev != null && slot.start - prev < minRest) return false;
            if ((hours.get(employee.id) ?? 0) + shift.hours > maxHours) return false;
            return true;
          })
          .sort((a, b) => {
            const score = (employee: EmployeeDef) => [
              lastShift.get(employee.id) === shift.id ? 0 : 1,
              shift.night ? nights.get(employee.id) ?? 0 : 0,
              isSunday(day) ? sundays.get(employee.id) ?? 0 : 0,
              hours.get(employee.id) ?? 0,
              employee.full_name,
            ];
            const left = score(a);
            const right = score(b);
            for (let index = 0; index < left.length; index += 1) {
              if (left[index] < right[index]) return -1;
              if (left[index] > right[index]) return 1;
            }
            return 0;
          });
        for (const employee of pool.slice(0, need)) take(employee, day, shift, dayIndex);
      }
    }

    for (const employee of employees) {
      if (!chosen.has(`${employee.id}|${day}`)) {
        offs.set(employee.id, (offs.get(employee.id) ?? 0) + 1);
        chosen.set(`${employee.id}|${day}`, "off");
      }
    }
  });

  const roleOf = new Map(employees.map((employee) => [employee.id, employee.role]));
  const assignments: Assignment[] = [];
  for (const [key, shiftId] of chosen) {
    if (shiftId === "off") continue;
    const [employeeId, date] = key.split("|");
    assignments.push({ employee_id: employeeId, date, shift_id: shiftId, role: roleOf.get(employeeId) });
  }
  return packageResult(input, days, shifts, employees, assignments);
}

export function rebalance(input: SolveInput, employeeId: string, day: string) {
  const employees = new Map(input.employees.map((employee) => [employee.id, employee]));
  const absent = employees.get(employeeId);
  if (!absent) return solveGreedy(input);
  const current = input.current ?? [];
  const hole = current.find((item) => item.employee_id === employeeId && item.date === day);
  const locked = [];
  for (const item of current) {
    if (item.employee_id === employeeId && item.date === day) continue;
    if (hole && item.date === day && item.shift_id === hole.shift_id && employees.get(item.employee_id)?.role === absent.role) {
      continue;
    }
    locked.push({ employee_id: item.employee_id, date: item.date, shift_id: item.shift_id });
  }
  locked.push({ employee_id: employeeId, date: day, shift_id: "off" });
  const nextEmployees = input.employees.map((employee) =>
    employee.id === employeeId
      ? { ...employee, blocked: [...new Set([...(employee.blocked ?? []), day])] }
      : employee,
  );
  const result = solveGreedy({ ...input, employees: nextEmployees, locked });
  return { ...result, replaced: { employee_id: employeeId, date: day, shift_id: hole?.shift_id ?? null } };
}
