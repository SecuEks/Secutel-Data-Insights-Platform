# Deploy SDIP to an Ubuntu VM

This guide deploys the Vite frontend and Fastify API on one Ubuntu 24.04 VM, with PostgreSQL local to the VM, Nginx as the public reverse proxy, and systemd for API process supervision. The API binds only to loopback; expose ports 80/443 (and SSH) at the VM firewall, not ports 4000/5432.

## 1. Install runtime packages

Use Node.js 22 LTS (Vite 8 requires a current Node release), PostgreSQL 16+, Nginx, Certbot, `rsync`, and `build-essential`. The backend's `better-sqlite3` dependency may need native compilation on Linux, so install `build-essential` before running `npm ci`. For example, install Node.js from the official NodeSource 22.x repository, then install `nodejs`, `postgresql`, `nginx`, `certbot`, `rsync`, and `build-essential` with the Ubuntu package manager. Confirm `node --version` is 22.x and `psql --version` is 16 or newer.

Create a restricted service account and directories:

```sh
sudo useradd --system --home /opt/sdip --shell /usr/sbin/nologin sdip
sudo install -d -o root -g sdip -m 0750 /opt/sdip
sudo install -d -o sdip -g sdip -m 0750 /opt/sdip/SDIP-Server/data/uploads
sudo install -d -o root -g root -m 0750 /etc/sdip
```

Place a reviewed release of this repository under `/opt/sdip`, owned by root and readable by `sdip`. Keep only `/opt/sdip/SDIP-Server/data` writable by the service account. Nginx must not be granted access to `/opt/sdip`; only the separately published static frontend in `/var/www/sdip` is readable by the web server. Do not copy development `.env` files, SQLite backups, or unneeded local artifacts to the VM.

## 2. Create PostgreSQL database and secrets

Create a dedicated database role and empty database. In `sudo -u postgres psql`, use `\password sdip_app` to set the role password without putting it in shell history, then:

```sql
CREATE DATABASE sdip OWNER sdip_app;
```

Create `/etc/sdip/sdip-server.env` with mode `0600` and these values:

```dotenv
NODE_ENV=production
HOST=127.0.0.1
PORT=4000
DATABASE_URL=postgresql://sdip_app:<URL-ENCODED-PASSWORD>@127.0.0.1:5432/sdip
JWT_SECRET=<OUTPUT-OF-openssl-rand-hex-32>
CORS_ORIGIN=https://sdip.example.com
SEED_ADMIN_PASSWORD=<UNIQUE-INITIAL-ADMIN-PASSWORD>
```

Generate `JWT_SECRET` on the VM with `openssl rand -hex 32`. URL-encode special characters in the PostgreSQL password. Restrict the environment file:

```sh
sudo chown root:sdip /etc/sdip/sdip-server.env
sudo chmod 0640 /etc/sdip/sdip-server.env
```

On first production startup against an empty database, the application creates exactly one active SUPER_ADMIN account: `moses@secutel.co.za`. Its password is hashed from `SEED_ADMIN_PASSWORD`; the user must change it at first login, and name fields are left unset. No demo datasets, files, records, or other seed rows are created in production. Keep the initial password private in `/etc/sdip/sdip-server.env` and rotate it after first login. If any application table already contains data, production bootstrap skips this initial seed rather than adding demo content. Password authentication is active in production; there is no development-token bypass. Microsoft OIDC is optional and requires the `AZURE_*` variables, a registered callback at `/api/auth/oidc/callback`, and a matching `FRONTEND_URL`.

## 3. Build the applications

Run builds as a deployment/build account, not as the API service:

```sh
cd /opt/sdip/SDIP-Server
npm ci
npm test
npm run typecheck
npm run build

cd /opt/sdip/SDIP2.0
npm ci
npm run lint
npm run build

sudo install -d -o root -g root -m 0755 /var/www/sdip
sudo rsync -a --delete --chown=root:root --chmod=D755,F644 /opt/sdip/SDIP2.0/dist/ /var/www/sdip/
```

The published frontend files are owned by root, with directories mode `0755` and files mode `0644`; Nginx serves only `/var/www/sdip`. The API source and data remain under `/opt/sdip`, which is not readable by Nginx. The frontend defaults to same-origin `/api` requests. Nginx below forwards those to the API, so no browser-facing API URL or frontend secret is baked into the production bundle. For a separate frontend/API origin, set `VITE_API_BASE_URL` before `npm run build` and configure `CORS_ORIGIN` to the exact frontend origin.

For an empty database, server startup creates the schema and only the initial production administrator, `moses@secutel.co.za`; set `SEED_ADMIN_PASSWORD` securely before starting the service. Other application tables remain empty. Do not run the SQLite importer for this clean production deployment. If a separate existing-database migration is intentionally required, follow the importer procedure instead and verify the target data before starting the API.

## 4. Install and start the API service

Install the provided systemd unit and enable it:

```sh
sudo cp /opt/sdip/deploy/sdip-server.service /etc/systemd/system/sdip-server.service
sudo systemctl daemon-reload
sudo systemctl enable --now sdip-server
sudo systemctl status sdip-server --no-pager
curl --fail http://127.0.0.1:4000/api/health
```

Inspect startup failures with `sudo journalctl -u sdip-server -n 100 --no-pager`. The service needs write access to `SDIP-Server/data/uploads`; keep that directory persistent and include it in backups because PostgreSQL stores file paths rather than upload contents.

## 5. Configure Nginx and HTTPS

Replace `sdip.example.com` in the provided Nginx config with the domain pointed at the VM:

```sh
sudo cp /opt/sdip/deploy/nginx-sdip.conf /etc/nginx/sites-available/sdip
sudo ln -s /etc/nginx/sites-available/sdip /etc/nginx/sites-enabled/sdip
sudo nginx -t
sudo systemctl reload nginx
```

After DNS resolves and HTTP works, enable TLS with Certbot, for example `sudo certbot --nginx -d sdip.example.com`. Confirm that `CORS_ORIGIN` matches the final HTTPS origin, then restart the API:

```sh
sudo systemctl restart sdip-server
curl --fail https://sdip.example.com/api/health
```

## 6. Operations and release checks

- Allow inbound SSH, HTTP, and HTTPS only. Keep PostgreSQL bound to loopback or a private network.
- Check `https://sdip.example.com/login`, authenticate with the initial admin account, and verify dashboard, upload, report generation, and export.
- Back up PostgreSQL and `SDIP-Server/data/uploads` together; a database-only backup cannot restore uploaded file contents.
- Deploy updates by replacing the application release, running `npm ci` and both builds, publishing the rebuilt frontend with `sudo rsync -a --delete --chown=root:root --chmod=D755,F644 /opt/sdip/SDIP2.0/dist/ /var/www/sdip/`, then restarting `sdip-server` and reloading Nginx. The `--delete` option removes stale frontend assets from the served directory; it does not affect the application release. Preserve `data/uploads` and the environment file across releases.
- `npm run typecheck` passes for the backend. The frontend typecheck still reports legacy JavaScript/JSX typing errors; it is not part of the production build command. Do not treat a successful build as verification of those optional type checks.
