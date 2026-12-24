# Ubwiza Boutique

Needs Python 3.10+, Node 18+, MySQL 8.

## How environments are split

| File | Used by | Committed to git |
|---|---|---|
| `backend/.env` | Local backend run | No (ignored). Template: `backend/.env.example` |
| `frontend/.env` | Local Vite dev server | No (ignored). Template: `frontend/.env.example` |
| `deployment.env` | Your local reference of the Render dashboard values | No (ignored). Template: `deployment.env.example` |
| `backend/.env.render`, `frontend/.env.render` | Render reference copies | No (ignored) |
| `render.yaml` | Render blueprint (service definitions, non-secret env) | Yes |

Local development runs entirely against your machine: the Vite dev server
proxies `/api`, `/uploads`, and `/logo.png` to the local backend, and the local
backend uses your local MySQL database. Production values never enter the code,
so pushing code cannot change hosted data or credentials.

## Local development

1. Create the database once (seed data comes from `seed.py`):

       # MySQL shell
       CREATE DATABASE ubwiza;

2. Backend (Windows PowerShell):

       cd backend
       copy .env.example .env
       # edit DATABASE_URL root password and SECRET, plus SMTP if you want email reports
       pip install -r requirements.txt
       python seed.py        # only needed once; skips itself if data exists
       python run_server.py

   `backend/.env` ships with `RELOAD=true`, so the backend restarts itself
   whenever you save a Python file. Set `RELOAD=false` if you want a stable worker.

3. Frontend:

       cd frontend
       copy .env.example .env
       npm install
       npm run dev

   Open http://localhost:5173. All API traffic goes through the Vite proxy to
   http://127.0.0.1:8002, so browsers on other devices of your LAN can use the
   dev server too (the proxy, not the browser, resolves the backend address).

| Account | Password | Can do |
|---|---|---|
| admin | Admin@123 | Everything: all seller features plus restocking and stock adjustments, approving Market List purchases, sending requests to the Market List, editing and deleting products, receipts, requests, market entries, and categories, reports with emailed PDFs, and user accounts |
| manager | Manager@123 | Selling, registering items, planning Market List entries (admin approves them), fully managing customer requests (admin moves them to the Market List), and read-only stock levels without cost prices |

Change both passwords under "Manage accounts" before real use.

## Updating the hosted site

1. Work locally against the local database as above.
2. Commit and push normally:

       git add <changed files>
       git commit -m "Describe the change"
       git push

3. Render rebuilds both services automatically from the pushed code:
   backend (`pip install -r requirements.txt`, `python run_server.py`) and
   frontend static site (`npm install && npm run build`). Hosted data and
   secrets stay in the Render dashboard and the persistent disk, so code-only
   pushes never touch them.

Notes:

- `DB_SSL=true` is set in `render.yaml` for the backend service; it makes the
  engine open a TLS connection to Aiven MySQL (`ssl` connect arg in
  `models.py`). Locally `DB_SSL=false` keeps plain connections to localhost.
- Uploaded images live in `backend/uploads` locally and on `/var/data/uploads`
  on Render's persistent disk. Neither directory is committed.
- Do not `git add -A` blindly: keep `deployment.env`, `backend/.env`, and
  `frontend/.env` out of commits. They are ignored, and `.env.example` files
  exist for anyone cloning the repo.

## Market List workflow

1. The manager proposes items to buy (existing products or new items) with a planned quantity and estimated unit cost. Proposals wait for approval and change nothing in stock.
2. An admin approves proposals; approved items form the official list, and their planned quantity × planned cost becomes the approved budget.
3. Back from the market, the manager records each approved item as bought (actual quantity and unit cost paid) or missed, and can record purchases that were never on the list.
4. The Market screen compares the approved budget with the actual spend of items waiting to be restocked, item by item and in total.
5. An admin finalizes the recorded purchases; bought quantities are restocked, new items become products, and rows are marked restocked. Missed items stay visible for the next trip.

## Render environment variables

Backend service:

- `DATABASE_URL`: external MySQL connection string (plain URL, no ssl query flags).
- `DB_SSL`: `true` to require TLS toward the hosted database.
- `SECRET`: long random signing secret.
- `APP_NAME`: boutique name shown in the app and PDF reports.
- `PORT`: assigned by Render automatically.
- `UPLOAD_DIR`: persistent disk path, `/var/data/uploads`.
- `CORS_ORIGINS`: frontend Render URL plus local origins.
- `SMTP_HOST`, `SMTP_PORT`, `SMTP_USERNAME`, `SMTP_PASSWORD`, `SMTP_FROM`, `SMTP_DEFAULT_TO`, `SMTP_USE_TLS`, `SMTP_TIMEOUT`.
- `ADMIN_USERNAME`, `ADMIN_PASSWORD`, `MANAGER_USERNAME`, `MANAGER_PASSWORD`.

Frontend service/build:

- `VITE_APP_NAME`: name shown in the frontend.
- `VITE_API_URL`: public backend URL, such as `https://ubwiza-boutique.onrender.com`.
- `VITE_ASSET_URL`: public backend URL for logo and uploads.

`VITE_BACKEND_URL` is a local-only variable consumed by the Vite dev proxy; it
is not read by the deployed static site.

## Security: rotate previously exposed credentials

An earlier commit tracked `backend/.env`, which contained the Gmail SMTP app
password, admin/manager passwords, and database details. That history is public
on GitHub. After pulling this change, rotate: the Gmail app password, the
Aiven MySQL user password, the admin and manager passwords inside the apps, and
set a strong `SECRET` in the Render dashboard (also rotate the Aiven password
there and update `DATABASE_URL`).

Not real yet: photo auto-tagging and Snap-to-Find are the prototype's simulations.
