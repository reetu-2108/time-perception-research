from __future__ import annotations

import csv
import math
from collections import defaultdict
from pathlib import Path
from statistics import mean, stdev


ROOT_DIR = Path(__file__).resolve().parents[1]
RAW_DATA_DIR = ROOT_DIR / "data" / "raw"
PROCESSED_DATA_DIR = ROOT_DIR / "data" / "processed"
COMBINED_CSV_PATH = PROCESSED_DATA_DIR / "combined_trials.csv"


NUMERIC_FIELDS = {
    "trialNumber",
    "durationMs",
    "estimateMs",
    "errorMs",
    "absoluteErrorMs",
    "responseLatencyMs",
}


def main() -> None:
    rows = load_raw_trial_rows()

    if not rows:
        print("No participant CSV files found yet.")
        print(f"Add exported session CSVs to: {RAW_DATA_DIR}")
        return

    write_combined_csv(rows)
    print(f"Combined {len(rows)} trial records into {COMBINED_CSV_PATH}")
    print()

    print_condition_summary(rows)
    print()
    print_memory_summary(rows)


def load_raw_trial_rows() -> list[dict[str, object]]:
    csv_paths = sorted(
        path for path in RAW_DATA_DIR.glob("*.csv")
        if path.name != COMBINED_CSV_PATH.name
    )
    rows: list[dict[str, object]] = []

    for csv_path in csv_paths:
        with csv_path.open("r", encoding="utf-8", newline="") as file:
            reader = csv.DictReader(file)

            for row in reader:
                normalized = normalize_row(row)
                normalized["sourceFile"] = csv_path.name
                rows.append(normalized)

    return rows


def normalize_row(row: dict[str, str]) -> dict[str, object]:
    normalized: dict[str, object] = {}

    for key, value in row.items():
        if key in NUMERIC_FIELDS:
            normalized[key] = parse_number(value)
        elif key == "memoryCorrect":
            normalized[key] = parse_bool(value)
        else:
            normalized[key] = value

    if not normalized.get("condition"):
        normalized["condition"] = "normal"

    return normalized


def write_combined_csv(rows: list[dict[str, object]]) -> None:
    PROCESSED_DATA_DIR.mkdir(parents=True, exist_ok=True)
    fieldnames = collect_fieldnames(rows)

    with COMBINED_CSV_PATH.open("w", encoding="utf-8", newline="") as file:
        writer = csv.DictWriter(file, fieldnames=fieldnames)
        writer.writeheader()
        writer.writerows(rows)


def collect_fieldnames(rows: list[dict[str, object]]) -> list[str]:
    preferred_order = [
        "sourceFile",
        "participantId",
        "sessionStartedAt",
        "trialNumber",
        "condition",
        "durationMs",
        "memoryTarget",
        "memoryResponse",
        "memoryCorrect",
        "estimateMs",
        "errorMs",
        "absoluteErrorMs",
        "responseLatencyMs",
        "shownAt",
        "completedAt",
        "userAgent",
    ]
    available = set().union(*(row.keys() for row in rows))
    remaining = sorted(available - set(preferred_order))

    return [field for field in preferred_order if field in available] + remaining


def print_condition_summary(rows: list[dict[str, object]]) -> None:
    print("Condition Summary")
    print("-----------------")

    grouped = group_by_condition(rows)

    for condition in sorted(grouped):
        condition_rows = grouped[condition]
        errors = numeric_values(condition_rows, "errorMs")
        absolute_errors = numeric_values(condition_rows, "absoluteErrorMs")
        latencies = numeric_values(condition_rows, "responseLatencyMs")
        participants = {str(row.get("participantId", "")) for row in condition_rows}

        print(f"{condition}:")
        print(f"  participants: {len(participants)}")
        print(f"  trials: {len(condition_rows)}")
        print(f"  mean error: {format_ms(errors)}")
        print(f"  mean absolute error: {format_ms(absolute_errors)}")
        print(f"  response latency: {format_ms(latencies)}")

    if {"normal", "cognitive_load"}.issubset(grouped):
        normal_mae = numeric_values(grouped["normal"], "absoluteErrorMs")
        load_mae = numeric_values(grouped["cognitive_load"], "absoluteErrorMs")
        difference = mean(load_mae) - mean(normal_mae)

        print()
        print("Condition Difference")
        print("--------------------")
        print(f"cognitive_load MAE - normal MAE: {round(difference, 2)} ms")
        print(f"Cohen's d estimate: {round(cohens_d(load_mae, normal_mae), 3)}")


def print_memory_summary(rows: list[dict[str, object]]) -> None:
    memory_rows = [
        row for row in rows
        if row.get("condition") == "cognitive_load"
    ]

    print("Memory Summary")
    print("--------------")

    if not memory_rows:
        print("No cognitive-load trials found yet.")
        return

    correct_count = sum(1 for row in memory_rows if row.get("memoryCorrect") is True)
    accuracy = correct_count / len(memory_rows) * 100

    print(f"memory trials: {len(memory_rows)}")
    print(f"correct recalls: {correct_count}")
    print(f"memory accuracy: {round(accuracy, 2)}%")


def group_by_condition(rows: list[dict[str, object]]) -> dict[str, list[dict[str, object]]]:
    grouped: dict[str, list[dict[str, object]]] = defaultdict(list)

    for row in rows:
        grouped[str(row.get("condition", "normal"))].append(row)

    return grouped


def numeric_values(rows: list[dict[str, object]], field: str) -> list[float]:
    return [
        float(row[field])
        for row in rows
        if isinstance(row.get(field), (int, float)) and math.isfinite(float(row[field]))
    ]


def format_ms(values: list[float]) -> str:
    if not values:
        return "n/a"

    return f"{round(mean(values), 2)} ms"


def cohens_d(group_a: list[float], group_b: list[float]) -> float:
    if len(group_a) < 2 or len(group_b) < 2:
        return 0.0

    pooled_variance = (
        ((len(group_a) - 1) * stdev(group_a) ** 2)
        + ((len(group_b) - 1) * stdev(group_b) ** 2)
    ) / (len(group_a) + len(group_b) - 2)

    if pooled_variance == 0:
        return 0.0

    return (mean(group_a) - mean(group_b)) / math.sqrt(pooled_variance)


def parse_number(value: str) -> float | str:
    if value == "":
        return ""

    try:
        number = float(value)
    except ValueError:
        return value

    if number.is_integer():
        return int(number)

    return number


def parse_bool(value: str) -> bool | str:
    normalized = value.strip().lower()

    if normalized == "true":
        return True

    if normalized == "false":
        return False

    return value


if __name__ == "__main__":
    main()
