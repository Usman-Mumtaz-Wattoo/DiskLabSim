"""Frontend-to-backend DOM, asset, link, icon, and four-algorithm integrity tests."""

from __future__ import annotations

import re
from pathlib import Path

import pytest

from app import create_app


PROJECT_ROOT = Path(__file__).resolve().parent.parent


@pytest.fixture()
def client():
    app = create_app()
    app.config["TESTING"] = True
    with app.test_client() as test_client:
        yield test_client


def test_all_svg_icon_references_have_matching_symbols(client):
    """Ensure every <use href='#icon-...'> matches a defined <symbol id='icon-...'>."""
    defined_symbols: set[str] = set()
    used_icons: set[str] = set()

    for route in ("/", "/simulator", "/comparison", "/learn", "/about"):
        html = client.get(route).get_data(as_text=True)
        defined_symbols.update(re.findall(r'<symbol\s+id="([^"]+)"', html))
        used_icons.update(re.findall(r'<use\s+href="#([^"]+)"', html))

    missing = used_icons - defined_symbols
    assert not missing, f"Missing SVG icon symbols: {missing}"


def test_all_internal_links_and_static_assets_resolve(client):
    """Ensure every internal href and static asset src returns 200 (or valid redirect)."""
    internal_urls: set[str] = set()

    for route in ("/", "/simulator", "/comparison", "/learn", "/about"):
        html = client.get(route).get_data(as_text=True)
        for attr_val in re.findall(r'(?:href|src)="([^"]+)"', html):
            if attr_val.startswith("/") and not attr_val.startswith("//"):
                clean_url = attr_val.split("#", 1)[0]
                if clean_url:
                    internal_urls.add(clean_url)

    assert len(internal_urls) >= 8
    for url in sorted(internal_urls):
        res = client.get(url, follow_redirects=True)
        assert res.status_code == 200, f"Broken URL {url}: got {res.status_code}"


def test_simulator_js_dom_ids_exist_in_simulator_template(client):
    """Ensure every getElementById(...) in simulator.js exists in rendered /simulator HTML."""
    sim_js = (PROJECT_ROOT / "static" / "js" / "simulator.js").read_text(encoding="utf-8")
    referenced_ids = set(re.findall(r"getElementById\('([^']+)'\)", sim_js))

    html = client.get("/simulator").get_data(as_text=True)
    present_ids = set(re.findall(r'\bid="([^"]+)"', html))

    missing = referenced_ids - present_ids
    assert not missing, f"Missing DOM IDs in simulator.html: {missing}"


def test_comparison_js_dom_ids_exist_in_comparison_template(client):
    """Ensure every getElementById(...) in comparison.js exists in rendered /comparison HTML."""
    cmp_js = (PROJECT_ROOT / "static" / "js" / "comparison.js").read_text(encoding="utf-8")
    referenced_ids = set(re.findall(r"getElementById\('([^']+)'\)", cmp_js))

    html = client.get("/comparison").get_data(as_text=True)
    present_ids = set(re.findall(r'\bid="([^"]+)"', html))

    missing = referenced_ids - present_ids
    assert not missing, f"Missing DOM IDs in comparison.html: {missing}"


def test_learn_page_anchors_match_four_algorithm_links(client):
    """Verify all /learn#algo-... links from Dashboard resolve to actual section IDs on /learn."""
    index_html = client.get("/").get_data(as_text=True)
    learn_html = client.get("/learn").get_data(as_text=True)

    learn_ids = set(re.findall(r'\bid="([^"]+)"', learn_html))
    referenced_anchors = set(re.findall(r'/learn#([a-z0-9-]+)', index_html))

    assert referenced_anchors == {"algo-fcfs", "algo-sstf", "algo-scan", "algo-c-scan"}
    missing = referenced_anchors - learn_ids
    assert not missing, f"Missing anchor IDs in learn.html: {missing}"


def test_only_four_algorithms_appear_in_ui_and_no_removed_references(client):
    """Ensure Simulator and Comparison expose strictly 4 algorithms and zero LOOK/C-LOOK UI remnants."""
    sim_html = client.get("/simulator").get_data(as_text=True)
    sim_algos = re.findall(r'data-algorithm="([^"]+)"', sim_html)
    assert sim_algos == ["FCFS", "SSTF", "SCAN", "C-SCAN"]

    cmp_html = client.get("/comparison").get_data(as_text=True)
    cmp_tabs = re.findall(r'data-inspect-algo="([^"]+)"', cmp_html)
    assert cmp_tabs == ["FCFS", "SSTF", "SCAN", "C-SCAN"]

    forbidden = re.compile(r"\blook\b|c-look|clook", re.IGNORECASE)
    for route in ("/", "/simulator", "/comparison", "/learn", "/about"):
        page_html = client.get(route).get_data(as_text=True)
        assert not forbidden.search(page_html), f"Removed algorithm reference found on {route}"


def test_css_has_no_transition_all_and_declares_reduced_motion():
    """Verify CSS quality invariants: no 'transition: all' and reduced-motion support present."""
    css = (PROJECT_ROOT / "static" / "css" / "style.css").read_text(encoding="utf-8")
    assert "transition: all" not in css
    assert "prefers-reduced-motion: reduce" in css
    assert "overflow-x: clip" in css


def test_obsidian_violet_champagne_palette_and_no_legacy_tokens(client):
    """Verify exact Obsidian/Violet/Champagne tokens exist and zero legacy variables remain."""
    css = (PROJECT_ROOT / "static" / "css" / "style.css").read_text(encoding="utf-8")
    required_hex_tokens = [
        "#09090F",
        "#101019",
        "#151521",
        "#1B1B2A",
        "#29283A",
        "#9B7BFF",
        "#7755E8",
        "#B9A5FF",
        "#D8C49A",
        "#F4F2FA",
        "#A09CAF",
        "#716D80",
        "#42C995",
        "#E9B967",
        "#F07885",
        "#76A7FF",
    ]
    for hex_code in required_hex_tokens:
        assert hex_code.lower() in css.lower(), f"Missing palette color {hex_code} in style.css"

    legacy_tokens = [
        "--accent-blue",
        "--color-emerald",
        "--color-amber",
        "--accent-violet",
        "--color-red",
        "--viz-track-bg",
    ]
    for route in ("/", "/simulator", "/comparison", "/learn", "/about"):
        html = client.get(route).get_data(as_text=True)
        for old_tok in legacy_tokens:
            assert old_tok not in html, f"Stale token {old_tok} found on {route}"

    for js_file in (PROJECT_ROOT / "static" / "js").glob("*.js"):
        js_src = js_file.read_text(encoding="utf-8")
        for old_tok in legacy_tokens:
            assert old_tok not in js_src, f"Stale token {old_tok} found in {js_file.name}"
