# Visual FIM — Backend

The authoritative full-stack setup, environment, API, security, and troubleshooting guide is in [`../docs/PROJECT_MANUAL.md`](../docs/PROJECT_MANUAL.md).

FastAPI + PostgreSQL + watchdog backend for the Visual FIM ethical hacking capstone project.

---

## Prerequisites

- Python 3.11+
- PostgreSQL running locally (or Docker)
- (Optional) WeasyPrint system dependencies for PDF generation

---

## Quick Start

```bash
# 1. Clone / navigate to the backend folder
cd "Ethical Hacking Project/backend"

# 2. Create and activate a virtual environment
python -m venv venv
venv\Scripts\activate        # Windows
# source venv/bin/activate   # macOS / Linux

# 3. Install dependencies
pip install -r requirements.txt

# 4. Set up PostgreSQL
# Create a database and user (example using psql):
#   CREATE USER fim_user WITH PASSWORD 'fim_pass';
#   CREATE DATABASE visual_fim OWNER fim_user;

# 5. Copy and edit environment variables
copy .env.example .env       # Windows
# cp .env.example .env       # macOS / Linux
# Edit .env and set your DATABASE_URL if different

# 6. Run the development server
python main.py
```

Server starts at **http://localhost:8001**.  
API docs at **http://localhost:8001/docs**.

---

## Project Structure

```
backend/
├── main.py                  # FastAPI app entry point + lifecycle hooks
├── config.py                # All configuration (env vars)
├── database.py              # Async SQLAlchemy engine + session factory
├── models.py                # ORM models (6 tables)
├── schemas.py               # Pydantic v2 request/response schemas
├── requirements.txt
├── .env.example             # Template for environment variables
├── attack_simulator.py      # Demo attack tool (run on mock folder only)
│
├── modules/
│   ├── baseline.py          # Module 1: Baseline Generation
│   ├── watcher.py           # Module 2: Real-Time File Monitoring
│   ├── detector.py          # Module 3: Change Detection & Analysis
│   └── responder.py         # Module 4: Incident Response & Reporting
│
└── routers/
    ├── baseline.py          # GET/POST /baseline, /baseline/{id}/tree
    ├── alerts.py            # GET/POST /alerts, approve, restore, dismiss
    ├── reports.py           # POST/GET /reports, PDF download
    ├── monitor.py           # POST /monitor/start, /monitor/stop, GET /monitor/status
    └── ws.py                # WebSocket /ws/events
```

---

## API Overview

| Method | Path | Description |
|---|---|---|
| `POST` | `/baseline` | Create a new baseline for a directory |
| `GET` | `/baseline` | List all baselines |
| `GET` | `/baseline/{id}/integrity` | Check baseline tamper status |
| `POST` | `/baseline/{id}/scan` | Hash current files and create alerts |
| `GET` | `/baseline/{id}/tree` | File tree with per-node status |
| `GET` | `/alerts` | List alerts (paginated, filterable) |
| `GET` | `/alerts/{id}/diff` | Get diff for an alert's file |
| `POST` | `/alerts/{id}/approve` | Approve a legitimate change |
| `POST` | `/alerts/{id}/restore` | Restore file from clean backup |
| `POST` | `/monitor/start` | Start the file watcher |
| `POST` | `/monitor/stop` | Stop the file watcher |
| `POST` | `/reports` | Generate a PDF incident report |
| `GET` | `/reports/{id}/pdf` | Download a generated PDF |
| `WS` | `/ws/events` | Real-time event stream |
| `GET` | `/health` | Health check |

---

## Attack Simulator (Demo Only)

```bash
# Inject a trojan into login.html
python attack_simulator.py --target ./mock_site --action trojan

# Delete a configuration file
python attack_simulator.py --target ./mock_site --action delete

# Drop an unknown script
python attack_simulator.py --target ./mock_site --action drop

# Mass-modify files (ransomware simulation)
python attack_simulator.py --target ./mock_site --action mass
```

**Only run against a mock folder you own and control.**

---

## Typical Demo Flow

1. Create a `mock_site/` folder with some HTML, JS, and JSON files.
2. `POST /baseline` → point it at `mock_site/`
3. `POST /monitor/start` → pass the new baseline ID
4. Open the React frontend dashboard — tree is all green
5. Run `attack_simulator.py --action trojan`
6. Within ~1 second the WS pushes an alert; the tree turns orange
7. Click the alert → view the diff → see the injected line
8. Click Restore → tree returns to green. Deletions appear as critical/red alerts, new files appear as **New file**, and renames/moves appear as one move alert with both paths.
9. `POST /reports` → download the PDF evidence
