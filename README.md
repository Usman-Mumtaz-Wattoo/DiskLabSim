# DiskLab — Interactive Disk Scheduling Algorithm Simulator

**DiskLab** is an Operating Systems educational web application for simulating, visualizing, animating, and comparing four standard magnetic disk head scheduling algorithms: **FCFS**, **SSTF**, **SCAN**, and **C-SCAN**.

All scheduling logic, boundary movement rules, tie-breaking rules, and comparative metrics are computed deterministically in modular Python on the backend and rendered through an interactive SVG trajectory engine on the frontend.

---

## Features

- **Four Accurate Disk Scheduling Engines:** Modular Python implementations of FCFS, SSTF, SCAN, and C-SCAN.
- **Interactive Disk-Head Trajectory Visualization:** Scaled SVG graph combining a live horizontal cylinder track carriage with a 2D step-progression seek trajectory, directional arrowheads, physical boundary markers, and hover tooltips.
- **Step-by-Step Playback & Scrubbing:** Play, Pause, Next Step, Previous Step, Restart, and variable animation speed (`0.5x`, `1x`, `2x`, `4x`) with live cylinder coordinate and cumulative movement telemetry.
- **Synchronized Execution Trace Table:** Explains which request was selected, why it was chosen, physical distance traveled, cumulative distance, and whether each segment serviced a request or performed physical boundary travel. Clicking any table row jumps the visualization directly to that step.
- **Multi-Algorithm Comparison Dashboard:** Runs all four algorithms on identical inputs, ranks total and average cylinder movement, renders an interactive bar chart (Chart.js with automatic offline SVG fallback), explains workload-specific behavior and OS fairness/starvation trade-offs, and lets users inspect each algorithm's movement path.
- **Curated Presets & Random Workload Generator:** Four built-in educational presets plus a validated random cylinder queue generator supporting duplicates and custom disk sizes.
- **Downloadable CSV Reports:** Exports full simulation metadata, service order, physical movement path, and step-by-step execution traces directly from backend results.
- **Learning Center & Obsidian Theme:** Covers disk hardware fundamentals (platters, tracks, cylinders, heads, seek time, rotational latency, transfer time) alongside worked examples for all four algorithms.

---

## Supported Algorithms & Movement Conventions

Cylinders are numbered from `0` to `disk_size - 1`. Total head movement equals the sum of absolute cylinder distances across every physical movement segment (`Σ |next_position - current_position|`).

| Algorithm | Full Name | Uses Direction | Movement & Boundary Rules |
| :--- | :--- | :---: | :--- |
| **FCFS** | First Come, First Served | No | Services requests strictly in original arrival order without reordering. |
| **SSTF** | Shortest Seek Time First | No | Greedily selects the nearest pending cylinder; ties break toward the lower cylinder number, then original arrival order. |
| **SCAN** | Elevator Algorithm | Yes | Sweeps in initial direction servicing encountered requests; travels to physical boundary (`0` or `disk_size - 1`) when reversing to service remaining requests. |
| **C-SCAN** | Circular SCAN | Yes | Sweeps in initial direction to physical boundary, wraps directly to the opposite boundary without servicing requests on the return sweep, and resumes in the original direction. |

### Standard Benchmark Verification

For `disk_size = 200`, `head_position = 53`, `requests = [98, 183, 37, 122, 14, 124, 65, 67]`, `direction = right`:

- **FCFS:** `640` cylinders
- **SSTF:** `236` cylinders
- **SCAN:** `331` cylinders
- **C-SCAN:** `382` cylinders

---

## Technology Stack

- **Backend:** Python 3, Flask, Flask Blueprints & JSON REST APIs
- **Frontend:** HTML5, Jinja2 Templates, Token-Driven CSS3 (Obsidian, Electric Violet & Champagne theme with Light Mode toggle), Vanilla JavaScript (ES6+)
- **Visualization:** Custom Browser-Native SVG Trajectory & Animation Engine, Chart.js (with built-in offline SVG bar-chart fallback)
- **Testing:** `pytest` automated unit, API, and frontend integrity suite

---

## Folder Structure

```text
DiskLab/
├── app.py                     # Flask application factory and local server entry point
├── config.py                  # Configuration defaults, algorithm metadata, and presets
├── requirements.txt           # Minimal Python dependencies (Flask, pytest)
├── README.md                  # Project documentation and setup guide
├── .gitignore                 # Python, venv, cache, and IDE exclusions
│
├── algorithms/                # Pure Python scheduling source-of-truth modules
│   ├── __init__.py            # Unified runner and 4-algorithm comparison engine
│   ├── common.py              # Validation, RequestItem identity, StepRecorder, builders
│   ├── fcfs.py                # First Come, First Served
│   ├── sstf.py                # Shortest Seek Time First
│   ├── scan.py                # SCAN (Elevator)
│   └── cscan.py               # Circular SCAN
│
├── routes/                    # Flask Blueprints
│   ├── __init__.py
│   ├── pages.py               # HTML template routes (/, /simulator, /comparison, /learn, /about)
│   └── api.py                 # JSON REST APIs (/api/simulate, /api/compare, /api/examples, etc.)
│
├── templates/                 # Reusable Jinja2 views
│   ├── base.html              # Shared navigation, offline SVG icon sprite, theme toggle, footer
│   ├── index.html             # Home / Dashboard
│   ├── simulator.html         # Interactive Simulator
│   ├── comparison.html        # Multi-Algorithm Comparison Dashboard
│   ├── learn.html             # Educational Learning Center
│   └── about.html             # Project architecture & editable coursework placeholders
│
├── static/
│   ├── css/
│   │   └── style.css          # Token-driven responsive stylesheet
│   ├── js/
│   │   ├── main.js            # Theme toggle, mobile navigation, hero preview
│   │   ├── visualization.js   # Interactive SVG trajectory renderer & rAF animation engine
│   │   ├── simulator.js       # Simulator form validation, metrics, table sync, CSV export
│   │   └── comparison.js      # Comparison controller, Chart.js + SVG chart fallback
│   └── images/
│       └── disklab-icon.svg   # Vector emblem
│
└── tests/                     # Automated pytest suite
    ├── __init__.py            # Shared mathematical invariant assertions
    ├── test_fcfs.py
    ├── test_sstf.py
    ├── test_scan.py
    ├── test_cscan.py
    ├── test_api.py
    └── test_frontend_integrity.py
```

---

## Local Setup & Execution

### Windows Instructions

1. Open the project folder in PowerShell or Command Prompt.
2. Create a virtual environment:
   ```powershell
   python -m venv venv
   ```
3. Activate the virtual environment:
   ```powershell
   venv\Scripts\activate
   ```
4. Install dependencies:
   ```powershell
   pip install -r requirements.txt
   ```
5. Start the Flask application:
   ```powershell
   python app.py
   ```
6. Open your browser and visit:
   ```text
   http://127.0.0.1:5000
   ```

### Linux / macOS Instructions

1. Open a terminal in the project folder.
2. Create and activate a virtual environment:
   ```bash
   python3 -m venv venv
   source venv/bin/activate
   ```
3. Install dependencies:
   ```bash
   pip install -r requirements.txt
   ```
4. Start the application:
   ```bash
   python app.py
   ```
5. Open `http://127.0.0.1:5000` in your browser.

---

## REST API Documentation

### `POST /api/simulate`
Executes a single disk scheduling algorithm (`FCFS`, `SSTF`, `SCAN`, or `C-SCAN`).

**Request Body:**
```json
{
  "disk_size": 200,
  "head_position": 53,
  "requests": [98, 183, 37, 122, 14, 124, 65, 67],
  "direction": "right",
  "algorithm": "SCAN"
}
```
*(Note: `requests` accepts either an array of integers or a comma-separated string.)*

**Response (`200 OK`):**
Returns `algorithm`, `algorithm_full_name`, `initial_head`, `final_head`, `request_queue`, `service_order`, `movement_path`, `individual_distances`, `cumulative_distances`, `total_head_movement`, `average_head_movement`, `number_of_requests`, `requests_serviced`, `steps`, and `explanatory_messages`.

### `POST /api/compare`
Runs all four supported algorithms (`FCFS`, `SSTF`, `SCAN`, `C-SCAN`) on identical validated input and returns full individual results, performance ranking, lowest/highest movement summary, and workload behavior explanations.

### `POST /api/random`
Accepts `{"disk_size": 200, "count": 8}` and returns validated random cylinder requests within `[0, disk_size - 1]`.

### `POST /api/report/csv`
Accepts the same payload as `/api/simulate` and streams a downloadable `text/csv` report.

### `GET /api/examples`
Returns the four predefined instructional request presets.

### `GET /api/health`
Returns service health status and supported algorithm identifiers (`["FCFS", "SSTF", "SCAN", "C-SCAN"]`).

---

## Running Automated Tests

Activate your virtual environment and run `pytest`:

```bash
pytest -v
```
