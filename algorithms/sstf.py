"""Shortest Seek Time First (SSTF) disk scheduling implementation."""

from __future__ import annotations

from typing import Any

from algorithms.common import (
    RequestItem,
    StepRecorder,
    ValidatedSimulationInput,
    build_simulation_response,
    validate_simulation_inputs,
)


def simulate_sstf(
    disk_size: int,
    head_position: int,
    requests: list[int] | str,
    direction: str = "right",
) -> dict[str, Any]:
    """Execute SSTF scheduling on validated inputs."""
    validated = validate_simulation_inputs(disk_size, head_position, requests, direction)
    return run_sstf_validated(validated)


def run_sstf_validated(validated: ValidatedSimulationInput) -> dict[str, Any]:
    """Run SSTF using pre-validated simulation parameters.

    Tie-breaking convention:
    1. Minimum absolute distance from current head cylinder.
    2. Lower cylinder number.
    3. Earlier arrival index in original request queue.
    """
    recorder = StepRecorder(validated.head_position)
    messages: list[str] = []

    if not validated.request_items:
        messages.append(
            f"Request queue is empty. Disk head remains stationary at cylinder {validated.head_position}."
        )
        return build_simulation_response("SSTF", validated, recorder, messages)

    messages.append(
        "SSTF greedily selects the pending request closest to the current head position "
        "(ties broken by lower cylinder number, then original arrival order)."
    )

    pending: list[RequestItem] = list(validated.request_items)
    tie_broken = False

    while pending:
        current = recorder.current_head
        best = min(
            pending,
            key=lambda req: (abs(req.cylinder - current), req.cylinder, req.index),
        )
        min_dist = abs(best.cylinder - current)
        same_dist_candidates = [
            req for req in pending if abs(req.cylinder - current) == min_dist
        ]

        distinct_tied_cylinders = {req.cylinder for req in same_dist_candidates}

        if min_dist == 0:
            if len(same_dist_candidates) > 1:
                reason = (
                    f"Selected request #{best.index + 1} at current head cylinder {best.cylinder} "
                    f"(0 seek distance; duplicate cylinder tie broken by arrival order)."
                )
            else:
                reason = (
                    f"Selected request #{best.index + 1} already located at head cylinder {best.cylinder} "
                    f"(0 cylinder seek)."
                )
        elif len(distinct_tied_cylinders) > 1:
            tie_broken = True
            other_cyls = sorted(c for c in distinct_tied_cylinders if c != best.cylinder)
            reason = (
                f"Selected request #{best.index + 1} at cylinder {best.cylinder} ({min_dist} cylinders from {current}); "
                f"tied seek distance with cylinder(s) {', '.join(map(str, other_cyls))} resolved by choosing the lower cylinder."
            )
        elif len(same_dist_candidates) > 1:
            reason = (
                f"Selected request #{best.index + 1} at cylinder {best.cylinder} ({min_dist} cylinders from {current}); "
                f"duplicate request tie resolved by original arrival order."
            )
        else:
            reason = (
                f"Selected nearest pending request #{best.index + 1} at cylinder {best.cylinder} "
                f"({min_dist} cylinders from {current})."
            )

        recorder.add_service_step(best, reason=reason)
        pending.remove(best)

    if tie_broken:
        messages.append(
            "One or more equidistant seek ties occurred and were resolved deterministically toward the lower cylinder."
        )
    messages.append(
        f"Serviced all {len(validated.request_items)} request(s) with {recorder.cumulative_distance} cylinders of total movement."
    )
    return build_simulation_response("SSTF", validated, recorder, messages)
