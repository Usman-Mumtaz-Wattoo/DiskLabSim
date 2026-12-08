"""Unit tests for SCAN (Elevator) disk scheduling."""

from algorithms.scan import simulate_scan
from tests import (
    STANDARD_DISK_SIZE,
    STANDARD_HEAD,
    STANDARD_REQUESTS,
    assert_simulation_invariants,
)


def test_scan_standard_benchmark_right():
    res = simulate_scan(STANDARD_DISK_SIZE, STANDARD_HEAD, STANDARD_REQUESTS, "right")
    assert res["total_head_movement"] == 331
    assert res["service_order"] == [65, 67, 98, 122, 124, 183, 37, 14]
    assert res["movement_path"] == [53, 65, 67, 98, 122, 124, 183, 199, 37, 14]
    # Verify boundary step is NOT marked as servicing a request
    boundary_steps = [s for s in res["steps"] if s["step_type"] == "boundary"]
    assert len(boundary_steps) == 1
    assert boundary_steps[0]["to_cylinder"] == 199
    assert boundary_steps[0]["services_request"] is False
    assert_simulation_invariants(res, STANDARD_REQUESTS)


def test_scan_standard_benchmark_left():
    res = simulate_scan(STANDARD_DISK_SIZE, STANDARD_HEAD, STANDARD_REQUESTS, "left")
    # 53 -> 37 -> 14 -> 0 (boundary) -> 65 -> 67 -> 98 -> 122 -> 124 -> 183 = 53 + 183 = 236
    assert res["total_head_movement"] == 236
    assert res["service_order"] == [37, 14, 65, 67, 98, 122, 124, 183]
    assert res["movement_path"] == [53, 37, 14, 0, 65, 67, 98, 122, 124, 183]
    assert_simulation_invariants(res, STANDARD_REQUESTS)


def test_scan_all_requests_on_one_side():
    # All requests on right, moving right -> completes without reversing
    res_same = simulate_scan(200, 50, [70, 90, 120], "right")
    assert res_same["total_head_movement"] == 70
    assert res_same["movement_path"] == [50, 70, 90, 120]
    assert_simulation_invariants(res_same, [70, 90, 120])

    # All requests on right, moving left -> goes to boundary 0 first, then reverses right
    res_opp = simulate_scan(200, 50, [70, 90, 120], "left")
    assert res_opp["total_head_movement"] == 50 + 120
    assert res_opp["movement_path"] == [50, 0, 70, 90, 120]
    assert_simulation_invariants(res_opp, [70, 90, 120])

    # All requests on left, moving right -> goes to boundary 199 first, then reverses left
    res_left_opp = simulate_scan(200, 50, [10, 30], "right")
    assert res_left_opp["total_head_movement"] == (199 - 50) + (199 - 10)
    assert res_left_opp["movement_path"] == [50, 199, 30, 10]
    assert_simulation_invariants(res_left_opp, [10, 30])


def test_scan_requests_at_boundaries_and_head():
    # Request already at 199 and 0 -> no extra duplicate boundary step
    reqs = [53, 199, 0]
    res = simulate_scan(200, 53, reqs, "right")
    assert res["service_order"] == [53, 199, 0]
    assert res["movement_path"] == [53, 53, 199, 0]
    assert res["total_head_movement"] == (199 - 53) + 199
    assert all(s["services_request"] for s in res["steps"])
    assert_simulation_invariants(res, reqs)


def test_scan_duplicates_empty_and_disk_size_one():
    dups = [70, 20, 70, 20]
    res = simulate_scan(200, 50, dups, "right")
    assert res["service_order"] == [70, 70, 20, 20]
    assert_simulation_invariants(res, dups)

    empty = simulate_scan(200, 50, [], "right")
    assert empty["total_head_movement"] == 0
    assert_simulation_invariants(empty, [])

    d1 = simulate_scan(1, 0, [0, 0], "left")
    assert d1["total_head_movement"] == 0
    assert_simulation_invariants(d1, [0, 0])
