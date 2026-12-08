"""JSON REST API endpoints for DiskLab simulations and comparisons."""

from __future__ import annotations

import csv
import io
import random
from typing import Any

from flask import Blueprint, Response, jsonify, request
from werkzeug.exceptions import BadRequest

from algorithms import (
    ALGORITHM_ORDER,
    ValidationError,
    compare_all_algorithms,
    run_simulation,
)
from algorithms.common import parse_strict_int, validate_disk_size
from config import PREDEFINED_EXAMPLES, Config

api_bp = Blueprint("api", __name__, url_prefix="/api")


def _extract_json_payload() -> dict[str, Any]:
    """Safely parse JSON object body without leaking Werkzeug/Python internals."""
    if not request.data or not request.data.strip():
        raise ValidationError("Request body cannot be empty; expected a JSON object.")
    try:
        payload = request.get_json(force=True, silent=False)
    except BadRequest as exc:
        raise ValidationError("Malformed JSON payload. Please submit valid JSON.") from exc
    if not isinstance(payload, dict):
        raise ValidationError("JSON payload must be an object (key-value mapping).")
    return payload


def _require_fields(payload: dict[str, Any], fields: list[str]) -> None:
    """Verify required keys exist in payload."""
    missing = [field for field in fields if field not in payload]
    if missing:
        joined = ", ".join(missing)
        raise ValidationError(f"Missing required field(s): {joined}.")


@api_bp.route("/health", methods=["GET"])
def health() -> tuple[Response, int]:
    """Return service health and supported algorithm inventory."""
    return (
        jsonify(
            {
                "status": "ok",
                "healthy": True,
                "service": Config.APP_NAME,
                "version": Config.VERSION,
                "supported_algorithms": ALGORITHM_ORDER,
            }
        ),
        200,
    )


@api_bp.route("/examples", methods=["GET"])
def examples() -> tuple[Response, int]:
    """Return predefined valid simulation presets."""
    return (
        jsonify(
            {
                "status": "ok",
                "count": len(PREDEFINED_EXAMPLES),
                "examples": PREDEFINED_EXAMPLES,
            }
        ),
        200,
    )


@api_bp.route("/simulate", methods=["POST"])
def simulate() -> tuple[Response, int]:
    """Run a single disk scheduling simulation and return detailed step metrics."""
    try:
        payload = _extract_json_payload()
        _require_fields(payload, ["disk_size", "head_position", "requests", "algorithm"])

        result = run_simulation(
            disk_size=payload.get("disk_size"),
            head_position=payload.get("head_position"),
            requests=payload.get("requests"),
            direction=payload.get("direction", Config.DEFAULT_DIRECTION),
            algorithm=payload.get("algorithm"),
        )
        return jsonify({"status": "ok", **result}), 200
    except ValidationError as exc:
        return jsonify({"status": "error", "error": str(exc)}), 400
    except Exception:
        return (
            jsonify(
                {
                    "status": "error",
                    "error": "An unexpected internal error occurred while running the simulation.",
                }
            ),
            500,
        )


@api_bp.route("/compare", methods=["POST"])
def compare() -> tuple[Response, int]:
    """Execute all four scheduling algorithms on identical input parameters."""
    try:
        payload = _extract_json_payload()
        _require_fields(payload, ["disk_size", "head_position", "requests"])

        comparison = compare_all_algorithms(
            disk_size=payload.get("disk_size"),
            head_position=payload.get("head_position"),
            requests=payload.get("requests"),
            direction=payload.get("direction", Config.DEFAULT_DIRECTION),
        )
        return jsonify({"status": "ok", **comparison}), 200
    except ValidationError as exc:
        return jsonify({"status": "error", "error": str(exc)}), 400
    except Exception:
        return (
            jsonify(
                {
                    "status": "error",
                    "error": "An unexpected internal error occurred while comparing algorithms.",
                }
            ),
            500,
        )


@api_bp.route("/random", methods=["POST"])
def generate_random_requests() -> tuple[Response, int]:
    """Generate valid random cylinder requests within [0, disk_size - 1]."""
    try:
        payload = _extract_json_payload()
        _require_fields(payload, ["disk_size", "count"])

        disk_size = validate_disk_size(payload.get("disk_size"))
        count = parse_strict_int(payload.get("count"), "Number of requests")
        if count < 1 or count > 200:
            raise ValidationError("Number of random requests must be between 1 and 200.")

        generated = [random.randint(0, disk_size - 1) for _ in range(count)]
        return (
            jsonify(
                {
                    "status": "ok",
                    "disk_size": disk_size,
                    "count": count,
                    "requests": generated,
                    "requests_str": ", ".join(map(str, generated)),
                }
            ),
            200,
        )
    except ValidationError as exc:
        return jsonify({"status": "error", "error": str(exc)}), 400
    except Exception:
        return (
            jsonify(
                {
                    "status": "error",
                    "error": "Unable to generate random requests.",
                }
            ),
            500,
        )


@api_bp.route("/report/csv", methods=["POST"])
def download_csv_report() -> Response | tuple[Response, int]:
    """Generate a downloadable CSV simulation report directly from Python engine output."""
    try:
        payload = _extract_json_payload()
        _require_fields(payload, ["disk_size", "head_position", "requests", "algorithm"])

        result = run_simulation(
            disk_size=payload.get("disk_size"),
            head_position=payload.get("head_position"),
            requests=payload.get("requests"),
            direction=payload.get("direction", Config.DEFAULT_DIRECTION),
            algorithm=payload.get("algorithm"),
        )

        buffer = io.StringIO()
        writer = csv.writer(buffer)

        writer.writerow(["DiskLab Simulation Report"])
        writer.writerow(["Algorithm", f"{result['algorithm']} ({result['algorithm_full_name']})"])
        writer.writerow(["Disk Size (Cylinders)", f"{result['disk_size']} (0 to {result['max_cylinder']})"])
        writer.writerow(["Initial Head Position", result["initial_head"]])
        writer.writerow(["Final Head Position", result["final_head"]])
        writer.writerow(["Initial Direction", result["direction"].upper()])
        writer.writerow(["Request Queue", ", ".join(map(str, result["request_queue"])) or "Empty"])
        writer.writerow(["Service Sequence", " -> ".join(map(str, result["service_order"])) or "None"])
        writer.writerow(["Physical Movement Path", " -> ".join(map(str, result["movement_path"]))])
        writer.writerow(["Total Requests", result["number_of_requests"]])
        writer.writerow(["Requests Serviced", result["requests_serviced"]])
        writer.writerow(["Total Head Movement (Cylinders)", result["total_head_movement"]])
        writer.writerow(["Average Movement per Request (Cylinders)", f"{result['average_head_movement']:.2f}"])
        writer.writerow([])

        writer.writerow(
            [
                "Step",
                "Current Position",
                "Next Position",
                "Movement (Cylinders)",
                "Cumulative Movement (Cylinders)",
                "Action Type",
                "Services Request",
                "Explanation",
            ]
        )
        for step in result["steps"]:
            writer.writerow(
                [
                    step["step"],
                    step["from_cylinder"],
                    step["to_cylinder"],
                    step["distance"],
                    step["cumulative_distance"],
                    step["action_label"],
                    "Yes" if step["services_request"] else "No",
                    step["reason"],
                ]
            )

        filename = f"disklab_{result['algorithm'].lower().replace('-', '')}_report.csv"
        return Response(
            buffer.getvalue(),
            mimetype="text/csv; charset=utf-8",
            headers={"Content-Disposition": f'attachment; filename="{filename}"'},
        )
    except ValidationError as exc:
        return jsonify({"status": "error", "error": str(exc)}), 400
    except Exception:
        return (
            jsonify(
                {
                    "status": "error",
                    "error": "Unable to generate simulation CSV report.",
                }
            ),
            500,
        )
