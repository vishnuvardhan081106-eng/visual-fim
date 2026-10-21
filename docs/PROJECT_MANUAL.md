# Visual FIM Project Manual

## 1. Purpose and scope

Visual FIM detects unauthorized or unexpected filesystem changes by comparing current file SHA-256 hashes with a trusted baseline. It is designed for controlled systems that the operator owns or is authorized to monitor. The included attack simulator is for a mock directory only; it must not be pointed at a third-party or production system without explicit authorization.

The application has four operational stages:

1. Baseline generation: recursively hash files, store metadata, and create clean copies.
2. Monitoring: use watchdog to receive filesystem events, debounce editor noise, and queue events.
3. Detection: compare hashes, generate text diffs, scan added lines for suspicious patterns, assign severity, persist an event and alert, and broadcast the alert over WebSocket. Moves/renames are retained as one `moved` event with source and destination paths, new files are shown as **New file**, and every deletion is a critical/red alert for the evaluation workflow.
4. Response and evidence: approve a legitimate change, restore a clean copy, dismiss a false positive, preserve an action record, and generate a PDF report.

## 2. Requirements

- Python 3.11 or newer.
- Node.js 20 or newer and npm (or Bun if preferred for the frontend).
- PostgreSQL 14 or newer, running locally or on an authorized server. The configured Neon branch currently runs PostgreSQL 18.
- A Neon project with Managed Auth enabled for the branch, when using the supplied Neon configuration.
- WeasyPrint runtime dependencies when PDF reports are enabled. On Windows, follow the current WeasyPrint installation guidance for its native libraries.
- A directory owned by the operator for a safe FIM demonstration.

PostgreSQL setup example:

```sql
CREATE USER fim_user WITH PASSWORD 'replace-with-a-strong-password';
CREATE DATABASE visual_fim OWNER fim_user;
```

## 3. Configuration

Copy `backend/.env.example` to `backend/.env` and `frontend/.env.example` to `frontend/.env`.

Backend values:

| Variable | Required | Meaning |
|---|---:|---|
| `DATABASE_URL` | Yes | PostgreSQL URL. Local URLs may use `postgresql+asyncpg://`; Neon supplies `postgresql://`, which the backend normalizes for asyncpg and its TLS parameters. |
| `APP_HOST` / `APP_PORT` | No | Bind address and port; defaults are `127.0.0.1` and `8001`. |
| `DEBUG` | No | Enables development logging and reload when launched through `main.py`. |
| `CORS_ORIGINS` | Yes for browser use | Comma-separated frontend origins. Keep explicit in production. |
| `CLEAN_COPY_DIR` | Yes | Secure storage for baseline copies; keep it outside monitored roots. |
| `BASELINE_STORE_DIR` | No | Reserved baseline artifact location. |
| `REPORTS_DIR` | Yes for PDF reports | PDF output directory; keep it outside monitored roots. |
| `DEBOUNCE_MS` | No | Event debounce window, default `500`. |
| `RESCAN_INTERVAL_SEC` | No | Safety rescan interval, default `300`. |
| `SECRET_KEY` | Production | Long random secret reserved for future signing/authentication. |
| `NEON_AUTH_BASE_URL` | Yes with Neon | Managed Neon Auth branch URL. Injected by `neon deploy`; never replace it with a guessed URL. |
| `NEON_AUTH_JWKS_URL` | Yes with Neon | Managed Neon Auth JWKS URL. Injected by `neon deploy`; used by FastAPI to verify JWT signatures. |

Frontend values:

| Variable | Meaning |
|---|---|
| `VITE_API_URL` | FastAPI origin, for example `http://localhost:8001`. |
| `VITE_WS_URL` | WebSocket endpoint, for example `ws://localhost:8001/ws/events`. |
| `VITE_NEON_AUTH_URL` | Public Managed Neon Auth URL. Set it to the same value as `NEON_AUTH_BASE_URL`. |

Only the frontend URLs are public. Never put PostgreSQL credentials, `SECRET_KEY`, or private filesystem paths in the frontend environment.

### Neon setup and authentication

The supplied project is linked to the `VisualFIM` Neon project and its `production` branch. Authentication is Managed Better Auth: users and sessions are stored in Neon's `neon_auth` schema, while the application API remains in FastAPI.

After changing `neon.ts`, apply the branch policy and pull the injected variables:

```powershell
neon deploy
```

Copy the resulting `NEON_AUTH_BASE_URL` into `frontend/.env` as `VITE_NEON_AUTH_URL`. The current local setup already contains this public URL. Do not copy `DATABASE_URL`, `DATABASE_URL_UNPOOLED`, or any secret into `frontend/.env`.

The first browser visit goes to `/auth`. Choose **Create account**, then sign in. Session restoration is automatic. The Sign out control is in the desktop sidebar. Neon Auth's shared development email delivery is used by the managed service; configure custom SMTP before production email verification or password-reset use.

The FastAPI routes under `/baseline`, `/alerts`, `/monitor`, and `/reports` require `Authorization: Bearer <Neon JWT>`. The frontend obtains the short-lived token from Neon Auth for every request. The WebSocket uses the same token in its `access_token` query parameter because browser WebSockets cannot set arbitrary authorization headers. `/health` remains public for liveness checks.

## 4. Local setup

### Backend

```powershell
cd backend
py -3.11 -m venv venv
venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
Copy-Item .env.example .env
python main.py
```

The backend exposes Swagger at `http://localhost:8001/docs`, ReDoc at `/redoc`, and health at `/health`.

### Frontend

In another terminal:

```powershell
cd frontend
npm install
Copy-Item .env.example .env
npm run dev
```

Open the URL printed by Vite, normally `http://localhost:8080`.

## 5. Normal operating workflow

1. Start PostgreSQL and the backend.
2. Start the frontend.
3. In the frontend, create a baseline using an absolute path to a directory you control. Ignore defaults exclude common build and editor noise.
4. Start the monitor from the Overview screen.
5. Change, create, or delete a file in the protected directory, or use `backend/attack_simulator.py` against a mock directory.
6. Use Integrity events or Review queue to inspect the alert.
7. Use Visual diff to examine the stored clean copy, current hash, unified diff, and suspicious flags.
8. Choose Approve for an authorized change, Restore to copy the clean version back, or Dismiss for a false positive. Every choice creates an action record.
9. Generate a PDF from open alerts in Reports.

## 6. API contract

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/health` | Backend, monitor, and WebSocket health. |
| POST | `/baseline` | Create a directory baseline. |
| GET | `/baseline` | List baselines. |
| GET | `/baseline/{id}` | Read one baseline. |
| DELETE | `/baseline/{id}` | Delete a baseline and its file records. Stop its monitor first. |
| GET | `/baseline/{id}/files` | List baseline file metadata. |
| GET | `/baseline/{id}/tree` | Return a nested file tree with alert annotations. |
| GET | `/baseline/{id}/integrity` | Verify the stored manifest hash. |
| POST | `/baseline/{id}/scan` | Hash the current directory and create alerts for differences. |
| GET | `/alerts` | Paginated alert list; supports `status`, `severity`, `page`, and `page_size`. |
| GET | `/alerts/{id}` | Read one alert and its event. |
| GET | `/alerts/{id}/diff` | Recompute a clean-copy/current-file diff. |
| POST | `/alerts/{id}/approve` | Accept the observed hash as the new trusted hash. |
| POST | `/alerts/{id}/restore` | Restore the stored clean copy. |
| POST | `/alerts/{id}/dismiss` | Resolve a false positive without changing the file. |
| GET | `/monitor/status` | Watcher state and uptime. |
| POST | `/monitor/start` | Start watching a baseline directory. |
| POST | `/monitor/stop` | Stop the active watcher. |
| GET | `/reports` | List generated reports. |
| POST | `/reports` | Generate a PDF for one or more alert IDs. |
| GET | `/reports/{id}/pdf` | Download a generated PDF. |
| WS | `/ws/events` | Receive `status`, `alert`, `ping`, and `pong` messages. |

Response actions accept `{ "performed_by": "admin", "notes": "..." }`; the backend ignores the client-supplied identity and records the authenticated Neon user. Report creation accepts `{ "alert_ids": [1, 2], "title": "...", "generated_by": "admin" }`; the backend records the authenticated user.

## 7. Data and safety model

- A baseline stores one `FileRecord` per file, its SHA-256, size, permissions, modification time, and a clean copy path.
- The baseline master hash protects the database manifest from silent record edits. It is not an encrypted backup and does not detect a compromised database by itself.
- Clean copies and reports must be stored outside monitored directories to avoid self-triggered events. The baseline manifest hash detects changes to stored baseline metadata; operating-system ACLs and encryption remain deployment responsibilities.
- Restoring is derived from the baseline root plus the stored relative path; the report download endpoint only serves files under `REPORTS_DIR`.
- Managed Neon Auth protects every FIM API operation and the WebSocket. Authentication is shared-workspace access: users are authenticated, but the current schema does not partition baselines, alerts, reports, or monitor state by user. Add owner/team columns and authorization rules before treating accounts as separate tenants.
- CORS origins are explicit. Do not set `CORS_ORIGINS=*` when credentialed browser requests are enabled.

## 8. Attack simulator

Only use this in a throwaway directory that you own:

```powershell
cd backend
python attack_simulator.py --target ..\mock_site --action trojan
python attack_simulator.py --target ..\mock_site --action delete
python attack_simulator.py --target ..\mock_site --action drop
python attack_simulator.py --target ..\mock_site --action mass
```

## 9. Development guide

- Backend modules contain business logic; routers should validate input, call a module, and translate domain errors to HTTP errors.
- Frontend API requests belong in `frontend/src/lib/api.ts`; React Query cache/mutation behavior belongs in `useFimApi.ts`.
- The live UI is in `frontend/src/components/fim/live-workspace.tsx`. The original archive prototype remains in `workspace.tsx` below `FimScreen` as a design reference.
- Use `npm run lint`, `npm test`, and `npm run build` before delivery.
- Compile-check backend modules with `python -m compileall backend` and exercise `/docs` plus `/health` against a configured database.
- Do not commit `.env`, generated clean copies, reports, virtual environments, or node modules.

## 10. Troubleshooting

**Frontend says backend connection required:** check that the backend is running, the frontend `.env` points to the correct origin, `VITE_NEON_AUTH_URL` matches the branch's `NEON_AUTH_BASE_URL`, `CORS_ORIGINS` includes the exact frontend origin, and PostgreSQL credentials are valid.

**Sign-in page says Neon Auth is not configured:** set `VITE_NEON_AUTH_URL` in `frontend/.env` to the public value pulled by `neon deploy`, restart Vite, and ensure `auth: true` is present in `neon.ts`.

**API returns 401 after signing in:** reload the page to restore the session. If it persists, check that the API has both `NEON_AUTH_BASE_URL` and `NEON_AUTH_JWKS_URL` from the same Neon branch and that the frontend is using that branch's Auth URL.

**API returns 503 saying Neon Auth is not configured:** run `neon deploy` and restart the backend so its process loads the updated root `.env.local`.

**Baseline creation returns 400:** use an absolute path to an existing directory and ensure the backend process has read permission.

**No alert arrives:** confirm the monitor is running for the selected baseline, edit a non-ignored file, wait for the debounce window, and check `/monitor/status`. Use Run scan to catch missed OS events.

**PDF generation returns 501:** install WeasyPrint and its platform dependencies, then restart the backend.

**Restore cannot find a clean copy:** do not delete or move `CLEAN_COPY_DIR`; recreate the baseline if the artifact was intentionally removed.
