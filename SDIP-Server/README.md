# SDIP Server

The SDIP Server is the local backend for the Secutel Data Insight Platform. It is a Fastify 5 API written in TypeScript and uses SQLite through `better-sqlite3`.

## Requirements

- Node.js with npm
- A writable `data/` directory
- PowerShell, Bash, or an equivalent terminal

No external database or Redis service is required for the current local prototype.

## Setup

```powershell
npm install
npx tsx src/db/schema.ts
npx tsx src/db/seed.ts
```

The schema script creates `data/sdip.sqlite` and its tables. The seed script adds a local super administrator, a demo dataset, a demo file, and demo records. These scripts are currently manual; they are not run automatically by `npm run dev`.
For a fresh database, set `SEED_ADMIN_PASSWORD` in the environment before running the seed script. The seed script does not use or print a shared default password.

## Configuration

The server loads environment variables through `dotenv`.

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `4000` | HTTP port |
| `HOST` | `127.0.0.1` | Bind address |
| `CORS_ORIGIN` | `http://localhost:5173` | Allowed frontend origin |
| `NODE_ENV` | unset | Any value other than `production` enables local development login |
| `JWT_SECRET` | none | Required for normal JWT verification and token creation; not needed by the local bypass |
| `SEED_ADMIN_PASSWORD` | none | Required for initial seeding of a fresh database; choose a unique password |
| `SDIP_SITE_CONFIG_PATH` | `site-config.json` beside the service | Optional path to the private site/owner catalog |
| `SDIP_SITE_OVERRIDES_PATH` | `site-overrides.json` beside the service | Optional path to private site-region overrides |

Example local `.env`:

```dotenv
PORT=4000
HOST=127.0.0.1
CORS_ORIGIN=http://localhost:5173
NODE_ENV=development
JWT_SECRET=replace-this-for-jwt-testing
SEED_ADMIN_PASSWORD=replace-this-with-a-unique-password
```

Do not commit real secrets. The local development token and seeded account are not suitable for production.
The site catalog and overrides are not included in the repository. Provide them through deployment-managed files and the path variables above. Without a site catalog, the server logs a warning and uses automatic region detection.

## Running

```powershell
npm run dev       # watch mode using tsx
npm run build     # compile TypeScript to dist/
npm start         # run dist/server.js
npm run typecheck # typecheck without emitting files
npm test          # placeholder; automated tests are not configured yet
```

The health endpoint is unauthenticated: `GET /api/health`.

## API Surface

All endpoints below except the health check and development login require `Authorization: Bearer <token>`.

### Authentication

- `POST /api/auth/dev-login` - local login using the seeded email.
- `GET /api/auth/me` - validate the current local or JWT session.

### Datasets and files

- `GET /api/datasets` - list active datasets.
- `POST /api/datasets` - create a dataset.
- `POST /api/data/upload` - upload a CSV, XLSX, XLS, or JSON file. Multipart uploads are limited to 20 files and 25 MB per file.
- `POST /api/data/analyze` - analysis endpoint currently under construction; it consumes multipart parts but does not yet persist temporary files or return completed analyses.

Uploaded files are stored in `data/uploads/` and file metadata is stored in SQLite.

### Dashboard and reports

- `POST /api/dashboard` - return KPIs, trends, and grouped breakdowns. Filters include years, months, teams, departments, regions, statuses, and agents.
- `GET /api/reports/options?datasetId=<id>` - list report types, datasets, and files for report configuration.
- `POST /api/reports/generate` - build and save a report from a report type, dataset, and source file.
- `GET /api/reports` - list saved reports.
- `GET /api/reports/:reportType?datasetId=<id>&fileId=<id>` - build a report without saving it.

The currently registered report types include `VV_MAINTENANCE` and `INACTIVE_CAMERAS`; report behavior is defined in `src/modules/reports/`.

### Users

Users with the `MANAGE_USERS` permission can use:

- `GET /api/users`
- `GET /api/users/:id`
- `POST /api/users`
- `PATCH /api/users/:id/role`
- `DELETE /api/users/:id`
- `POST /api/users/:id/reinstate`

Supported roles are `SUPER_ADMIN`, `ADMIN`, and `AGENT`. Permission assignments are defined in `src/config/permissions.ts`.

## Data Flow

1. The upload route validates the extension and size, writes the file to `data/uploads/`, and creates a `data_files` record.
2. Profiling and extraction services inspect workbook sheets and classify them as data, pivot, information, summary, empty, or unknown.
3. The schema engine can detect VV Analytical, VV Device, or generic tabular data and build/validate column mappings.
4. The maintenance processor transforms supported workbook data into processed records.
5. Dashboard and report services query `processed_records` and calculate aggregates.

The current upload route stops after storage metadata creation. The full profile/normalize/process path is not yet automatically triggered by every uploaded file.

## Storage

- `data/sdip.sqlite`: SQLite database.
- `data/sdip.sqlite-wal` and `data/sdip.sqlite-shm`: SQLite WAL files when the database is active.
- `data/uploads/`: locally stored uploaded files.

Back up or remove these files deliberately. They are runtime data, not source code.

## Backend Status

Implemented: API bootstrap, CORS, multipart handling, SQLite schema, local seed data, local auth, RBAC, datasets, uploads, dashboard aggregation, report generation, and user lifecycle operations.

Not complete: production identity, automatic migrations, durable job workers, complete upload analysis, audit/invitation/settings/integration routes, Redis wiring, and automated tests.
