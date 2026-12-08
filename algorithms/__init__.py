"""Unified interface for running and comparing DiskLab scheduling algorithms."""

from __future__ import annotations

from typing import Any, Callable

from algorithms.common import (
    ValidatedSimulationInput,
    ValidationError,
    validate_algorithm_name,
    validate_simulation_inputs,
)
from algorithms.cscan import run_cscan_validated, simulate_cscan
from algorithms.fcfs import run_fcfs_validated, simulate_fcfs
from algorithms.scan import run_scan_validated, simulate_scan
from algorithms.sstf import run_sstf_validated, simulate_sstf

ALGORITHM_ORDER: list[str] = ["FCFS", "SSTF", "SCAN", "C-SCAN"]

VALIDATED_RUNNERS: dict[str, Callable[[ValidatedSimulationInput], dict[str, Any]]] = {
    "FCFS": run_fcfs_validated,
    "SSTF": run_sstf_validated,
    "SCAN": run_scan_validated,
    "C-SCAN": run_cscan_validated,
}


def run_simulation(
    disk_size: Any,
    head_position: Any,
    requests: Any,
    direction: Any = "right",
    algorithm: Any = "FCFS",
) -> dict[str, Any]:
    """Validate parameters and run the requested disk scheduling algorithm."""
    algo_code = validate_algorithm_name(algorithm)
    validated = validate_simulation_inputs(disk_size, head_position, requests, direction)
    return VALIDATED_RUNNERS[algo_code](validated)


def compare_all_algorithms(
    disk_size: Any,
    head_position: Any,
    requests: Any,
    direction: Any = "right",
) -> dict[str, Any]:
    """Run all four algorithms on identical validated input and compute performance rankings."""
    validated = validate_simulation_inputs(disk_size, head_position, requests, direction)

    results_by_algo: dict[str, dict[str, Any]] = {}
    ordered_results: list[dict[str, Any]] = []

    for code in ALGORITHM_ORDER:
        sim = VALIDATED_RUNNERS[code](validated)
        results_by_algo[code] = sim
        ordered_results.append(sim)

    # Sort by lowest total head movement, preserving canonical algorithm order on ties
    sorted_sims = sorted(
        ordered_results,
        key=lambda item: (item["total_head_movement"], ALGORITHM_ORDER.index(item["algorithm"])),
    )

    # Compute standard competition rank (1, 1, 3...) alongside display order
    ranking: list[dict[str, Any]] = []
    prev_movement: int | None = None
    current_rank = 1
    movement_counts: dict[int, int] = {}
    for sim in sorted_sims:
        m = sim["total_head_movement"]
        movement_counts[m] = movement_counts.get(m, 0) + 1

    for idx, sim in enumerate(sorted_sims, start=1):
        movement = sim["total_head_movement"]
        if prev_movement is not None and movement > prev_movement:
            current_rank = idx
        prev_movement = movement
        ranking.append(
            {
                "rank": current_rank,
                "is_tie": movement_counts[movement] > 1,
                "algorithm": sim["algorithm"],
                "algorithm_full_name": sim["algorithm_full_name"],
                "total_head_movement": movement,
                "average_head_movement": sim["average_head_movement"],
                "number_of_requests": sim["number_of_requests"],
                "requests_serviced": sim["requests_serviced"],
                "final_head": sim["final_head"],
                "service_order": sim["service_order"],
                "movement_path": sim["movement_path"],
            }
        )

    lowest_movement = ranking[0]["total_head_movement"]
    highest_movement = ranking[-1]["total_head_movement"]
    spread = highest_movement - lowest_movement

    lowest_tied = [r["algorithm"] for r in ranking if r["total_head_movement"] == lowest_movement]
    highest_tied = [r["algorithm"] for r in ranking if r["total_head_movement"] == highest_movement]

    explanation = _build_comparison_explanation(
        validated=validated,
        results_by_algo=results_by_algo,
        lowest_tied=lowest_tied,
        highest_tied=highest_tied,
        lowest_movement=lowest_movement,
        highest_movement=highest_movement,
        spread=spread,
    )

    return {
        "inputs": {
            "disk_size": validated.disk_size,
            "max_cylinder": validated.disk_size - 1,
            "initial_head": validated.head_position,
            "request_queue": list(validated.requests),
            "direction": validated.direction,
            "number_of_requests": len(validated.requests),
        },
        "results": ordered_results,
        "results_by_algorithm": results_by_algo,
        "ranking": ranking,
        "lowest_movement": {
            "algorithm": ranking[0]["algorithm"],
            "algorithm_full_name": ranking[0]["algorithm_full_name"],
            "tied_algorithms": lowest_tied,
            "total_head_movement": lowest_movement,
            "average_head_movement": ranking[0]["average_head_movement"],
        },
        "highest_movement": {
            "algorithm": ranking[-1]["algorithm"],
            "algorithm_full_name": ranking[-1]["algorithm_full_name"],
            "tied_algorithms": highest_tied,
            "total_head_movement": highest_movement,
            "average_head_movement": ranking[-1]["average_head_movement"],
        },
        "movement_difference": spread,
        "explanation": explanation,
    }


def _build_comparison_explanation(
    validated: ValidatedSimulationInput,
    results_by_algo: dict[str, dict[str, Any]],
    lowest_tied: list[str],
    highest_tied: list[str],
    lowest_movement: int,
    highest_movement: int,
    spread: int,
) -> dict[str, Any]:
    """Generate accurate, workload-specific explanation of comparative behavior."""
    reqs = validated.requests
    head = validated.head_position
    max_cyl = validated.disk_size - 1

    if not reqs:
        return {
            "headline": "Empty Request Queue — Zero Movement Across All Algorithms",
            "lowest_summary": "All four algorithms produced 0 cylinders of head movement because no pending requests were submitted.",
            "highest_summary": "No algorithm incurred additional boundary travel on an empty queue.",
            "workload_behavior": (
                f"With the head positioned at cylinder {head} and 0 pending requests, "
                "no seeks or directional reversals are triggered."
            ),
            "tradeoff_note": (
                "Lowest total head movement is only one evaluation metric. Real operating systems also weigh "
                "fairness, worst-case waiting time, starvation prevention, and response-time predictability."
            ),
        }

    lowest_label = ", ".join(lowest_tied)
    highest_label = ", ".join(highest_tied)

    left_count = sum(1 for c in reqs if c < head)
    right_count = sum(1 for c in reqs if c > head)
    at_head_count = sum(1 for c in reqs if c == head)

    scan_dist = results_by_algo["SCAN"]["total_head_movement"]
    cscan_dist = results_by_algo["C-SCAN"]["total_head_movement"]

    behavior_points: list[str] = []
    if left_count > 0 and right_count > 0:
        behavior_points.append(
            f"The queue spans both sides of initial head cylinder {head} ({left_count} left, {right_count} right"
            + (f", {at_head_count} at head" if at_head_count else "")
            + "), requiring directional algorithms (SCAN and C-SCAN) to reverse or wrap across the platter."
        )
    elif left_count == 0 and right_count > 0:
        behavior_points.append(
            f"All non-zero-seek requests lie to the right of cylinder {head}."
            + (
                " Because the initial direction is left, SCAN and C-SCAN travel to boundary 0 first before reaching them."
                if validated.direction == "left"
                else " Because the initial direction matches the request side, SCAN and C-SCAN complete in a single rightward pass."
            )
        )
    elif right_count == 0 and left_count > 0:
        behavior_points.append(
            f"All non-zero-seek requests lie to the left of cylinder {head}."
            + (
                f" Because the initial direction is right, SCAN and C-SCAN sweep to upper boundary {max_cyl} first before servicing them."
                if validated.direction == "right"
                else " Because the initial direction matches the request side, SCAN and C-SCAN complete in a single leftward pass."
            )
        )

    if cscan_dist > scan_dist:
        behavior_points.append(
            f"C-SCAN traveled {cscan_dist - scan_dist} more cylinders than SCAN due to its full boundary-to-boundary circular wrap for uniform wait times."
        )

    return {
        "headline": (
            f"{lowest_label} achieved the lowest movement ({lowest_movement} cylinders)"
            if spread > 0
            else f"All four algorithms tied at {lowest_movement} cylinders"
        ),
        "lowest_summary": (
            f"Lowest head movement: {lowest_label} with {lowest_movement} cylinders "
            f"(avg {results_by_algo[lowest_tied[0]]['average_head_movement']:.2f} cylinders/request)."
        ),
        "highest_summary": (
            f"Highest head movement: {highest_label} with {highest_movement} cylinders "
            f"(a difference of {spread} cylinders across this {len(reqs)}-request workload)."
        ),
        "workload_behavior": " ".join(behavior_points)
        if behavior_points
        else "All requests are positioned directly at the starting head cylinder, resulting in zero seek movement.",
        "tradeoff_note": (
            "Lowest head movement does not make an algorithm universally superior. SSTF minimizes local seek distance "
            "but can starve distant cylinders under heavy localized I/O, FCFS guarantees strict arrival fairness, "
            "SCAN prevents starvation via bidirectional sweeps, and C-SCAN provides more uniform waiting times despite circular return travel."
        ),
    }


__all__ = [
    "ALGORITHM_ORDER",
    "ValidationError",
    "compare_all_algorithms",
    "run_simulation",
    "simulate_cscan",
    "simulate_fcfs",
    "simulate_scan",
    "simulate_sstf",
]
