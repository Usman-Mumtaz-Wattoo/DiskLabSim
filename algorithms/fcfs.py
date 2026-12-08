"""First Come, First Served (FCFS) disk scheduling implementation."""

from __future__ import annotations

from typing import Any

from algorithms.common import (
    StepRecorder,
    ValidatedSimulationInput,
    build_simulation_response,
    validate_simulation_inputs,
)


def simulate_fcfs(
    disk_size: int,
    head_position: int,
    requests: list[int] | str,
    direction: str = "right",
) -> dict[str, Any]:
    """Execute FCFS scheduling on validated inputs."""
    validated = validate_simulation_inputs(disk_size, head_position, requests, direction)
    return run_fcfs_validated(validated)


def run_fcfs_validated(validated: ValidatedSimulationInput) -> dict[str, Any]:
    """Run FCFS using pre-validated simulation parameters."""
    recorder = StepRecorder(validated.head_position)
    messages: list[str] = []

    if not validated.request_items:
        messages.append(
            f"Request queue is empty. Disk head remains stationary at cylinder {validated.head_position}."
        )
        return build_simulation_response("FCFS", validated, recorder, messages)

    messages.append(
        "FCFS processes requests strictly in arrival order without reordering; initial direction does not alter execution."
    )

    for item in validated.request_items:
        from_cyl = recorder.current_head
        dist = abs(item.cylinder - from_cyl)
        if dist == 0:
            reason = (
                f"Selected request #{item.index + 1} (cylinder {item.cylinder}) next in arrival order; "
                f"head is already at cylinder {item.cylinder} (0 cylinder seek)."
            )
        else:
            reason = (
                f"Selected request #{item.index + 1} (cylinder {item.cylinder}) next in arrival order; "
                f"moved {dist} cylinders from {from_cyl} to {item.cylinder}."
            )
        recorder.add_service_step(item, reason=reason)

    messages.append(
        f"Completed {len(validated.request_items)} request(s) across {recorder.cumulative_distance} cylinders of head movement."
    )
    return build_simulation_response("FCFS", validated, recorder, messages)
