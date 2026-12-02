# SDIP Server

The SDIP Server is the backend for the Secutel Data Insight Platform. It is a Fastify 5 API written in TypeScript and uses PostgreSQL through `pg`.

## Requirements

- Node.js with npm
- PostgreSQL 16 or newer
- A writable `data/` directory
- PowerShell, Bash, or an equivalent terminal

## Setup

Create `SDIP-Server/.env` locally and configure the PostgreSQL database URL and a unique seed password. Do not commit this file or share its credentials.

```powershell
cd SDIP-Server
npm install
```

Create `SDIP-Server/.env` before starting the API. Choose one database setup path:

- **Fresh PostgreSQL database:** do not run the SQLite import. Set `DATABASE_URL` and a unique `SEED_ADMIN_PASSWORD`, then run `npm run dev` for development or `npm run build` followed by `npm start`. Development retains its demo seed. With `NODE_ENV=production`, startup creates only the `moses@secutel.co.za` SUPER_ADMIN account on a genuinely empty database; datasets, files, records, and other application tables stay empty. The account has no invented name and must change its password at first login.
- **Import an existing SQLite database:** stop processes that write to the SQLite source, configure `DATABASE_URL` for the local `sdip` PostgreSQL database on port 5432, then run `npm run migrate:sqlite`. The importer reads `data/sdip.sqlite` without modifying it, imports supported tables in a transaction, refuses non-empty target tables, verifies row counts, and records a source fingerprint so a verified migration can safely be rerun. It preserves orphaned notification/report user references by creating inactive, deleted placeholder users; unexpected foreign-key violations stop the import. Pass a different SQLite file as the optional command argument.

The API always uses PostgreSQL at runtime. The SQLite file is only an optional migration source; cleaning it does not clean PostgreSQL or alter data already imported there.

The server applies schema updates at startup. On first production startup, set `SEED_ADMIN_PASSWORD` to a unique secret of 8–128 characters using deployment secret storage. It is hashed before being stored and is never included in the repository. Production bootstrap skips the admin seed if any application table already contains data; it does not import SQLite data or add demo rows.

## Configuration

The server loads environment variables through `dotenv`.

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `4000` | HTTP port |
| `HOST` | `127.0.0.1` | Bind address |
| `CORS_ORIGIN` | `http://localhost:5173` | Allowed frontend origin |
| `NODE_ENV` | unset | Set to `production` for deployment; controls secure OIDC cookie behavior |
| `JWT_SECRET` | none | Required for signing and verifying access tokens; use a long random secret |
| `DATABASE_URL` | none | PostgreSQL connection URL; local migration requires `localhost:5432/sdip` |
| `SEED_ADMIN_PASSWORD` | none | Required on first startup of an empty production database; becomes the initial password for `moses@secutel.co.za` |
| `AZURE_CLIENT_ID` | none | Optional Microsoft OIDC application client ID |
| `AZURE_TENANT_ID` | none | Optional Microsoft OIDC tenant ID |
| `AZURE_CLIENT_SECRET` | none | Optional Microsoft OIDC client secret |
| `AZURE_REDIRECT_URI` | none | Optional OIDC callback URL, e.g. `https://sdip.example.com/api/auth/oidc/callback` |
| `FRONTEND_URL` | `http://localhost:5173` | Frontend origin used after OIDC callback |
| `SDIP_SITE_CONFIG_PATH` | `site-config.json` beside the service | Optional path to the private site/owner catalog |
| `SDIP_SITE_OVERRIDES_PATH` | `site-overrides.json` beside the service | Optional path to private site-region overrides |

Example local `.env`:

```dotenv
PORT=4000
HOST=127.0.0.1
CORS_ORIGIN=http://localhost:5173
NODE_ENV=development
DATABASE_URL=postgresql://<user>:<password>@localhost:5432/sdip
JWT_SECRET=replace-this-for-jwt-testing
SEED_ADMIN_PASSWORD=replace-this-with-a-unique-password
```

Do not commit real secrets. Password login is used in development and production; there is no fixed development-token bypass. Change the initial seeded administrator password before exposing a deployment.
The site catalog and overrides are not included in the repository. Provide them through deployment-managed files and the path variables above. Without a site catalog, the server logs a warning and uses automatic region detection.

## Running

```powershell
npm run dev       # watch mode using tsx
npm run build     # compile TypeScript to dist/
npm start         # run dist/server.js
npm run typecheck # typecheck without emitting files
npm test          # run focused ingestion, reporting, and retention tests
npm run test:e2e:isolated # temporary PostgreSQL database + API and browser checks
```

From the repository root, `npm test` runs the same backend test suite.

The isolated end-to-end command requires `DATABASE_URL` in `.env` to point to a local PostgreSQL instance and the configured role to be able to create and drop databases. It refuses to run against a non-local host or while ports 4001 or 5174 are occupied. It creates a uniquely named temporary database, exercises all registered non-OIDC API route groups and the configured report-family UI flow, then drops only that temporary database and removes its own uploads. It starts and stops its own API and Vite processes without interacting with the usual development ports.

The health endpoint is unauthenticated: `GET /api/health`.

## API Surface

The health endpoint and authentication entry points are public. Protected application endpoints require `Authorization: Bearer <token>`.

### Authentication

- `POST /api/auth/login` - password login.
- `GET /api/auth/me` - validate the current local or JWT session.
- `POST /api/auth/refresh` - exchange a valid refresh token.
- `POST /api/auth/logout` - revoke a refresh token.

### Datasets and files

- `GET /api/datasets` - list active datasets.
- `POST /api/datasets` - create a dataset.
- `POST /api/data/upload` - upload a CSV, XLSX, XLS, or JSON file. Multipart uploads are limited to 20 files and 25 MB per file.
- `POST /api/data/analyze` - analyze multipart CSV, XLSX, XLS, or JSON uploads for headers, row count, schema detection, and a suggested column mapping. Analysis files are temporary and are not persisted.

Uploaded files are stored in `data/uploads/` and file metadata is stored in PostgreSQL. Preserve the uploads directory alongside the database when moving an existing installation.

### Dashboard and reports

- `POST /api/dashboard` - return KPIs, trends, and grouped breakdowns. Filters include years, months, teams, departments, regions, statuses, and agents.
- `GET /api/reports/options?datasetId=<id>` - list report types, datasets, and files for report configuration.
- `POST /api/reports/generate` - build and save a report from a report type, dataset, and source file.
- `GET /api/reports` - list saved reports.
- `GET /api/reports/:reportType?datasetId=<id>&fileId=<id>` - build a report without saving it.

`VV_MAINTENANCE`, `INACTIVE_CAMERAS`, and `CONFIGURATION_ERRORS` remain built-in report types. Users with `MANAGE_SETTINGS` can also create report families from processed datasets in Settings. A family configures its name, worksheet, group-by column, COUNT or SUM metric, include/exclude rules, and preview visualisations; active families are available in report generation and dashboard trends. Generated reports retain a configuration snapshot so later settings changes do not alter their history or exports.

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
2. Profiling and extraction use the same header detection for every worksheet, skipping workbook metadata rows and retaining the source worksheet and row number.
3. The schema engine can detect VV Analytical, VV Device, or generic tabular data and build/validate column mappings.
4. Upload processing stores every non-empty structured worksheet as processed records; pivot, information, and empty sheets are skipped.
5. Dashboard and report services query `processed_records` and calculate aggregates.

Business rules are configured by dataset, worksheet, and column. Dataset-scoped exclusions carry forward to later uploads, and a rule only evaluates rows that contain its selected column. Built-in reports retain their domain-specific analyses; Configuration Errors comparisons use the workbook's explicit summary sheet rather than deriving totals from detail tabs. Admin-configured report families provide reusable grouped COUNT/SUM reports with declarative include/exclude rules and no executable user code.

## Storage

- PostgreSQL database `sdip`: application data.
- `data/sdip.sqlite`: optional source database for the one-time SQLite import; it is not used by the running API.
- `data/uploads/`: locally stored uploaded files.

The upload directory is used by the running API independently of the SQLite import source. Removing files there does not remove PostgreSQL `data_files` rows, so clean PostgreSQL data and its files together; deleting or cleaning `data/sdip.sqlite` alone does not reset the running application.

The server runs a daily data-retention cleanup at 02:00 Africa/Johannesburg time. It keeps a rolling six months of trend records and removes older source uploads, reports, audit logs, notifications, invitations, old sessions, and weekly report run history. Users, datasets, reminders, and operational settings are retained.

Back up or remove these files deliberately. They are runtime data, not source code.

## Backend Status

Implemented: API bootstrap, CORS, multipart handling, PostgreSQL schema and persistence, SQLite data-import tooling, local seed data, local auth, RBAC, datasets, uploads, dashboard aggregation, report generation, and user lifecycle operations.

The backend build and typecheck pass. A disposable local PostgreSQL database was used for API and browser E2E checks; no production VM or remote database was available for deployment verification. See [Ubuntu VM deployment](../deploy/ubuntu-vm.md).
