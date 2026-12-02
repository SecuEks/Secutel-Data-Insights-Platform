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

API requests default to the same origin. Vite forwards `/api` requests to `http://127.0.0.1:4000` during development. To use a different backend in development, set `API_PROXY_TARGET`; to use a separate API origin in a production build, set `VITE_API_BASE_URL`:

```dotenv
API_PROXY_TARGET=http://127.0.0.1:4000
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

Current verification: `npm run build` and `npm run lint` pass. `npm run typecheck` still reports legacy JavaScript/JSX typing errors. The production build can be served behind a reverse proxy that forwards `/api` to the backend; see the [Ubuntu VM deployment guide](../deploy/ubuntu-vm.md).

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

The login page calls `POST /api/auth/login`. Use the seeded administrator email and the password supplied through `SEED_ADMIN_PASSWORD` on a fresh database. Access tokens are attached as Bearer tokens to API requests.

### Upload data

The upload screen accepts CSV, XLSX, XLS, and JSON files up to 25 MB each. It can create a dataset or attach files to an existing dataset, then calls `POST /api/data/upload` for each file. The backend stores files, profiles supported worksheets, and ingests records.

### Dashboard

The dashboard calls `POST /api/dashboard` and displays aggregate KPIs, trends, and breakdowns. Available filters include year, month, team, department, region, status, and agent.

### Reports

The report builder loads options from `GET /api/reports/options`, submits `POST /api/reports/generate`, and displays the returned analysis. Saved reports are loaded through `GET /api/reports`; PDF, XLSX, and CSV export endpoints are available.

Admins with Manage Settings permission can add reusable report families under Settings → Report Families. Each family has a name, processed dataset and worksheet, group-by column, COUNT or SUM calculation, include/exclude business rules, and selected table/chart output. Active families appear in the report builder automatically; saved reports keep the family configuration used when they were generated.

### User management

The user screens call the backend user endpoints for listing, creation, role changes, soft deletion, and reinstatement. Backend permissions determine whether the current role may perform each operation.

## API Integration

The central API wrapper is `src/api/apiClient.js`. It:

- prefixes requests with `VITE_API_BASE_URL`;
- serializes JSON request bodies and leaves `FormData` untouched;
- adds the Bearer token when present;
- parses JSON or text responses;
- throws an error containing the response status and server payload for failed requests.

The frontend uses this client for all SDIP data operations through the local SDIP Server API.

## Project Notes

The frontend is a standalone Vite application and communicates directly with the SDIP Server API.

## Frontend Status

Implemented: authenticated application shell, protected routing, dashboard, upload UI, dataset selection/creation, report builder and history, analytics screens, user management screens, responsive UI components, query caching, and local API integration.

Not complete: self-service password reset, a fully connected ingestion review/analysis flow, backend-backed data library/source/audit/settings behavior for every screen, report export API support, and automated frontend tests.
