"""Shared assertion helpers for DiskLab algorithm test suites."""

from __future__ import annotations

from typing import Any


STANDARD_DISK_SIZE = 200
STANDARD_HEAD = 53
STANDARD_REQUESTS = [98, 183, 37, 122, 14, 124, 65, 67]


def assert_simulation_invariants(result: dict[str, Any], expected_requests: list[int]) -> None:
    """Assert universal mathematical invariants for any DiskLab simulation result."""
    assert result["number_of_requests"] == len(expected_requests)
    assert result["requests_serviced"] == len(expected_requests)
    assert sorted(result["service_order"]) == sorted(expected_requests)

    # Unique arrival indices serviced exactly once
    indices = result["serviced_request_indices"]
    assert len(indices) == len(expected_requests)
    assert sorted(indices) == list(range(len(expected_requests)))

    # Distances non-negative and sum equals total_head_movement
    distances = result["individual_distances"]
    assert all(d >= 0 for d in distances)
    assert sum(distances) == result["total_head_movement"]

    # Step records match movement_path and cumulative prefix sums
    steps = result["steps"]
    assert len(steps) == len(distances)
    assert result["movement_path"][0] == result["initial_head"]
    assert len(result["movement_path"]) == len(steps) + 1

    running_total = 0
    serviced_from_steps = []
    for idx, step in enumerate(steps):
        assert step["step"] == idx + 1
        assert step["distance"] == abs(step["to_cylinder"] - step["from_cylinder"])
        assert step["distance"] >= 0
        assert result["movement_path"][idx] == step["from_cylinder"]
        assert result["movement_path"][idx + 1] == step["to_cylinder"]
        running_total += step["distance"]
        assert step["cumulative_distance"] == running_total
        if step["services_request"]:
            serviced_from_steps.append(step["to_cylinder"])
        else:
            assert step["step_type"] in ("boundary", "wrap")
            assert step["request_index"] is None

    assert serviced_from_steps == result["service_order"]
    assert result["final_head"] == result["movement_path"][-1]
