"""HTML page routes for DiskLab."""

from __future__ import annotations

from flask import Blueprint, redirect, render_template, request, url_for

from algorithms import ALGORITHM_ORDER
from config import ALGORITHM_METADATA, PREDEFINED_EXAMPLES, Config

pages_bp = Blueprint("pages", __name__)


def _common_context(active_page: str) -> dict:
    """Shared template context across all DiskLab views."""
    ordered_algorithms = [ALGORITHM_METADATA[code] for code in ALGORITHM_ORDER]
    return {
        "active_page": active_page,
        "app_name": Config.APP_NAME,
        "app_subtitle": Config.APP_SUBTITLE,
        "algorithms": ordered_algorithms,
        "algorithm_map": ALGORITHM_METADATA,
        "examples": PREDEFINED_EXAMPLES,
        "defaults": {
            "disk_size": Config.DEFAULT_DISK_SIZE,
            "head_position": Config.DEFAULT_HEAD_POSITION,
            "requests_str": ", ".join(map(str, Config.DEFAULT_REQUESTS)),
            "direction": Config.DEFAULT_DIRECTION,
            "algorithm": Config.DEFAULT_ALGORITHM,
        },
    }


@pages_bp.route("/")
def index():
    """Render Home / Dashboard landing view."""
    return render_template("index.html", **_common_context("dashboard"))


@pages_bp.route("/simulator")
def simulator():
    """Render Interactive Disk Scheduling Simulator view."""
    ctx = _common_context("simulator")
    requested_algo = request.args.get("algorithm", "").strip().upper()
    if requested_algo == "CSCAN":
        requested_algo = "C-SCAN"
    if requested_algo in ALGORITHM_METADATA:
        ctx["defaults"] = {**ctx["defaults"], "algorithm": requested_algo}

    example_id = request.args.get("example", "").strip()
    if example_id:
        for ex in PREDEFINED_EXAMPLES:
            if ex["id"] == example_id:
                ctx["defaults"] = {
                    **ctx["defaults"],
                    "disk_size": ex["disk_size"],
                    "head_position": ex["head_position"],
                    "requests_str": ", ".join(map(str, ex["requests"])),
                    "direction": ex["direction"],
                }
                break
    return render_template("simulator.html", **ctx)


@pages_bp.route("/comparison")
def comparison():
    """Render Algorithm Comparison Dashboard view."""
    return render_template("comparison.html", **_common_context("comparison"))


@pages_bp.route("/compare")
def compare_redirect():
    """Convenience redirect to canonical comparison page."""
    return redirect(url_for("pages.comparison"))


@pages_bp.route("/learn")
def learn():
    """Render Learning Center educational view."""
    return render_template("learn.html", **_common_context("learn"))


@pages_bp.route("/about")
def about():
    """Render About Project view."""
    return render_template("about.html", **_common_context("about"))
