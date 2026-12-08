"""SCAN (Elevator) disk scheduling implementation."""

from __future__ import annotations

from typing import Any

from algorithms.common import (
    StepRecorder,
    ValidatedSimulationInput,
    build_simulation_response,
    validate_simulation_inputs,
)


def simulate_scan(
    disk_size: int,
    head_position: int,
    requests: list[int] | str,
    direction: str = "right",
) -> dict[str, Any]:
    """Execute SCAN (Elevator) scheduling on validated inputs."""
    validated = validate_simulation_inputs(disk_size, head_position, requests, direction)
    return run_scan_validated(validated)


def run_scan_validated(validated: ValidatedSimulationInput) -> dict[str, Any]:
    """Run SCAN using pre-validated simulation parameters."""
    recorder = StepRecorder(validated.head_position)
    messages: list[str] = []
    max_cylinder = validated.disk_size - 1
    head = validated.head_position

    if not validated.request_items:
        messages.append(
            f"Request queue is empty. Disk head remains stationary at cylinder {head}."
        )
        return build_simulation_response("SCAN", validated, recorder, messages)

    if validated.direction == "right":
        first_pass = sorted(
            [r for r in validated.request_items if r.cylinder >= head],
            key=lambda r: (r.cylinder, r.index),
        )
        second_pass = sorted(
            [r for r in validated.request_items if r.cylinder < head],
            key=lambda r: (-r.cylinder, r.index),
        )
        boundary = max_cylinder
        initial_dir_label = f"right (towards cylinder {max_cylinder})"
        reverse_dir_label = "left (towards cylinder 0)"
    else:
        first_pass = sorted(
            [r for r in validated.request_items if r.cylinder <= head],
            key=lambda r: (-r.cylinder, r.index),
        )
        second_pass = sorted(
            [r for r in validated.request_items if r.cylinder > head],
            key=lambda r: (r.cylinder, r.index),
        )
        boundary = 0
        initial_dir_label = "left (towards cylinder 0)"
        reverse_dir_label = f"right (towards cylinder {max_cylinder})"

    messages.append(
        f"SCAN begins sweeping {initial_dir_label} from cylinder {head}."
    )

    for item in first_pass:
        from_cyl = recorder.current_head
        dist = abs(item.cylinder - from_cyl)
        if dist == 0:
            reason = (
                f"Serviced request #{item.index + 1} at cylinder {item.cylinder} "
                f"(located at current head cylinder during {validated.direction}ward sweep; 0 movement)."
            )
        else:
            reason = (
                f"Sweeping {validated.direction}: serviced next encountered request #{item.index + 1} "
                f"at cylinder {item.cylinder} ({dist} cylinders from {from_cyl})."
            )
        recorder.add_service_step(item, reason=reason)

    if second_pass:
        if recorder.current_head != boundary:
            dist_to_boundary = abs(boundary - recorder.current_head)
            recorder.add_boundary_step(
                boundary,
                reason=(
                    f"SCAN elevator rule: continued {validated.direction} to physical disk boundary "
                    f"at cylinder {boundary} ({dist_to_boundary} cylinders) before reversing; no request serviced."
                ),
            )
            messages.append(
                f"Reached physical boundary cylinder {boundary} before reversing {reverse_dir_label}."
            )
        else:
            messages.append(
                f"Head reached boundary cylinder {boundary} while servicing a boundary request, then reversed {reverse_dir_label}."
            )

        reversed_dir = "left" if validated.direction == "right" else "right"
        for idx, item in enumerate(second_pass):
            from_cyl = recorder.current_head
            dist = abs(item.cylinder - from_cyl)
            prefix = (
                f"Reversed direction to {reversed_dir} after boundary {boundary}: "
                if idx == 0
                else f"Continuing {reversed_dir}ward sweep: "
            )
            reason = (
                f"{prefix}serviced request #{item.index + 1} at cylinder {item.cylinder} "
                f"({dist} cylinders from {from_cyl})."
            )
            recorder.add_service_step(item, reason=reason)
    else:
        messages.append(
            "All pending requests were satisfied on the initial sweep; no boundary reversal was required."
        )

    messages.append(
        f"SCAN completed with {recorder.cumulative_distance} cylinders of total physical head movement."
    )
    return build_simulation_response("SCAN", validated, recorder, messages)
