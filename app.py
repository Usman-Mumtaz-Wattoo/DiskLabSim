"""DiskLab — Interactive Disk Scheduling Algorithm Simulator.

Entry point and Flask application factory.
"""

from __future__ import annotations

from flask import Flask, jsonify, render_template, request

from config import Config
from routes import api_bp, pages_bp
from routes.pages import _common_context


def create_app() -> Flask:
    """Create and configure the DiskLab Flask application."""
    flask_app = Flask(__name__)
    flask_app.config.from_object(Config)
    flask_app.json.sort_keys = False

    flask_app.register_blueprint(pages_bp)
    flask_app.register_blueprint(api_bp)

    @flask_app.errorhandler(404)
    def handle_not_found(_error):
        if request.path.startswith("/api/"):
            return jsonify({"status": "error", "error": "API endpoint not found."}), 404
        ctx = _common_context("")
        ctx["error_code"] = 404
        ctx["error_title"] = "Page not found"
        ctx["error_message"] = "The requested DiskLab route does not exist."
        return render_template("index.html", **ctx), 404

    @flask_app.errorhandler(405)
    def handle_method_not_allowed(_error):
        if request.path.startswith("/api/"):
            return (
                jsonify(
                    {
                        "status": "error",
                        "error": f"HTTP method {request.method} is not allowed for this endpoint.",
                    }
                ),
                405,
            )
        return "Method Not Allowed", 405

    @flask_app.errorhandler(500)
    def handle_internal_error(_error):
        if request.path.startswith("/api/"):
            return (
                jsonify(
                    {
                        "status": "error",
                        "error": "An internal server error occurred.",
                    }
                ),
                500,
            )
        return "Internal Server Error", 500

    return flask_app


app = create_app()


if __name__ == "__main__":
    app.run(host="127.0.0.1", port=5000, debug=False)
