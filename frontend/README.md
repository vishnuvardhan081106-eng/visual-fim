# Visual FIM frontend

This React/TanStack frontend is connected to the Visual FIM FastAPI service. Baselines, files, alerts, diffs, monitor state, response actions, WebSocket events, and PDF reports come from the backend rather than browser-only sample state.

For the complete full-stack workflow, see [`../docs/PROJECT_MANUAL.md`](../docs/PROJECT_MANUAL.md).

## Local development

```powershell
npm install
Copy-Item .env.example .env
npm run dev
```

Set `VITE_API_URL` and `VITE_WS_URL` in `.env` if the backend is not using its local defaults. Set `VITE_NEON_AUTH_URL` to the public `NEON_AUTH_BASE_URL` pulled by `neon deploy`.

Open `/auth` to create an account or sign in. The frontend attaches a short-lived Neon Auth JWT to every protected API request and to the authenticated WebSocket connection.

## Checks

```powershell
npm run lint
npm run test
npm run build
```

## Stack

- TanStack Start and Router
- TypeScript and React
- TanStack Query for API state
- Tailwind CSS
