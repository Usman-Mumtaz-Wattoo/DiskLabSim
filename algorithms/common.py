"""Shared data structures, input validation, and result builders for DiskLab."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any

from config import ALGORITHM_METADATA, Config


class ValidationError(ValueError):
    """Raised when simulation parameters fail validation rules."""


@dataclass(frozen=True)
class RequestItem:
    """Represents an individual I/O request while preserving arrival identity."""

    index: int
    cylinder: int


@dataclass(frozen=True)
class MovementStep:
    """Represents one physical disk-head movement segment."""

    step: int
    from_cylinder: int
    to_cylinder: int
    distance: int
    cumulative_distance: int
    direction: str
    step_type: str  # "service" | "boundary" | "wrap"
    services_request: bool
    request_index: int | None
    request_cylinder: int | None
    action_label: str
    reason: str

    def to_dict(self) -> dict[str, Any]:
        """Serialize movement step for JSON API responses."""
        return {
            "step": self.step,
            "from_cylinder": self.from_cylinder,
            "to_cylinder": self.to_cylinder,
            "distance": self.distance,
            "cumulative_distance": self.cumulative_distance,
            "direction": self.direction,
            "step_type": self.step_type,
            "services_request": self.services_request,
            "request_index": self.request_index,
            "request_cylinder": self.request_cylinder,
            "action_label": self.action_label,
            "reason": self.reason,
        }


@dataclass(frozen=True)
class ValidatedSimulationInput:
    """Validated and normalized parameters for disk scheduling execution."""

    disk_size: int
    head_position: int
    requests: list[int]
    request_items: list[RequestItem]
    direction: str


def _is_strict_int(value: Any) -> bool:
    """Return True if value is an integer and not a boolean."""
    return isinstance(value, int) and not isinstance(value, bool)


def parse_strict_int(raw: Any, field_name: str) -> int:
    """Parse an integer from int or string without coercing floats or booleans."""
    if _is_strict_int(raw):
        return raw
    if isinstance(raw, str):
        stripped = raw.strip()
        if not stripped:
            raise ValidationError(f"{field_name} is required and must be an integer.")
        try:
            return int(stripped, 10)
        except ValueError as exc:
            raise ValidationError(f"{field_name} ('{stripped}') must be a valid integer.") from exc
    raise ValidationError(f"{field_name} must be an integer.")


def validate_disk_size(raw_disk_size: Any) -> int:
    """Validate that disk_size is a positive integer within supported bounds."""
    disk_size = parse_strict_int(raw_disk_size, "Disk size")
    if disk_size < 1:
        raise ValidationError("Disk size must be a positive integer (at least 1).")
    if disk_size > Config.MAX_DISK_SIZE:
        raise ValidationError(
            f"Disk size cannot exceed {Config.MAX_DISK_SIZE:,} cylinders."
        )
    return disk_size


def validate_head_position(raw_head: Any, disk_size: int) -> int:
    """Validate that initial head position falls within [0, disk_size - 1]."""
    head_position = parse_strict_int(raw_head, "Initial head position")
    max_cylinder = disk_size - 1
    if head_position < 0 or head_position > max_cylinder:
        raise ValidationError(
            f"Initial head position ({head_position}) must be between 0 and {max_cylinder} "
            f"for a disk size of {disk_size}."
        )
    return head_position


def parse_and_validate_requests(raw_requests: Any, disk_size: int) -> list[int]:
    """Parse and validate cylinder request queue from list or comma-separated string.

    Empty queues ([] or '') are valid and return an empty list.
    Malformed tokens, out-of-range cylinders, or trailing/empty comma items raise ValidationError.
    """
    max_cylinder = disk_size - 1
    parsed: list[int] = []

    if raw_requests is None:
        return []

    if isinstance(raw_requests, str):
        trimmed = raw_requests.strip()
        if not trimmed:
            return []
        tokens = raw_requests.split(",")
        for idx, token in enumerate(tokens, start=1):
            piece = token.strip()
            if not piece:
                raise ValidationError(
                    f"Request queue has an empty value at position {idx}. "
                    "Remove extra commas or enter a valid integer cylinder."
                )
            try:
                cyl = int(piece, 10)
            except ValueError as exc:
                raise ValidationError(
                    f"Invalid request '{piece}' at position {idx}: every request must be an integer."
                ) from exc
            parsed.append(cyl)
    elif isinstance(raw_requests, list):
        for idx, item in enumerate(raw_requests, start=1):
            if _is_strict_int(item):
                parsed.append(item)
            elif isinstance(item, str):
                piece = item.strip()
                if not piece:
                    raise ValidationError(
                        f"Request queue contains an empty string at position {idx}."
                    )
                try:
                    parsed.append(int(piece, 10))
                except ValueError as exc:
                    raise ValidationError(
                        f"Invalid request '{piece}' at position {idx}: every request must be an integer."
                    ) from exc
            else:
                raise ValidationError(
                    f"Invalid request at position {idx}: every request must be an integer."
                )
    else:
        raise ValidationError(
            "Request queue must be provided as a comma-separated string or a list of integers."
        )

    if len(parsed) > Config.MAX_REQUESTS:
        raise ValidationError(
            f"Request queue cannot exceed {Config.MAX_REQUESTS:,} requests."
        )

    for idx, cyl in enumerate(parsed, start=1):
        if cyl < 0 or cyl > max_cylinder:
            raise ValidationError(
                f"Request #{idx} ({cyl}) is outside the valid cylinder range "
                f"0 to {max_cylinder} (disk size {disk_size})."
            )

    return parsed


def validate_direction(raw_direction: Any) -> str:
    """Validate and normalize initial head movement direction ('left' or 'right')."""
    if raw_direction is None:
        return Config.DEFAULT_DIRECTION
    if not isinstance(raw_direction, str):
        raise ValidationError("Direction must be 'left' or 'right'.")
    normalized = raw_direction.strip().lower()
    if normalized not in ("left", "right"):
        raise ValidationError(
            f"Invalid direction '{raw_direction}'. Choose 'left' (towards 0) or 'right' (towards disk_size - 1)."
        )
    return normalized


def validate_algorithm_name(raw_algorithm: Any) -> str:
    """Validate and normalize scheduling algorithm identifier."""
    if not isinstance(raw_algorithm, str) or not raw_algorithm.strip():
        raise ValidationError("Algorithm selection is required.")
    normalized = raw_algorithm.strip().upper()
    if normalized == "CSCAN":
        normalized = "C-SCAN"
    if normalized not in ALGORITHM_METADATA:
        supported = ", ".join(ALGORITHM_METADATA.keys())
        raise ValidationError(
            f"Unsupported algorithm '{raw_algorithm}'. Supported algorithms: {supported}."
        )
    return normalized


def validate_simulation_inputs(
    disk_size: Any,
    head_position: Any,
    requests: Any,
    direction: Any = "right",
) -> ValidatedSimulationInput:
    """Validate all common simulation parameters and create indexed RequestItems."""
    valid_disk_size = validate_disk_size(disk_size)
    valid_head = validate_head_position(head_position, valid_disk_size)
    valid_requests = parse_and_validate_requests(requests, valid_disk_size)
    valid_direction = validate_direction(direction)
    items = [RequestItem(index=i, cylinder=cyl) for i, cyl in enumerate(valid_requests)]
    return ValidatedSimulationInput(
        disk_size=valid_disk_size,
        head_position=valid_head,
        requests=valid_requests,
        request_items=items,
        direction=valid_direction,
    )


def determine_step_direction(from_cyl: int, to_cyl: int) -> str:
    """Return physical movement direction label for a segment."""
    if to_cyl > from_cyl:
        return "right"
    if to_cyl < from_cyl:
        return "left"
    return "stationary"


class StepRecorder:
    """Helper to record physical disk head steps and maintain cumulative movement invariants."""

    def __init__(self, initial_head: int) -> None:
        self.initial_head: int = initial_head
        self.current_head: int = initial_head
        self.cumulative_distance: int = 0
        self.steps: list[MovementStep] = []
        self.serviced_items: list[RequestItem] = []

    def add_service_step(
        self,
        item: RequestItem,
        reason: str,
    ) -> None:
        """Record servicing a pending request."""
        distance = abs(item.cylinder - self.current_head)
        self.cumulative_distance += distance
        move_dir = determine_step_direction(self.current_head, item.cylinder)

        action_label = "Zero-Seek Service" if distance == 0 else "Service Request"

        step = MovementStep(
            step=len(self.steps) + 1,
            from_cylinder=self.current_head,
            to_cylinder=item.cylinder,
            distance=distance,
            cumulative_distance=self.cumulative_distance,
            direction=move_dir,
            step_type="service",
            services_request=True,
            request_index=item.index,
            request_cylinder=item.cylinder,
            action_label=action_label,
            reason=reason,
        )
        self.steps.append(step)
        self.serviced_items.append(item)
        self.current_head = item.cylinder

    def add_boundary_step(self, boundary_cylinder: int, reason: str) -> None:
        """Record non-servicing travel to physical disk boundary (0 or disk_size - 1)."""
        distance = abs(boundary_cylinder - self.current_head)
        self.cumulative_distance += distance
        move_dir = determine_step_direction(self.current_head, boundary_cylinder)
        step = MovementStep(
            step=len(self.steps) + 1,
            from_cylinder=self.current_head,
            to_cylinder=boundary_cylinder,
            distance=distance,
            cumulative_distance=self.cumulative_distance,
            direction=move_dir,
            step_type="boundary",
            services_request=False,
            request_index=None,
            request_cylinder=None,
            action_label="Boundary Travel",
            reason=reason,
        )
        self.steps.append(step)
        self.current_head = boundary_cylinder

    def add_wrap_step(self, target_boundary: int, reason: str) -> None:
        """Record non-servicing circular return jump between physical boundaries (C-SCAN)."""
        distance = abs(target_boundary - self.current_head)
        self.cumulative_distance += distance
        move_dir = determine_step_direction(self.current_head, target_boundary)
        step = MovementStep(
            step=len(self.steps) + 1,
            from_cylinder=self.current_head,
            to_cylinder=target_boundary,
            distance=distance,
            cumulative_distance=self.cumulative_distance,
            direction=move_dir,
            step_type="wrap",
            services_request=False,
            request_index=None,
            request_cylinder=None,
            action_label="Circular Wrap",
            reason=reason,
        )
        self.steps.append(step)
        self.current_head = target_boundary


def build_simulation_response(
    algorithm_code: str,
    validated: ValidatedSimulationInput,
    recorder: StepRecorder,
    explanatory_messages: list[str],
) -> dict[str, Any]:
    """Assemble a verified, standardized dictionary representing simulation output."""
    meta = ALGORITHM_METADATA[algorithm_code]
    total_requests = len(validated.requests)
    requests_serviced = len(recorder.serviced_items)

    # Sanity check invariants
    if requests_serviced != total_requests:
        raise RuntimeError(
            f"Internal invariant violation in {algorithm_code}: serviced "
            f"{requests_serviced} of {total_requests} requests."
        )

    serviced_indices = [item.index for item in recorder.serviced_items]
    if len(set(serviced_indices)) != total_requests:
        raise RuntimeError(
            f"Internal invariant violation in {algorithm_code}: duplicate or missing request index."
        )

    individual_distances = [step.distance for step in recorder.steps]
    cumulative_distances = [step.cumulative_distance for step in recorder.steps]
    total_movement = sum(individual_distances)
    if total_movement != recorder.cumulative_distance:
        raise RuntimeError("Cumulative head movement mismatch.")

    average_movement = (
        round(total_movement / requests_serviced, 4) if requests_serviced > 0 else 0.0
    )

    movement_path = [validated.head_position] + [step.to_cylinder for step in recorder.steps]
    service_order = [item.cylinder for item in recorder.serviced_items]

    return {
        "algorithm": algorithm_code,
        "algorithm_name": meta["name"],
        "algorithm_full_name": meta["full_name"],
        "uses_direction": meta["uses_direction"],
        "disk_size": validated.disk_size,
        "max_cylinder": validated.disk_size - 1,
        "initial_head": validated.head_position,
        "final_head": recorder.current_head,
        "direction": validated.direction,
        "request_queue": list(validated.requests),
        "service_order": service_order,
        "serviced_request_indices": serviced_indices,
        "movement_path": movement_path,
        "individual_distances": individual_distances,
        "cumulative_distances": cumulative_distances,
        "total_head_movement": total_movement,
        "average_head_movement": average_movement,
        "number_of_requests": total_requests,
        "requests_serviced": requests_serviced,
        "steps": [step.to_dict() for step in recorder.steps],
        "explanatory_messages": explanatory_messages,
    }
