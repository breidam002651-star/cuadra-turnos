"""Motor de mallas. Solo matemáticas. El modelo de lenguaje no asigna turnos."""

from __future__ import annotations

from datetime import date, timedelta
from typing import Any


def parse_hhmm(value: str) -> int:
    hour, minute = value.split(":")
    return int(hour) * 60 + int(minute)


def dates_of(start: str, days: int) -> list[str]:
    base = date.fromisoformat(start)
    return [(base + timedelta(days=index)).isoformat() for index in range(days)]


def window(day_index: int, shift: dict[str, Any]) -> tuple[int, int]:
    start = day_index * 1440 + parse_hhmm(shift["start"])
    end = day_index * 1440 + parse_hhmm(shift["end"])
    if end <= start:
        end += 1440
    return start, end


def is_sunday(iso: str) -> bool:
    return date.fromisoformat(iso).weekday() == 6


def solve(payload: dict[str, Any]) -> dict[str, Any]:
    try:
        from ortools.sat.python import cp_model
    except ImportError:
        result = solve_greedy(payload)
        result["engine"] = "greedy"
        return result
    return _solve_cpsat_clean(payload, cp_model)


def rebalance(payload: dict[str, Any], employee_id: str, day: str) -> dict[str, Any]:
    """Congela la malla y reabre solo el hueco del ausente."""
    employees = {item["id"]: item for item in payload["employees"]}
    absent = employees.get(employee_id)
    if absent is None:
        return solve(payload)
    current = list(payload.get("current") or [])
    hole = next(
        (
            item
            for item in current
            if item["employee_id"] == employee_id and item["date"] == day
        ),
        None,
    )
    locked = []
    for item in current:
        if item["employee_id"] == employee_id and item["date"] == day:
            continue
        if (
            hole
            and item["date"] == day
            and item["shift_id"] == hole["shift_id"]
            and employees.get(item["employee_id"], {}).get("role") == absent.get("role")
        ):
            continue
        locked.append(
            {
                "employee_id": item["employee_id"],
                "date": item["date"],
                "shift_id": item["shift_id"],
            }
        )
    locked.append({"employee_id": employee_id, "date": day, "shift_id": "off"})
    nxt = dict(payload)
    nxt["locked"] = locked
    blocked = list(absent.get("blocked") or [])
    if day not in blocked:
        blocked.append(day)
    nxt["employees"] = [
        {**item, "blocked": blocked} if item["id"] == employee_id else item
        for item in payload["employees"]
    ]
    result = solve(nxt)
    result["replaced"] = {
        "employee_id": employee_id,
        "date": day,
        "shift_id": None if hole is None else hole["shift_id"],
    }
    return result


def _solve_cpsat_clean(payload: dict[str, Any], cp_model: Any) -> dict[str, Any]:
    days = dates_of(payload["week_start"], int(payload.get("days") or 7))
    shifts = list(payload["shifts"])
    employees = [item for item in payload["employees"] if item.get("active", True)]
    min_rest = int(payload.get("min_rest_hours") or 12) * 60
    max_hours = int(payload.get("max_weekly_hours") or 48)
    min_offs = int(payload.get("min_rest_days") or 1)
    model = cp_model.CpModel()
    work: dict[tuple[int, int, int], Any] = {}
    off: dict[tuple[int, int], Any] = {}
    for e, _employee in enumerate(employees):
        for d, _day in enumerate(days):
            off[e, d] = model.new_bool_var(f"off_{e}_{d}")
            bits = []
            for s, _shift in enumerate(shifts):
                work[e, d, s] = model.new_bool_var(f"w_{e}_{d}_{s}")
                bits.append(work[e, d, s])
            model.add(sum(bits) + off[e, d] == 1)

    locks = {
        (item["employee_id"], item["date"]): item["shift_id"]
        for item in payload.get("locked") or []
    }
    for e, employee in enumerate(employees):
        blocked = set(employee.get("blocked") or [])
        for d, day in enumerate(days):
            locked_shift = locks.get((employee["id"], day))
            if day in blocked or locked_shift == "off":
                model.add(off[e, d] == 1)
            elif locked_shift:
                matched = False
                for s, shift in enumerate(shifts):
                    if shift["id"] == locked_shift:
                        model.add(work[e, d, s] == 1)
                        matched = True
                if not matched:
                    model.add(off[e, d] == 1)
        for d in range(len(days) - 1):
            for s1, shift_a in enumerate(shifts):
                end_a = window(d, shift_a)[1]
                for s2, shift_b in enumerate(shifts):
                    if window(d + 1, shift_b)[0] - end_a < min_rest:
                        model.add(work[e, d, s1] + work[e, d + 1, s2] <= 1)
        model.add(
            sum(
                work[e, d, s] * int(shift["hours"])
                for d in range(len(days))
                for s, shift in enumerate(shifts)
            )
            <= max_hours
        )
        model.add(sum(off[e, d] for d in range(len(days))) >= min(min_offs, len(days)))

    shift_index = {shift["id"]: index for index, shift in enumerate(shifts)}
    for item in payload.get("previous") or []:
        if item["shift_id"] not in shift_index:
            continue
        employees_index = {employee["id"]: index for index, employee in enumerate(employees)}
        if item["employee_id"] not in employees_index:
            continue
        e = employees_index[item["employee_id"]]
        end_prev = window(-1, shifts[shift_index[item["shift_id"]]])[1]
        for s2, shift_b in enumerate(shifts):
            if window(0, shift_b)[0] - end_prev < min_rest:
                model.add(work[e, 0, s2] == 0)

    demand = _demand_index(payload, days, shifts, employees)
    shortage_vars = []
    surplus_vars = []
    for (day_index, shift_i, role), required in demand.items():
        crew = [
            work[e, day_index, shift_i]
            for e, employee in enumerate(employees)
            if employee["role"] == role
        ]
        if not crew or required <= 0:
            continue
        short = model.new_int_var(0, required, f"short_{day_index}_{shift_i}_{role}")
        extra = model.new_int_var(0, len(crew), f"extra_{day_index}_{shift_i}_{role}")
        model.add(sum(crew) + short - extra == required)
        shortage_vars.append(short)
        surplus_vars.append(extra)

    fairness = []
    for role in sorted({employee["role"] for employee in employees}):
        indexes = [e for e, employee in enumerate(employees) if employee["role"] == role]
        if len(indexes) < 2:
            continue
        night_totals = []
        sunday_totals = []
        for e in indexes:
            night_totals.append(
                sum(
                    work[e, d, s]
                    for d in range(len(days))
                    for s, shift in enumerate(shifts)
                    if shift.get("night")
                )
            )
            sunday_totals.append(
                sum(
                    work[e, d, s]
                    for d, day in enumerate(days)
                    if is_sunday(day)
                    for s in range(len(shifts))
                )
            )
        for label, totals in (("n", night_totals), ("s", sunday_totals)):
            top = model.new_int_var(0, len(days), f"top_{label}_{role}")
            bottom = model.new_int_var(0, len(days), f"bot_{label}_{role}")
            for total in totals:
                model.add(top >= total)
                model.add(bottom <= total)
            gap = model.new_int_var(0, len(days), f"gap_{label}_{role}")
            model.add(gap == top - bottom)
            fairness.append(gap)

    rotations = []
    for e in range(len(employees)):
        for d in range(len(days) - 1):
            for s1 in range(len(shifts)):
                for s2 in range(len(shifts)):
                    if s1 == s2:
                        continue
                    changed = model.new_bool_var(f"rot_{e}_{d}_{s1}_{s2}")
                    model.add(changed <= work[e, d, s1])
                    model.add(changed <= work[e, d + 1, s2])
                    model.add(changed >= work[e, d, s1] + work[e, d + 1, s2] - 1)
                    rotations.append(changed)

    model.minimize(
        sum(shortage_vars) * 1000
        + sum(surplus_vars) * 8
        + sum(fairness) * 5
        + sum(rotations) * 2
    )
    solver = cp_model.CpSolver()
    solver.parameters.max_time_in_seconds = float(payload.get("time_limit_seconds") or 8)
    solver.parameters.num_search_workers = 4
    status = solver.solve(model)
    if status not in (cp_model.OPTIMAL, cp_model.FEASIBLE):
        fallback = solve_greedy(payload)
        fallback["engine"] = "greedy-fallback"
        fallback["ortools_status"] = solver.status_name(status)
        return fallback

    assignments = []
    for e, employee in enumerate(employees):
        for d, day in enumerate(days):
            for s, shift in enumerate(shifts):
                if solver.value(work[e, d, s]) == 1:
                    assignments.append(
                        {
                            "employee_id": employee["id"],
                            "date": day,
                            "shift_id": shift["id"],
                            "role": employee["role"],
                        }
                    )
    name = "optimal" if status == cp_model.OPTIMAL else "feasible"
    return _package(payload, days, shifts, employees, assignments, name, "ortools")


def solve_greedy(payload: dict[str, Any]) -> dict[str, Any]:
    days = dates_of(payload["week_start"], int(payload.get("days") or 7))
    shifts = list(payload["shifts"])
    employees = [item for item in payload["employees"] if item.get("active", True)]
    min_rest = int(payload.get("min_rest_hours") or 12) * 60
    max_hours = int(payload.get("max_weekly_hours") or 48)
    min_offs = int(payload.get("min_rest_days") or 1)
    demand = _demand_index(payload, days, shifts, employees)
    locks = {
        (item["employee_id"], item["date"]): item["shift_id"]
        for item in payload.get("locked") or []
    }
    previous = {item["employee_id"]: item["shift_id"] for item in payload.get("previous") or []}
    shift_by_id = {shift["id"]: shift for shift in shifts}
    chosen: dict[tuple[str, str], str] = {}
    last_end: dict[str, int | None] = {employee["id"]: None for employee in employees}
    hours: dict[str, int] = {employee["id"]: 0 for employee in employees}
    offs: dict[str, int] = {employee["id"]: 0 for employee in employees}
    last_shift: dict[str, str | None] = {employee["id"]: None for employee in employees}
    nights: dict[str, int] = {employee["id"]: 0 for employee in employees}
    sundays: dict[str, int] = {employee["id"]: 0 for employee in employees}

    for employee in employees:
        prev_id = previous.get(employee["id"])
        if prev_id in shift_by_id:
            last_end[employee["id"]] = window(-1, shift_by_id[prev_id])[1]
            last_shift[employee["id"]] = prev_id

    for d, day in enumerate(days):
        for employee in employees:
            locked_shift = locks.get((employee["id"], day))
            blocked = day in set(employee.get("blocked") or [])
            if blocked or locked_shift == "off":
                offs[employee["id"]] += 1
                chosen[(employee["id"], day)] = "off"
                continue
            if not locked_shift or locked_shift not in shift_by_id:
                continue
            shift = shift_by_id[locked_shift]
            start, end = window(d, shift)
            prev = last_end[employee["id"]]
            if prev is not None and start - prev < min_rest:
                offs[employee["id"]] += 1
                chosen[(employee["id"], day)] = "off"
                continue
            if hours[employee["id"]] + int(shift["hours"]) > max_hours:
                offs[employee["id"]] += 1
                chosen[(employee["id"], day)] = "off"
                continue
            _take(employee, day, shift, d, chosen, last_end, hours, last_shift, nights, sundays)

        order = sorted(range(len(shifts)), key=lambda index: (not shifts[index].get("night"), shifts[index]["start"]))
        for s in order:
            shift = shifts[s]
            for role in sorted({employee["role"] for employee in employees}):
                required = demand.get((d, s, role), 0)
                if required <= 0:
                    continue
                already = sum(
                    1
                    for employee in employees
                    if employee["role"] == role and chosen.get((employee["id"], day)) == shift["id"]
                )
                need = required - already
                if need <= 0:
                    continue
                pool = []
                for employee in employees:
                    if employee["role"] != role or (employee["id"], day) in chosen:
                        continue
                    future_offs = offs[employee["id"]] + (len(days) - d - 1)
                    if future_offs < min_offs:
                        continue
                    start, end = window(d, shift)
                    prev = last_end[employee["id"]]
                    if prev is not None and start - prev < min_rest:
                        continue
                    if hours[employee["id"]] + int(shift["hours"]) > max_hours:
                        continue
                    continuity = 0 if last_shift[employee["id"]] == shift["id"] else 1
                    load = nights[employee["id"]] if shift.get("night") else 0
                    sun = sundays[employee["id"]] if is_sunday(day) else 0
                    pool.append((continuity, load, sun, hours[employee["id"]], employee["full_name"], employee))
                pool.sort()
                for *_score, employee in pool[:need]:
                    _take(employee, day, shift, d, chosen, last_end, hours, last_shift, nights, sundays)

        for employee in employees:
            if (employee["id"], day) not in chosen:
                offs[employee["id"]] += 1
                chosen[(employee["id"], day)] = "off"

    assignments = [
        {
            "employee_id": employee_id,
            "date": day,
            "shift_id": shift_id,
            "role": next(item["role"] for item in employees if item["id"] == employee_id),
        }
        for (employee_id, day), shift_id in chosen.items()
        if shift_id != "off"
    ]
    return _package(payload, days, shifts, employees, assignments, "greedy", "greedy")


def _take(employee, day, shift, day_index, chosen, last_end, hours, last_shift, nights, sundays):
    _start, end = window(day_index, shift)
    chosen[(employee["id"], day)] = shift["id"]
    last_end[employee["id"]] = end
    hours[employee["id"]] += int(shift["hours"])
    last_shift[employee["id"]] = shift["id"]
    if shift.get("night"):
        nights[employee["id"]] += 1
    if is_sunday(day):
        sundays[employee["id"]] += 1


def _demand_index(payload, days, shifts, employees):
    found = {}
    explicit = payload.get("demand") or []
    shift_index = {shift["id"]: index for index, shift in enumerate(shifts)}
    day_index = {day: index for index, day in enumerate(days)}
    if explicit:
        for item in explicit:
            if item["date"] not in day_index or item["shift_id"] not in shift_index:
                continue
            found[(day_index[item["date"]], shift_index[item["shift_id"]], item["role"])] = int(item["required"])
        return found
    rules = payload.get("demand_rules") or {}
    for role in {employee["role"] for employee in employees}:
        for d in range(len(days)):
            for s, shift in enumerate(shifts):
                required = int((rules.get(role) or {}).get(shift["id"]) or 0)
                if required:
                    found[(d, s, role)] = required
    return found


def _package(payload, days, shifts, employees, assignments, status, engine):
    by_key = {(item["date"], item["shift_id"], item["role"]): 0 for item in assignments}
    for item in assignments:
        by_key[(item["date"], item["shift_id"], item["role"])] = by_key.get(
            (item["date"], item["shift_id"], item["role"]), 0
        ) + 1
    demand = _demand_index(payload, days, shifts, employees)
    gaps = []
    shift_by_index = {index: shift["id"] for index, shift in enumerate(shifts)}
    day_by_index = {index: day for index, day in enumerate(days)}
    for (day_index, shift_index, role), required in demand.items():
        got = by_key.get((day_by_index[day_index], shift_by_index[shift_index], role), 0)
        if got < required:
            gaps.append(
                {
                    "date": day_by_index[day_index],
                    "shift_id": shift_by_index[shift_index],
                    "role": role,
                    "required": required,
                    "assigned": got,
                    "missing": required - got,
                }
            )
    metrics = _metrics(payload, employees, assignments, shifts)
    return {
        "status": status,
        "engine": engine,
        "assignments": assignments,
        "coverage_gaps": gaps,
        "metrics": metrics,
    }


def _metrics(payload, employees, assignments, shifts):
    shift_by_id = {shift["id"]: shift for shift in shifts}
    max_hours = int(payload.get("max_weekly_hours") or 48)
    per_employee = []
    totals = {"ordinary": 0, "extra": 0, "night": 0, "sunday": 0}
    for employee in employees:
        worked = [item for item in assignments if item["employee_id"] == employee["id"]]
        hours = 0
        night = 0
        sunday = 0
        for item in worked:
            shift = shift_by_id[item["shift_id"]]
            hours += int(shift["hours"])
            if shift.get("night"):
                night += int(shift["hours"])
            if is_sunday(item["date"]):
                sunday += int(shift["hours"])
        ordinary = min(hours, max_hours)
        extra = max(0, hours - max_hours)
        totals["ordinary"] += ordinary
        totals["extra"] += extra
        totals["night"] += night
        totals["sunday"] += sunday
        per_employee.append(
            {
                "employee_id": employee["id"],
                "name": employee.get("full_name") or employee["id"],
                "role": employee["role"],
                "hours": hours,
                "ordinary": ordinary,
                "extra": extra,
                "night": night,
                "sunday": sunday,
                "shifts": len(worked),
            }
        )
    return {"totals": totals, "employees": per_employee}


def _empty(days, status, engine):
    return {
        "status": status,
        "engine": engine,
        "assignments": [],
        "coverage_gaps": [],
        "metrics": {"totals": {"ordinary": 0, "extra": 0, "night": 0, "sunday": 0}, "employees": []},
        "days": days,
    }
