"""Configuration and predefined simulation presets for DiskLab."""

from __future__ import annotations

from typing import Any


class Config:
    """Flask application configuration."""

    APP_NAME: str = "DiskLab"
    APP_SUBTITLE: str = "Interactive Disk Scheduling Algorithm Simulator"
    VERSION: str = "1.0.0"

    DEFAULT_DISK_SIZE: int = 200
    DEFAULT_HEAD_POSITION: int = 53
    DEFAULT_REQUESTS: list[int] = [98, 183, 37, 122, 14, 124, 65, 67]
    DEFAULT_DIRECTION: str = "right"
    DEFAULT_ALGORITHM: str = "FCFS"

    MAX_DISK_SIZE: int = 100_000
    MAX_REQUESTS: int = 2_000


ALGORITHM_METADATA: dict[str, dict[str, Any]] = {
    "FCFS": {
        "code": "FCFS",
        "name": "FCFS",
        "full_name": "First Come, First Served",
        "uses_direction": False,
        "short_description": (
            "Services disk I/O requests strictly in their arrival order without reordering, "
            "guaranteeing fairness and zero starvation at the cost of wide head sweeps."
        ),
        "category": "Arrival-Order",
    },
    "SSTF": {
        "code": "SSTF",
        "name": "SSTF",
        "full_name": "Shortest Seek Time First",
        "uses_direction": False,
        "short_description": (
            "Greedily selects the pending request closest to the current head cylinder, "
            "minimizing immediate seek distance while risking starvation of distant cylinders."
        ),
        "category": "Greedy Seek",
    },
    "SCAN": {
        "code": "SCAN",
        "name": "SCAN",
        "full_name": "Elevator Algorithm (SCAN)",
        "uses_direction": True,
        "short_description": (
            "Sweeps continuously in one direction servicing encountered requests until reaching "
            "the physical disk boundary, then reverses direction for remaining requests."
        ),
        "category": "Bidirectional Sweep",
    },
    "C-SCAN": {
        "code": "C-SCAN",
        "name": "C-SCAN",
        "full_name": "Circular SCAN",
        "uses_direction": True,
        "short_description": (
            "Services requests in one direction to the physical disk boundary, wraps directly "
            "to the opposite boundary without servicing, and resumes in the same direction."
        ),
        "category": "Circular Sweep",
    },
}


PREDEFINED_EXAMPLES: list[dict[str, Any]] = [
    {
        "id": "example-1",
        "title": "Example 1 — Textbook Benchmark",
        "description": (
            "Classic Silberschatz Operating Systems benchmark across cylinders 0–199 "
            "showing clear separation between FCFS, SSTF, SCAN, and C-SCAN."
        ),
        "disk_size": 200,
        "head_position": 53,
        "requests": [98, 183, 37, 122, 14, 124, 65, 67],
        "direction": "right",
    },
    {
        "id": "example-2",
        "title": "Example 2 — Balanced Split Queue",
        "description": (
            "Symmetric request clusters below and above cylinder 50, highlighting how "
            "initial head direction governs sweep order and boundary travel."
        ),
        "disk_size": 200,
        "head_position": 50,
        "requests": [10, 20, 30, 70, 80, 90],
        "direction": "right",
    },
    {
        "id": "example-3",
        "title": "Example 3 — Edge-Clustered Workload",
        "description": (
            "Requests concentrated near inner (5–15) and outer (180–190) cylinders, "
            "contrasting C-SCAN circular wrap behavior against SCAN reversal."
        ),
        "disk_size": 200,
        "head_position": 100,
        "requests": [5, 10, 15, 180, 185, 190],
        "direction": "right",
    },
    {
        "id": "example-4",
        "title": "Example 4 — Alternating Locality",
        "description": (
            "Tightly interleaved requests oscillating around cylinder 50, illustrating "
            "SSTF tie-breaking versus directional elevator sweeps."
        ),
        "disk_size": 200,
        "head_position": 50,
        "requests": [49, 51, 48, 52, 47, 53],
        "direction": "right",
    },
]
