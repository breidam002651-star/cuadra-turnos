import sys
from datetime import date
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from parser import parse_message

TODAY = date(2026, 12, 5)


def test_absence_tomorrow():
    parsed = parse_message("No puedo ir mañana, estoy enfermo", TODAY)
    assert parsed["intent"] == "ausencia"
    assert parsed["date"] == "2026-12-06"
    assert parsed["confidence"] == "alta"


def test_shift_phrase_is_not_tomorrow():
    parsed = parse_message("Quiero el turno de la mañana el lunes", TODAY)
    assert parsed["shift"] == "manana"
    assert parsed["date"] == "2026-12-07"
    assert parsed["intent"] == "cambio"


def test_query():
    parsed = parse_message("Cuál es mi horario", TODAY)
    assert parsed["intent"] == "consulta"
    assert parsed["date"] is None


if __name__ == "__main__":
    test_absence_tomorrow()
    test_shift_phrase_is_not_tomorrow()
    test_query()
    print("parser ok")
