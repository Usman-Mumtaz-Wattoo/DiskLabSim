"""Circular SCAN (C-SCAN) disk scheduling implementation."""

from __future__ import annotations

from typing import Any

from algorithms.common import (
    StepRecorder,
    ValidatedSimulationInput,
    build_simulation_response,
    validate_simulation_inputs,
)


def simulate_cscan(
    disk_size: int,
    head_position: int,
    requests: list[int] | str,
    direction: str = "right",
) -> dict[str, Any]:
    """Execute C-SCAN scheduling on validated inputs."""
    validated = validate_simulation_inputs(disk_size, head_position, requests, direction)
    return run_cscan_validated(validated)


def run_cscan_validated(validated: ValidatedSimulationInput) -> dict[str, Any]:
    """Run C-SCAN using pre-validated simulation parameters."""
    recorder = StepRecorder(validated.head_position)
    messages: list[str] = []
    max_cylinder = validated.disk_size - 1
    head = validated.head_position

    if not validated.request_items:
        messages.append(
            f"Request queue is empty. Disk head remains stationary at cylinder {head}."
        )
        return build_simulation_response("C-SCAN", validated, recorder, messages)

    if validated.direction == "right":
        first_pass = sorted(
            [r for r in validated.request_items if r.cylinder >= head],
            key=lambda r: (r.cylinder, r.index),
        )
        second_pass = sorted(
            [r for r in validated.request_items if r.cylinder < head],
            key=lambda r: (r.cylinder, r.index),
        )
        end_boundary = max_cylinder
        wrap_boundary = 0
        dir_desc = f"right (0 -> {max_cylinder})"
    else:
        first_pass = sorted(
            [r for r in validated.request_items if r.cylinder <= head],
            key=lambda r: (-r.cylinder, r.index),
        )
        second_pass = sorted(
            [r for r in validated.request_items if r.cylinder > head],
            key=lambda r: (-r.cylinder, r.index),
        )
        end_boundary = 0
        wrap_boundary = max_cylinder
        dir_desc = f"left ({max_cylinder} -> 0)"

    messages.append(
        f"C-SCAN services requests strictly in one direction: {dir_desc}."
    )

    for item in first_pass:
        from_cyl = recorder.current_head
        dist = abs(item.cylinder - from_cyl)
        if dist == 0:
            reason = (
                f"Serviced request #{item.index + 1} at cylinder {item.cylinder} "
                f"(located at current head cylinder during {validated.direction}ward pass; 0 movement)."
            )
        else:
            reason = (
                f"Sweeping {validated.direction}: serviced request #{item.index + 1} "
                f"at cylinder {item.cylinder} ({dist} cylinders from {from_cyl})."
            )
        recorder.add_service_step(item, reason=reason)

    if second_pass:
        if recorder.current_head != end_boundary:
            dist_to_end = abs(end_boundary - recorder.current_head)
            recorder.add_boundary_step(
                end_boundary,
                reason=(
                    f"C-SCAN boundary rule: continued {validated.direction} to physical boundary "
                    f"at cylinder {end_boundary} ({dist_to_end} cylinders) before wrapping; no request serviced."
                ),
            )

        wrap_dist = abs(wrap_boundary - recorder.current_head)
        recorder.add_wrap_step(
            wrap_boundary,
            reason=(
                f"Circular return jump from cylinder {end_boundary} to opposite boundary cylinder {wrap_boundary} "
                f"({wrap_dist} cylinders); no requests are serviced during the return sweep."
            ),
        )
        messages.append(
            f"Reached cylinder {end_boundary}, jumped circularly to cylinder {wrap_boundary} "
            f"({wrap_dist} cylinders), and resumed servicing {validated.direction}."
        )

        for item in second_pass:
            from_cyl = recorder.current_head
            dist = abs(item.cylinder - from_cyl)
            if dist == 0:
                reason = (
                    f"Resuming {validated.direction}ward pass from boundary {wrap_boundary}: "
                    f"serviced request #{item.index + 1} at cylinder {item.cylinder} (0 movement after wrap)."
                )
            else:
                reason = (
                    f"Continuing {validated.direction}ward pass after circular jump: serviced request "
                    f"#{item.index + 1} at cylinder {item.cylinder} ({dist} cylinders from {from_cyl})."
                )
            recorder.add_service_step(item, reason=reason)
    else:
        messages.append(
            "All pending requests were satisfied on the initial directional pass; no boundary wrap was needed."
        )

    messages.append(
        f"C-SCAN completed with {recorder.cumulative_distance} cylinders of total physical head movement."
    )
    return build_simulation_response("C-SCAN", validated, recorder, messages)
