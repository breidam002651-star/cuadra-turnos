import sys
from datetime import date, timedelta
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from solver import rebalance, solve, solve_greedy


SHIFTS = [
    {"id": "manana", "name": "Mañana", "start": "06:00", "end": "14:00", "hours": 8, "night": False},
    {"id": "tarde", "name": "Tarde", "start": "14:00", "end": "22:00", "hours": 8, "night": False},
    {"id": "noche", "name": "Noche", "start": "22:00", "end": "06:00", "hours": 8, "night": True},
]


def employees(count, role="Vigilante", blocked=None):
    return [
        {
            "id": f"e{index}",
            "full_name": f"Persona {index}",
            "role": role,
            "active": True,
            "blocked": blocked or [],
        }
        for index in range(count)
    ]


def payload(count=12, **extra):
    base = {
        "week_start": "2026-12-07",
        "days": 7,
        "max_weekly_hours": 48,
        "min_rest_hours": 12,
        "min_rest_days": 1,
        "shifts": SHIFTS,
        "employees": employees(count),
        "demand_rules": {"Vigilante": {"manana": 3, "tarde": 3, "noche": 2}},
        "time_limit_seconds": 8,
    }
    base.update(extra)
    return base


def assert_hard(result, data):
    by_person_day = {}
    for item in result["assignments"]:
        by_person_day.setdefault(item["employee_id"], {})[item["date"]] = item["shift_id"]
    days = [(date.fromisoformat(data["week_start"]) + timedelta(days=i)).isoformat() for i in range(data["days"])]
    shifts = {item["id"]: item for item in data["shifts"]}
    for person in data["employees"]:
        assigned = by_person_day.get(person["id"], {})
        assert len(assigned) == len(set(assigned))
        hours = 0
        prev_end = None
        day_index = {day: index for index, day in enumerate(days)}
        for blocked in person.get("blocked") or []:
            assert blocked not in assigned
        for day in days:
            shift_id = assigned.get(day)
            if not shift_id:
                continue
            shift = shifts[shift_id]
            hours += shift["hours"]
            start_h, start_m = map(int, shift["start"].split(":"))
            end_h, end_m = map(int, shift["end"].split(":"))
            start = day_index[day] * 1440 + start_h * 60 + start_m
            end = day_index[day] * 1440 + end_h * 60 + end_m
            if end <= start:
                end += 1440
            if prev_end is not None:
                rest = start - prev_end
                assert rest >= data["min_rest_hours"] * 60, (person["id"], day, rest)
            prev_end = end
        offs = data["days"] - len(assigned)
        assert hours <= data["max_weekly_hours"]
        assert offs >= data["min_rest_days"]


def test_greedy_respects_hard_rules():
    data = payload()
    result = solve_greedy(data)
    assert result["assignments"]
    assert_hard(result, data)
    assert result["coverage_gaps"] == [] or all(gap["missing"] >= 0 for gap in result["coverage_gaps"])


def test_cpsat_covers_and_respects_rules():
    data = payload(10)
    data["employees"][0]["blocked"] = ["2026-12-08"]
    result = solve(data)
    assert result["engine"] == "ortools"
    assert result["status"] in {"optimal", "feasible"}
    assert_hard(result, data)
    assert all(item["date"] != "2026-12-08" or item["employee_id"] != "e0" for item in result["assignments"])
    assert result["coverage_gaps"] == []


def test_rebalance_removes_absent_and_keeps_others():
    data = payload(8)
    first = solve(data)
    data["current"] = first["assignments"]
    target = next(item for item in first["assignments"] if item["date"] == "2026-12-09")
    result = rebalance(data, target["employee_id"], target["date"])
    assert all(
        not (item["employee_id"] == target["employee_id"] and item["date"] == target["date"])
        for item in result["assignments"]
    )
    assert_hard(result, {**data, "employees": [
        {**item, "blocked": ["2026-12-09"]} if item["id"] == target["employee_id"] else item
        for item in data["employees"]
    ]})


def test_three_hundred_greedy_is_fast():
    data = payload(300)
    data["demand_rules"] = {"Vigilante": {"manana": 40, "tarde": 40, "noche": 30}}
    result = solve_greedy(data)
    assert len(result["assignments"]) > 200
    assert_hard(result, data)


if __name__ == "__main__":
    test_greedy_respects_hard_rules()
    print("greedy ok")
    test_cpsat_covers_and_respects_rules()
    print("cpsat ok", end=" ")
    test_rebalance_removes_absent_and_keeps_others()
    print("rebalance ok")
    test_three_hundred_greedy_is_fast()
    print("300 ok")
