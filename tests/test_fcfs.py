"""Unit tests for FCFS (First Come, First Served) scheduling."""

import pytest

from algorithms.common import ValidationError
from algorithms.fcfs import simulate_fcfs
from tests import (
    STANDARD_DISK_SIZE,
    STANDARD_HEAD,
    STANDARD_REQUESTS,
    assert_simulation_invariants,
)


def test_fcfs_standard_benchmark():
    res = simulate_fcfs(STANDARD_DISK_SIZE, STANDARD_HEAD, STANDARD_REQUESTS, "right")
    assert res["total_head_movement"] == 640
    assert res["service_order"] == [98, 183, 37, 122, 14, 124, 65, 67]
    assert res["movement_path"] == [53, 98, 183, 37, 122, 14, 124, 65, 67]
    assert res["average_head_movement"] == pytest.approx(80.0)
    assert_simulation_invariants(res, STANDARD_REQUESTS)


def test_fcfs_direction_independent():
    right = simulate_fcfs(STANDARD_DISK_SIZE, STANDARD_HEAD, STANDARD_REQUESTS, "right")
    left = simulate_fcfs(STANDARD_DISK_SIZE, STANDARD_HEAD, STANDARD_REQUESTS, "left")
    assert right["total_head_movement"] == left["total_head_movement"] == 640
    assert right["service_order"] == left["service_order"]


def test_fcfs_preserves_arrival_order_and_duplicates():
    reqs = [53, 98, 98, 10, 53]
    res = simulate_fcfs(200, 53, reqs, "right")
    assert res["service_order"] == reqs
    assert res["individual_distances"] == [0, 45, 0, 88, 43]
    assert res["total_head_movement"] == 176
    assert_simulation_invariants(res, reqs)


def test_fcfs_all_left_and_all_right():
    left_reqs = [40, 20, 10]
    res_left = simulate_fcfs(200, 50, left_reqs)
    assert res_left["total_head_movement"] == 40
    assert_simulation_invariants(res_left, left_reqs)

    right_reqs = [70, 120, 150]
    res_right = simulate_fcfs(200, 50, right_reqs)
    assert res_right["total_head_movement"] == 100
    assert_simulation_invariants(res_right, right_reqs)


def test_fcfs_empty_single_and_disk_size_one():
    empty = simulate_fcfs(200, 53, [])
    assert empty["total_head_movement"] == 0
    assert empty["average_head_movement"] == 0.0
    assert empty["movement_path"] == [53]
    assert_simulation_invariants(empty, [])

    single = simulate_fcfs(200, 53, [100])
    assert single["total_head_movement"] == 47
    assert_simulation_invariants(single, [100])

    disk_one = simulate_fcfs(1, 0, [0, 0])
    assert disk_one["total_head_movement"] == 0
    assert disk_one["service_order"] == [0, 0]
    assert_simulation_invariants(disk_one, [0, 0])


def test_fcfs_validation_errors():
    with pytest.raises(ValidationError):
        simulate_fcfs(0, 0, [0])
    with pytest.raises(ValidationError):
        simulate_fcfs(200, 200, [10])
    with pytest.raises(ValidationError):
        simulate_fcfs(200, -1, [10])
    with pytest.raises(ValidationError):
        simulate_fcfs(200, 50, [200])
    with pytest.raises(ValidationError):
        simulate_fcfs(200, 50, [-5])
