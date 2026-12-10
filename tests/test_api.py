"""Integration tests for DiskLab Flask routes and JSON REST APIs."""

import pytest

from app import create_app
from tests import STANDARD_DISK_SIZE, STANDARD_HEAD, STANDARD_REQUESTS


@pytest.fixture()
def client():
    app = create_app()
    app.config["TESTING"] = True
    with app.test_client() as test_client:
        yield test_client


def test_health_and_examples_endpoints(client):
    health_res = client.get("/api/health")
    assert health_res.status_code == 200
    health_data = health_res.get_json()
    assert health_data["status"] == "ok"
    assert health_data["healthy"] is True
    assert health_data["supported_algorithms"] == ["FCFS", "SSTF", "SCAN", "C-SCAN"]

    ex_res = client.get("/api/examples")
    assert ex_res.status_code == 200
    ex_data = ex_res.get_json()
    assert ex_data["count"] >= 4
    assert ex_data["examples"][0]["head_position"] == 53


@pytest.mark.parametrize(
    ("algo", "expected_movement"),
    [
        ("FCFS", 640),
        ("SSTF", 236),
        ("SCAN", 331),
        ("C-SCAN", 382),
    ],
)
def test_api_simulate_all_four_standard_results(client, algo, expected_movement):
    res = client.post(
        "/api/simulate",
        json={
            "disk_size": STANDARD_DISK_SIZE,
            "head_position": STANDARD_HEAD,
            "requests": STANDARD_REQUESTS,
            "direction": "right",
            "algorithm": algo,
        },
    )
    assert res.status_code == 200
    body = res.get_json()
    assert body["status"] == "ok"
    assert body["algorithm"] == algo
    assert body["total_head_movement"] == expected_movement
    assert body["requests_serviced"] == len(STANDARD_REQUESTS)


@pytest.mark.parametrize("removed_algo", ["LOOK", "look", "C-LOOK", "CLOOK", "c-look"])
def test_removed_algorithms_rejected_gracefully(client, removed_algo):
    sim_res = client.post(
        "/api/simulate",
        json={
            "disk_size": STANDARD_DISK_SIZE,
            "head_position": STANDARD_HEAD,
            "requests": STANDARD_REQUESTS,
            "direction": "right",
            "algorithm": removed_algo,
        },
    )
    assert sim_res.status_code == 400
    sim_body = sim_res.get_json()
    assert sim_body["status"] == "error"
    assert "Unsupported algorithm" in sim_body["error"]

    csv_res = client.post(
        "/api/report/csv",
        json={
            "disk_size": STANDARD_DISK_SIZE,
            "head_position": STANDARD_HEAD,
            "requests": STANDARD_REQUESTS,
            "direction": "right",
            "algorithm": removed_algo,
        },
    )
    assert csv_res.status_code == 400
    assert csv_res.get_json()["status"] == "error"


def test_api_simulate_accepts_comma_separated_string_and_empty_queue(client):
    res = client.post(
        "/api/simulate",
        json={
            "disk_size": 200,
            "head_position": 53,
            "requests": "98, 183, 37, 122, 14, 124, 65, 67",
            "direction": "right",
            "algorithm": "SSTF",
        },
    )
    assert res.status_code == 200
    assert res.get_json()["total_head_movement"] == 236

    empty_res = client.post(
        "/api/simulate",
        json={
            "disk_size": 200,
            "head_position": 53,
            "requests": "",
            "direction": "right",
            "algorithm": "SCAN",
        },
    )
    assert empty_res.status_code == 200
    assert empty_res.get_json()["total_head_movement"] == 0


def test_api_compare_returns_exactly_four_algorithms_and_matches_individual(client):
    cmp_res = client.post(
        "/api/compare",
        json={
            "disk_size": STANDARD_DISK_SIZE,
            "head_position": STANDARD_HEAD,
            "requests": STANDARD_REQUESTS,
            "direction": "right",
        },
    )
    assert cmp_res.status_code == 200
    cmp_data = cmp_res.get_json()
    assert len(cmp_data["results"]) == 4
    assert len(cmp_data["ranking"]) == 4
    assert set(cmp_data["results_by_algorithm"].keys()) == {"FCFS", "SSTF", "SCAN", "C-SCAN"}

    assert cmp_data["lowest_movement"]["algorithm"] == "SSTF"
    assert cmp_data["lowest_movement"]["total_head_movement"] == 236
    assert cmp_data["highest_movement"]["algorithm"] == "FCFS"
    assert cmp_data["highest_movement"]["total_head_movement"] == 640
    assert cmp_data["movement_difference"] == 640 - 236

    for algo_code, sim_from_cmp in cmp_data["results_by_algorithm"].items():
        single_res = client.post(
            "/api/simulate",
            json={
                "disk_size": STANDARD_DISK_SIZE,
                "head_position": STANDARD_HEAD,
                "requests": STANDARD_REQUESTS,
                "direction": "right",
                "algorithm": algo_code,
            },
        ).get_json()
        assert sim_from_cmp["total_head_movement"] == single_res["total_head_movement"]
        assert sim_from_cmp["service_order"] == single_res["service_order"]
        assert sim_from_cmp["movement_path"] == single_res["movement_path"]


def test_api_validation_and_malformed_json_errors(client):
    bad_json = client.post(
        "/api/simulate",
        data="{invalid-json",
        content_type="application/json",
    )
    assert bad_json.status_code == 400
    assert bad_json.get_json()["status"] == "error"
    assert "Traceback" not in bad_json.get_data(as_text=True)

    bad_head = client.post(
        "/api/simulate",
        json={"disk_size": 200, "head_position": 250, "requests": [10], "algorithm": "FCFS"},
    )
    assert bad_head.status_code == 400

    bad_req = client.post(
        "/api/simulate",
        json={"disk_size": 200, "head_position": 50, "requests": [10, 200], "algorithm": "FCFS"},
    )
    assert bad_req.status_code == 400

    bad_token = client.post(
        "/api/simulate",
        json={"disk_size": 200, "head_position": 50, "requests": "10, abc, 20", "algorithm": "FCFS"},
    )
    assert bad_token.status_code == 400

    bad_bool = client.post(
        "/api/simulate",
        json={"disk_size": True, "head_position": 0, "requests": [0], "algorithm": "FCFS"},
    )
    assert bad_bool.status_code == 400

    bad_dir = client.post(
        "/api/simulate",
        json={"disk_size": 200, "head_position": 50, "requests": [10], "direction": "up", "algorithm": "SCAN"},
    )
    assert bad_dir.status_code == 400


def test_api_random_and_csv_report(client):
    rand_res = client.post("/api/random", json={"disk_size": 100, "count": 12})
    assert rand_res.status_code == 200
    rand_data = rand_res.get_json()
    assert len(rand_data["requests"]) == 12
    assert all(0 <= c < 100 for c in rand_data["requests"])

    csv_res = client.post(
        "/api/report/csv",
        json={
            "disk_size": 200,
            "head_position": 53,
            "requests": [98, 183, 37],
            "direction": "right",
            "algorithm": "SCAN",
        },
    )
    assert csv_res.status_code == 200
    assert "text/csv" in csv_res.content_type
    csv_text = csv_res.get_data(as_text=True)
    assert "DiskLab Simulation Report" in csv_text
    assert "Boundary Travel" in csv_text


def test_html_pages_render_cleanly(client):
    for route in ("/", "/simulator", "/simulator?algorithm=C-SCAN", "/comparison", "/learn"):
        response = client.get(route)
        assert response.status_code == 200
        html = response.get_data(as_text=True)
        assert "DiskLab" in html
    about_res = client.get("/about")
    assert about_res.status_code == 404
