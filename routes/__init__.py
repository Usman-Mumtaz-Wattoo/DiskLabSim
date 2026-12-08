"""Blueprint registration for DiskLab web pages and JSON APIs."""

from routes.api import api_bp
from routes.pages import pages_bp

__all__ = ["api_bp", "pages_bp"]
