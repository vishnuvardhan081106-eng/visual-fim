# Visual FIM

Visual FIM is a full-stack, hash-based File Integrity Monitoring (FIM) application for the ethical-hacking capstone. It creates a trusted baseline for a directory, watches the directory for changes, analyses suspicious additions, records alerts, supports analyst response, and generates PDF evidence reports.

The repository contains:

- `backend/`: FastAPI, async SQLAlchemy, PostgreSQL, Neon Managed Auth JWT verification, watchdog, SHA-256 analysis, WebSocket events, response actions, and PDF reporting.
- `frontend/`: React + TypeScript + TanStack Router/Query interface with Neon Managed Auth sign-up/sign-in/session handling connected to the backend API.
- `fim_store/`: runtime clean copies, baseline artifacts, and generated reports. These folders are intentionally ignored by Git.
- `docs/`: project manual and API/architecture notes.

Start with [docs/PROJECT_MANUAL.md](docs/PROJECT_MANUAL.md). It documents prerequisites, environment variables, setup, API behavior, demo workflow, security boundaries, troubleshooting, and development conventions.
