# Secutel Data Insight Platform

Secutel Data Insight Platform (SDIP) is a data ingestion, analytics, dashboard and reporting application for security-telemetry exports from Visual Monitor. The repository contains two applications:

- [`SDIP-Server`](SDIP-Server/README.md) — Fastify + TypeScript API with SQLite persistence.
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

The application is production-shaped for a single-tenant internal deployment. Authentication, migrations, deployment storage and observability remain as future work — see **Known Limitations** below.

### Verified locally

- Backend `npm run typecheck` and `npm run build`: pass.
- Backend smoke test: **35/35 assertions pass** across health, auth, discovery, report data correctness, exports, error handling, preview-only and delete. Run with `node scripts/smoke.mjs` (server must be running).
- Frontend `npm run build`: pass, with Vite chunk-size and config-loader warnings.
- Frontend `npm run lint` and `npm run typecheck`: still fail on pre-existing Base44 legacy code paths.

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
- Two report types wired end-to-end: **VV Maintenance** and **Inactive Cameras**.
- Profile-driven: each type declares its analyses, dimensions, aggregation, filters and exclusions in `report-profile.service.ts`.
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
- Cold rebuild: `GET /api/reports/:id/model` re-runs `buildReport()` on demand using the stored `report_type + dataset_id + file_id`, so old reports reopen exactly as generated.
- Delete removes the row (204 No Content).

### Dashboard
- Dataset-scoped view — pick a dataset or "All datasets".
- At-a-glance trend cards and graphs for **VV Maintenance**, **Inactive Cameras**, and **Configuration Errors**.
- Trend interval selector defaults to **Monthly**, with Quarterly and Yearly options; each interval shows the latest saved report for each dataset and its change versus the immediately previous interval.
- Report trend history is rebuilt from saved report definitions and their uploaded source files. A trend starts once a report has been generated and saved; missing periods are shown as gaps rather than zero values.
- KPIs: total records, open errors, distinct categories, distinct sites, and owners.
- Dashboard is the at-a-glance summary; Analytics adds an individual trend graph and exact period-by-period count/change table for each report, plus record-level and category/site breakdowns.
- Upload deduplication: only the latest upload per `(dataset, filename)` is counted.
- The Reports tab highlights unresolved inactive-camera sites older than 24 hours, ranked by the oldest record.
- Report exports are enabled by default for Admin, Senior Support, and Service Desk; Agent exports remain administrator-controlled via permission overrides.

### Platform
- Fastify API with health check, CORS, JWT-compatible auth, role-based permissions.
- SQLite schema covering users, datasets, files, processed records, reports, invitations, audit logs, system settings.
- Local development login for the seeded super administrator.
- Role-gated frontend routes for dashboard, uploads, data library, data sources, analytics, reports, users, audit, settings and access management.

---

## Known Limitations

### Dashboard vs. reports — category counts
The dashboard's "Categories" KPI counts **raw** values from `processed_records.category`. Report generation applies normalization rules at read time. As a result, a VV dataset can show ~700 distinct categories on the dashboard while the same dataset's report shows 16 canonical categories. This is intentional — raw data is preserved — but the dashboard currently presents the raw count. Future work: normalize dashboard counts per dataset report type (requires adding `report_type` to the `datasets` table).

### Authentication
Local development login uses a fixed token and is disabled only when `NODE_ENV=production`. Microsoft OAuth/OIDC, MFA/OTP and company-domain restriction remain unimplemented.

### Database
`schema.ts` and `seed.ts` are executable scripts run manually. There is no `npm run migrate` and no automatic bootstrap on startup.

### Background jobs
`generate-report.job.ts` and `process-files.job.ts` are empty placeholders. Processing runs synchronously in-request — fine for current file sizes (~25 MB, ~6,500 rows in a few seconds).

### File and dataset management
Uploaded files can be re-uploaded and superseded but cannot be deleted through the UI. Datasets can only be created via the DB seed script.

### Frontend legacy
The frontend retains Base44-era compatibility shims and unused imports. `npm run lint` and `npm run typecheck` currently fail on these. They do not affect runtime behaviour.

### Testing
No automated unit or integration tests exist for either package beyond the backend smoke script (`scripts/smoke.mjs`).

### Deployment
Storage, secrets management, backups, log aggregation and observability are not yet configured.

---

## Local Architecture
