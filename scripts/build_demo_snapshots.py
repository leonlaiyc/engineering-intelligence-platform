"""Record public synthetic equipment packages without starting the API or an LLM."""
import csv
import io
import json
import shutil
import sys
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend"))

from workbench.core.config import get_settings, resolve_path
from workbench.equipment.service import DATA_DICTIONARY, EquipmentDataService


def write_json(path, value):
    path.write_text(json.dumps(value, ensure_ascii=False, separators=(",", ":"), allow_nan=False) + "\n",
                    encoding="utf-8")


def main():
    settings = get_settings()["data"]
    service = EquipmentDataService(resolve_path(settings["database_path"]), date.fromisoformat(settings["snapshot_date"]),
                                   settings["min_lookback_days"], settings["max_lookback_days"],
                                   settings["baseline_days"])
    front = ROOT / "frontend"
    data = front / "data"
    for tool in service.tools:
        largest = service.data_package(tool, service.max_days)
        daily = largest["daily_trend"]
        sensors = largest["diagnostic"]["sensor_daily"]
        frame = service.analysis_frame(tool, service.max_days)
        reader = csv.reader(io.StringIO(frame.to_csv(index=False)))
        header = next(reader)
        packages = {}
        for days in range(service.min_days, service.max_days + 1):
            package = largest if days == service.max_days else service.data_package(tool, days)
            del package["daily_trend"]
            del package["diagnostic"]["sensor_daily"]
            packages[days] = package
        write_json(data / f"tool-{tool}.json",
                   {"packages": packages, "daily": daily, "sensors": sensors, "csv": [header, *reader]})

    write_json(data / "demo-evidence.json", {
        "findings": json.loads((ROOT / "analytics/outputs/findings_summary_tool_C.json").read_text(encoding="utf-8")),
        "dictionary": DATA_DICTIONARY,
    })
    shutil.copyfile(ROOT / "knowledge/images/pressure_control_loop.svg", front / "assets/pressure-control-loop.svg")


if __name__ == "__main__":
    main()
