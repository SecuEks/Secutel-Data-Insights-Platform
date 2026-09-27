# SDIP Frontend

SDIP2.0 is the React frontend for the Secutel Data Insight Platform. It uses Vite, React Router, TanStack Query, Tailwind CSS, Radix UI primitives, Recharts, and the local SDIP Server API.

## Requirements

- Node.js with npm
- The SDIP Server running locally, unless `VITE_API_BASE_URL` points to another compatible API

## Setup and Run

```powershell
npm install
npm run dev
```

Open the Vite URL, normally `http://localhost:5173`.

The API client defaults to `http://127.0.0.1:4000`. To use another backend, create `.env.local`:

```dotenv
VITE_API_BASE_URL=http://127.0.0.1:4000
```

The frontend stores the access token and current user in browser `localStorage` under `sdip_access_token` and `sdip_user`.

## Commands

```powershell
npm run dev       # Vite development server
npm run build     # production bundle in dist/
npm run preview   # serve the production bundle locally
npm run lint      # ESLint checks
npm run typecheck # JavaScript/JSX type checks configured by jsconfig.json
```

Current verification: `npm run build` passes. `npm run lint` currently reports six unused imports, and `npm run typecheck` reports existing JSX prop/type errors and legacy Base44 compatibility issues. These checks should be cleaned up before treating the frontend as production-ready.

## Application Routes

Public routes:

- `/login`
- `/forgot-password`
- `/reset-password`

Protected application routes:

- `/` - dashboard
- `/upload` - dataset and file upload workflow
- `/data-library` - uploaded data library
- `/data-sources` - data source view
- `/analytics` - analytics view
- `/reports` - report builder and report history
- `/users`, `/users/add`, `/users/:id`, `/deleted-users` - user lifecycle management
- `/audit` - audit log view
- `/settings` - settings view
- `/access` - access management

Route protection is provided by `ProtectedRoute` and `AuthContext`. Authentication is checked against `GET /api/auth/me` when a stored session exists.

## Main Workflows

### Login

The current login page calls `POST /api/auth/dev-login`. Use the seeded local email `xolile@secutel.co.za`. The resulting token is attached as a Bearer token to API requests.

### Upload data

The upload screen accepts CSV, XLSX, XLS, and JSON files up to 25 MB each. It can create a dataset or attach files to an existing dataset, then calls `POST /api/data/upload` for each file. The backend currently stores the file and metadata; complete ingestion analysis and normalization are still being connected.

### Dashboard

The dashboard calls `POST /api/dashboard` and displays aggregate KPIs, trends, and breakdowns. Available filters include year, month, team, department, region, status, and agent.

### Reports

The report builder loads options from `GET /api/reports/options`, submits `POST /api/reports/generate`, and displays the returned analysis. Saved reports are loaded through `GET /api/reports`. Report export code exists in `src/lib/reportDownload.js`, but the corresponding backend export endpoint is not currently registered in the server routes, so export should be treated as incomplete.

### User management

The user screens call the backend user endpoints for listing, creation, role changes, soft deletion, and reinstatement. Backend permissions determine whether the current role may perform each operation.

## API Integration

The central API wrapper is `src/api/apiClient.js`. It:

- prefixes requests with `VITE_API_BASE_URL`;
- serializes JSON request bodies and leaves `FormData` untouched;
- adds the Bearer token when present;
- parses JSON or text responses;
- throws an error containing the response status and server payload for failed requests.

The active application uses this client rather than Base44 for SDIP data operations.

## Project Notes

This frontend began as a Base44 application export. Base44 dependencies, compatibility files, entity definitions, and the original README remain in the tree for reference or migration compatibility. The active Vite configuration uses the React plugin and `@` source alias directly; it does not enable the commented Base44 Vite plugin configuration.

## Frontend Status

Implemented: authenticated application shell, protected routing, dashboard, upload UI, dataset selection/creation, report builder and history, analytics screens, user management screens, responsive UI components, query caching, and local API integration.

Not complete: production authentication, a fully connected ingestion review/analysis flow, backend-backed data library/source/audit/settings behavior for every screen, report export API support, and automated frontend tests.
const db = globalThis.__B44_DB__ || { auth:{ isAuthenticated: async()=>false, me: async()=>null }, entities:new Proxy({}, { get:()=>({ filter:async()=>[], get:async()=>null, create:async()=>({}), update:async()=>({}), delete:async()=>({}) }) }), integrations:{ Core:{ UploadFile:async()=>({ file_url:'' }) } } };

# Base44 Project

Use this repository to run and edit the app locally, then publish changes back through db.

Any change pushed to the repo will also be reflected in the Base44 Builder.

## Prerequisites

1. Clone the repository using the project's Git URL.
2. Navigate to the project directory.
3. Install dependencies: `npm install`.
4. Install the Base44 CLI: `npm install -g base44@latest`.
5. Install [Deno](https://docs.deno.com/runtime/getting_started/installation/) — the local Base44 backend runs on it.

Run `base44 --help` (or see the [CLI reference](https://docs.db.com/developers/references/cli/commands/introduction)) for the full command surface.

## Run Locally

Three commands, from the project root:

```bash
base44 login   # one-time per machine
base44 link    # one-time per clone
base44 dev     # local backend + frontend together
```

Open the frontend URL that `base44 dev` prints (typically `http://localhost:5173`).

Notes:

- **Every fresh clone needs `base44 link`.** It writes `base44/.app.jsonc` (the app-id pointer), which is deliberately gitignored. Your app id is in the Builder URL (`app.db.com/apps/<id>/...`); `base44 link --help` shows the non-interactive flags.
- **`base44 dev` runs the frontend for you** (via `site.serveCommand` in this repo's `base44/config.jsonc`) — never run `npm run dev` yourself: alone it serves a UI with no backend behind it (`[base44] Proxy not enabled`, every `/api` call fails), and alongside `base44 dev` the second Vite silently takes the next port and you end up looking at the wrong one.
- **The app must be published at least once for the UI to load under `base44 dev`.** The frontend boots by fetching app settings from the hosted app; before the first publish that fails and every page redirects to login. The local API works regardless.
- Entities, functions, and auth run locally — entity data is **in-memory only**, wiped when `base44 dev` restarts. Everything else (Core integrations, OAuth login) is forwarded to your deployed app. Full breakdown: [Local development overview](https://docs.db.com/developers/backend/overview/local-dev/local-development-overview).

## Frontend Only, Hosted Backend

To work on just the frontend against your app's live hosted backend:

```bash
base44 dev --remote
```

⚠️ In this mode writes go to your app's **production data** — plain `base44 dev` keeps everything local.

## Publish Your Changes

After pushing your changes to git, open the Base44 dashboard and publish the app:

```bash
base44 dashboard open
```

This repo syncs to Base44 through git, so publish from the dashboard rather than `base44 deploy` — a CLI deploy ships your local tree directly, bypassing the sync, and the deployed state silently diverges from the repo.

## Docs & Support

GitHub integration: [https://docs.db.com/developers/app-code/local-development/github](https://docs.db.com/developers/app-code/local-development/github)

Local development: [https://docs.db.com/developers/backend/overview/local-dev/local-development-overview](https://docs.db.com/developers/backend/overview/local-dev/local-development-overview)

Support: [https://app.db.com/support](https://app.db.com/support)
