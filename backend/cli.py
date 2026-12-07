"""Lee un problema por stdin y escribe la malla por stdout."""

import json
import sys

from solver import rebalance, solve


def main() -> None:
    payload = json.load(sys.stdin)
    if payload.get("mode") == "rebalance":
        result = rebalance(payload, payload["employee_id"], payload["date"])
    else:
        result = solve(payload)
    json.dump(result, sys.stdout, ensure_ascii=False)


if __name__ == "__main__":
    main()
