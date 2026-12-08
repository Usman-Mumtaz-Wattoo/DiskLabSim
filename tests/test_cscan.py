"""Unit tests for C-SCAN (Circular SCAN) disk scheduling."""

from algorithms.cscan import simulate_cscan
from tests import (
    STANDARD_DISK_SIZE,
    STANDARD_HEAD,
    STANDARD_REQUESTS,
    assert_simulation_invariants,
)


def test_cscan_standard_benchmark_right():
    res = simulate_cscan(STANDARD_DISK_SIZE, STANDARD_HEAD, STANDARD_REQUESTS, "right")
    assert res["total_head_movement"] == 382
    assert res["service_order"] == [65, 67, 98, 122, 124, 183, 14, 37]
    assert res["movement_path"] == [53, 65, 67, 98, 122, 124, 183, 199, 0, 14, 37]

    non_service = [s for s in res["steps"] if not s["services_request"]]
    assert len(non_service) == 2
    assert non_service[0]["step_type"] == "boundary"
    assert non_service[0]["to_cylinder"] == 199
    assert non_service[1]["step_type"] == "wrap"
    assert non_service[1]["to_cylinder"] == 0
    assert_simulation_invariants(res, STANDARD_REQUESTS)


def test_cscan_standard_benchmark_left():
    res = simulate_cscan(STANDARD_DISK_SIZE, STANDARD_HEAD, STANDARD_REQUESTS, "left")
    # 53 -> 37 -> 14 -> 0 (boundary: 53) -> 199 (wrap: 199) -> 183 -> 124 -> 122 -> 98 -> 67 -> 65 (199 - 65 = 134)
    assert res["total_head_movement"] == 53 + 199 + (199 - 65)
    assert res["service_order"] == [37, 14, 183, 124, 122, 98, 67, 65]
    assert res["movement_path"] == [53, 37, 14, 0, 199, 183, 124, 122, 98, 67, 65]
    assert_simulation_invariants(res, STANDARD_REQUESTS)


def test_cscan_requests_at_both_boundaries():
    # Right: 50 -> 199 (services 199) -> 0 (wrap, non-servicing) -> 0 (services 0)
    res_right = simulate_cscan(200, 50, [0, 199], "right")
    assert res_right["service_order"] == [199, 0]
    assert res_right["movement_path"] == [50, 199, 0, 0]
    assert res_right["total_head_movement"] == (199 - 50) + 199
    assert_simulation_invariants(res_right, [0, 199])

    # Left: 50 -> 0 (services 0) -> 199 (wrap, non-servicing) -> 199 (services 199)
    res_left = simulate_cscan(200, 50, [0, 199], "left")
    assert res_left["service_order"] == [0, 199]
    assert res_left["movement_path"] == [50, 0, 199, 199]
    assert res_left["total_head_movement"] == 50 + 199
    assert_simulation_invariants(res_left, [0, 199])


def test_cscan_wrap_does_not_itself_service_boundary_zero_request():
    reqs = [100, 0, 25]
    res = simulate_cscan(200, 50, reqs, "right")
    assert res["service_order"] == [100, 0, 25]
    wrap_steps = [s for s in res["steps"] if s["step_type"] == "wrap"]
    assert len(wrap_steps) == 1
    assert wrap_steps[0]["from_cylinder"] == 199
    assert wrap_steps[0]["to_cylinder"] == 0
    assert wrap_steps[0]["services_request"] is False
    assert res["total_head_movement"] == (199 - 50) + 199 + 25
    assert_simulation_invariants(res, reqs)


def test_cscan_no_requests_in_initial_direction():
    reqs = [70, 100]
    res = simulate_cscan(200, 50, reqs, "left")
    assert res["service_order"] == [100, 70]
    assert res["movement_path"] == [50, 0, 199, 100, 70]
    assert res["total_head_movement"] == 50 + 199 + (199 - 70)
    assert_simulation_invariants(res, reqs)


def test_cscan_all_requests_in_initial_direction():
    reqs = [70, 100]
    res = simulate_cscan(200, 50, reqs, "right")
    assert res["service_order"] == [70, 100]
    assert res["movement_path"] == [50, 70, 100]
    assert res["total_head_movement"] == 50
    assert_simulation_invariants(res, reqs)


def test_cscan_empty_and_disk_size_one():
    empty = simulate_cscan(200, 50, [], "right")
    assert empty["total_head_movement"] == 0
    assert_simulation_invariants(empty, [])

    d1 = simulate_cscan(1, 0, [0], "right")
    assert d1["total_head_movement"] == 0
    assert_simulation_invariants(d1, [0])
