"""Unit tests for SSTF (Shortest Seek Time First) scheduling."""

import pytest

from algorithms.sstf import simulate_sstf
from tests import (
    STANDARD_DISK_SIZE,
    STANDARD_HEAD,
    STANDARD_REQUESTS,
    assert_simulation_invariants,
)


def test_sstf_standard_benchmark():
    res = simulate_sstf(STANDARD_DISK_SIZE, STANDARD_HEAD, STANDARD_REQUESTS, "right")
    assert res["total_head_movement"] == 236
    assert res["service_order"] == [65, 67, 37, 14, 98, 122, 124, 183]
    assert res["movement_path"] == [53, 65, 67, 37, 14, 98, 122, 124, 183]
    assert res["average_head_movement"] == pytest.approx(29.5)
    assert_simulation_invariants(res, STANDARD_REQUESTS)


def test_sstf_deterministic_tie_breaking_lower_cylinder_then_arrival():
    # Equidistant from 50: 60 (dist 10) vs 40 (dist 10) -> must pick lower cylinder 40 first
    reqs = [60, 40]
    res = simulate_sstf(200, 50, reqs)
    assert res["service_order"] == [40, 60]
    assert res["total_head_movement"] == 10 + 20
    assert_simulation_invariants(res, reqs)

    # Duplicate cylinders at 40: arrival index 1 before arrival index 2
    dup_reqs = [60, 40, 40]
    res_dup = simulate_sstf(200, 50, dup_reqs)
    assert res_dup["service_order"] == [40, 40, 60]
    assert res_dup["serviced_request_indices"] == [1, 2, 0]
    assert_simulation_invariants(res_dup, dup_reqs)


def test_sstf_alternating_locality_example():
    # Example 4: head 50, requests [49, 51, 48, 52, 47, 53]
    # From 50: 49 & 51 tie (dist 1) -> 49
    # From 49: 48 (dist 1) vs 51 (dist 2) -> 48
    # From 48: 47 (dist 1) -> 47
    # From 47: 51 (dist 4) -> 51 -> 52 -> 53
    reqs = [49, 51, 48, 52, 47, 53]
    res = simulate_sstf(200, 50, reqs)
    assert res["service_order"] == [49, 48, 47, 51, 52, 53]
    assert res["total_head_movement"] == (50 - 47) + (53 - 47)
    assert_simulation_invariants(res, reqs)


def test_sstf_request_at_head_and_boundaries():
    reqs = [199, 53, 0, 53]
    res = simulate_sstf(200, 53, reqs)
    # 53 (0), 53 (0), 0 (53), 199 (199)
    assert res["service_order"] == [53, 53, 0, 199]
    assert res["total_head_movement"] == 252
    assert_simulation_invariants(res, reqs)


def test_sstf_empty_and_disk_size_one():
    empty = simulate_sstf(200, 50, [])
    assert empty["total_head_movement"] == 0
    assert_simulation_invariants(empty, [])

    d1 = simulate_sstf(1, 0, [0])
    assert d1["total_head_movement"] == 0
    assert_simulation_invariants(d1, [0])
