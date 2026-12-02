# Secutel Data Insight Platform

Secutel Data Insight Platform (SDIP) is a data ingestion, analytics, dashboard and reporting application for security-telemetry exports from Visual Monitor. The repository contains two applications:

- [`SDIP-Server`](SDIP-Server/README.md) — Fastify + TypeScript API with PostgreSQL persistence.
- [`SDIP2.0`](SDIP2.0/README.md) — React + Vite frontend for the SDIP workspace.

See [PRD.md](PRD.md) for the product purpose, current capability boundaries, target system design, greenfield build sequence, proposed pilot scope, acceptance criteria, milestones, and delivery assumptions.

---

## Current State

The main end-to-end path is working and verified:

1. Start the API and frontend separately.
2. Sign in with the local development account.
3. Create or select a dataset.
4. Upload a VV Maintenance or Inactive Cameras workbook.
5. The upload automatically profiles the workbook, picks the primary data sheet, extracts rows, and writes them to `processed_records` — no manual seeding.
6. Generate reports with either **Cleaned** (canonical categories) or **Raw** values.
7. Preview, save, reopen from history, and export as PDF / Excel / CSV.
8. Explore a dataset-scoped dashboard.

The API uses PostgreSQL at runtime; SQLite is an optional one-time import source. A disposable local PostgreSQL database was used to verify login/refresh/logout, protected API routes, CSV ingestion, dashboard data, report generation/rebuild/exports, and browser login/navigation. The configured local PostgreSQL database was not modified by those tests.

### Verified locally

- Backend unit tests, `npm run typecheck`, and `npm run build`: pass.
- Isolated PostgreSQL + browser E2E: 24 checks passed.
- Frontend `npm run build` and `npm run lint`: pass; Vite reports a large JavaScript chunk.
- Frontend `npm run typecheck`: still reports legacy JavaScript/JSX typing errors.

---

## Implemented

### Ingestion pipeline
- Upload endpoint that accepts `.xlsx`, `.xls`, `.csv`, `.json` up to 25 MB.
- Field-order-independent multipart handling — `dataset_id` can arrive before or after the file.
- Automatic workbook profiling: sheets classified as DATA / PIVOT / SUMMARY / INFORMATION / EMPTY.
- Primary data sheet auto-selected; multiple DATA sheets warn but proceed.
- Row extraction, blank-row filtering, header detection.
- Column heuristics mapping common headers to `record_date`, `category`, `status`, `agent`, `team`, `department`, `region`, `value`, `quantity`.
- Full row preserved in `raw_data` (JSON) so reports never lose fidelity.
- Idempotent re-upload: prior rows for the same file are removed before new rows are inserted.

### Reports
- Built-in report types include **VV Maintenance**, **Inactive Cameras**, and **Configuration Errors**.
- Admins can add reusable report families under Settings by naming the family, selecting a processed dataset/worksheet and focus columns, choosing COUNT or SUM, adding include/exclude rules, and selecting table/chart output.
- Active families are loaded dynamically in the Report Builder and included in report history, exports, and dashboard report trends; saved reports retain the exact family configuration used to generate them.
- Built-in report behavior remains profile-driven in `report-profile.service.ts`; custom families use validated declarative configuration rather than executable code.
- **Cleaned / Raw** cleaning modes: cleaned collapses raw values into canonical categories via ordered regex rulesets; raw preserves the source values.
- **Auto-computed reporting period** from the source records' min/max dates.
- **Exclusion rules** — e.g. Inactive Cameras drops rows whose `Device_Name` matches `/CCTV/i`.
- **Preview only** does not create a history row; **Generate report** does.
- Report builder collapses after generation and re-expands via "Edit configuration".
- Sticky export toolbar at the top of the Reports page.

### Exports
- **PDF** — Secutel logo top-left, header line, report metadata block, analyses rendered as tables, footer on every page with `Page X of Y`.
- **Excel** — three sheets: `Summary` (metadata), `Analysis` (data), `Charts` (two PNG images rendered server-side via `sharp`).
- **CSV** — plain tabular data.

### Report history
- Cold rebuild: `GET /api/reports/:id/model` re-runs `buildReport()` on demand using the stored source and configuration, so old reports reopen with the family rules used when generated.
- Delete removes the row (204 No Content).

### Dashboard
- Dataset-scoped view — pick a dataset or "All datasets".
- At-a-glance trend cards and graphs for built-in reports and configured report families.
- Trend interval selector defaults to **Monthly**, with Quarterly and Yearly options; each interval shows the latest saved report for each dataset and its change versus the immediately previous interval.
- Report trend history is rebuilt from saved report definitions and their uploaded source files. A trend starts once a report has been generated and saved; missing periods are shown as gaps rather than zero values.
- KPIs: total records, open errors, distinct categories, distinct sites, and owners.
- Dashboard is the at-a-glance summary; Analytics adds an individual trend graph and exact period-by-period count/change table for each report, plus record-level and category/site breakdowns.
- Upload deduplication: only the latest upload per `(dataset, filename)` is counted.
- The Reports tab highlights unresolved inactive-camera sites older than 24 hours, ranked by the oldest record.
- Report exports are enabled by default for Admin, Senior Support, and Service Desk; Agent exports remain administrator-controlled via permission overrides.

### Platform
- Fastify API with health check, CORS, JWT-compatible auth, role-based permissions.
- PostgreSQL schema covering users, datasets, files, processed records, reports, invitations, audit logs, settings, notifications and integrations.
- Password login with access/refresh tokens and optional Microsoft OIDC.
- Role-gated frontend routes for dashboard, uploads, data library, data sources, analytics, reports, users, audit, settings and access management.

---

## Known Limitations

### Dashboard vs. reports — category counts
The dashboard's "Categories" KPI counts **raw** values from `processed_records.category`. Report generation applies normalization rules at read time. As a result, a VV dataset can show ~700 distinct categories on the dashboard while the same dataset's report shows 16 canonical categories. This is intentional — raw data is preserved — but the dashboard currently presents the raw count. Future work: normalize dashboard counts per dataset report type (requires adding `report_type` to the `datasets` table).

### Authentication
Authentication uses account passwords and JWT access/refresh tokens. Microsoft OIDC is optional and requires tenant/client configuration. Self-service password reset, MFA/OTP, and company-domain restriction are not implemented; contact an administrator to reset a password. Do not use the initial seed password in production.

### Database
The backend uses PostgreSQL. `SDIP-Server` documents the local `DATABASE_URL` setup and provides `npm run migrate:sqlite` to import the existing SQLite database into an empty local `sdip` database on port 5432. The importer leaves the SQLite source untouched and refuses to merge into populated target tables. Do not commit credentials, the local database, or uploaded files.

### Background jobs
`generate-report.job.ts` and `process-files.job.ts` are empty placeholders. Processing runs synchronously in-request — fine for current file sizes (~25 MB, ~6,500 rows in a few seconds).

### File and dataset management
Uploaded files can be re-uploaded and superseded but cannot be deleted through the UI. Datasets can only be created via the DB seed script.

### Frontend checks
The frontend production build and lint pass. `npm run typecheck` still reports legacy JavaScript/JSX typing errors; these do not prevent the Vite production build.

### Testing
Run backend unit tests with `npm test` from the repository root or `SDIP-Server`. The backend typecheck is `npm --prefix SDIP-Server run typecheck`.

Run the API and browser end-to-end suite with `npm --prefix SDIP-Server run test:e2e:isolated`. It requires a local PostgreSQL role with permission to create databases and the frontend dependencies installed. The suite creates a uniquely named temporary database, starts isolated API and Vite servers on ports 4001 and 5174, checks frontend API references against registered routes, exercises the API and report-family workflow, then removes only its own uploaded files and temporary database. It refuses to run if either test port is occupied or `DATABASE_URL` points to a non-local host. The separately maintained smoke script (`SDIP-Server/scripts/smoke.mjs`) uses the configured database and should not be used as an isolated E2E test.

### Deployment
See the [Ubuntu VM deployment guide](deploy/ubuntu-vm.md) for a systemd + Nginx setup. Production storage backups, centralized logs, and monitoring still need to be configured by the operator.

---

## Local Architecture
