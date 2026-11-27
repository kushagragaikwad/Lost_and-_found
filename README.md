# Findwell — Campus Lost and Found System (v1.0)

**Findwell** is the web-based Lost and Found System for **Medicaps University** (B.Tech CSE, 5th Semester, Section 5J). It enables students, faculty, staff, security personnel, and administrators to report lost or found property, search and filter active records, receive rule-based possible-match suggestions, submit and verify claims, and track physical handovers.

## Features
- **Four-part Scroll-Story Landing Page**: Pixel-icon-to-headline morph, paper-plane flight, 12-item clay-card fan/scatter/pile/wheel choreography, scroll-scrubbed dawn sky video with floating camera zoom, horizontal manifesto, and search footer.
- **Authentication & RBAC**: Registration, login with lockout protection, bcrypt password hashing, HttpOnly JWT cookies, and role separation (`user`, `security`, `admin`).
- **Lost & Found Reporting**: 4-step wizard with campus location suggestions, client-side image compression (<1 MB), private staff-only verification notes, and idempotent submissions.
- **Rule-Based Matching Engine**: Configurable weighted scoring (category, title tokens, description overlap, location, date proximity) that suggests possible matches without deciding ownership.
- **Claim Verification & Handover**: Private claim details, side-by-side staff comparison, approval/rejection notes, printable handover slip, and return notifications.
- **Admin Console**: Overview KPIs and SVG charts, user & role management, report moderation, flag queue, audit log with CSV export, and matching rule settings.

## Tech Stack
- **Frontend**: HTML5, CSS3, Vanilla ES Modules (`public/`).
- **Live Server**: Node.js + Express + `node:sqlite` (`server.ts`, port 3000).
- **Vercel / Python Target**: FastAPI + SQLAlchemy 2.x + PyMySQL (`api/index.py`, `backend/`, `db/schema.sql`, `vercel.json`).

## Local Development
```bash
npm install
npm run dev
# Open http://localhost:3000
```
Or with Python FastAPI:
```bash
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
uvicorn backend.main:app --reload
```

## Database Setup (TiDB Cloud Starter / MySQL)
Findwell supports **SQLite demo mode** automatically when no database variables are set (`/api/health` reports `"sqlite-demo"`), and connects to **TiDB Cloud Starter** (MySQL 8 compatible over TLS) when configured.

1. Copy `.env.example` to `.env` (never commit `.env`).
2. Set either `DATABASE_URL` or the individual `DB_*` variables (placeholders only):
   - `DB_HOST=<gateway01.region.prod.aws.tidbcloud.com>`
   - `DB_PORT=4000`
   - `DB_USER=<cluster_prefix.username>`
   - `DB_PASSWORD=<your_password>` *(sensitive)*
   - `DB_NAME=findwell`
   - `DB_SSL=true`
3. Verify connectivity, schema tables, and row counts locally:
   ```bash
   python3 scripts/db_check.py
   ```
4. **Vercel Environment Variables** (Production & Preview): set `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD` *(sensitive)*, `DB_NAME`, `DB_SSL=true`, `JWT_SECRET` *(sensitive)*, `SEED_DEMO=true`, and `COOKIE_SECURE=true`, then redeploy and check `/api/health`.

## Environment Variables
See `.env.example` for `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`, `DB_SSL`, `DATABASE_URL`, `JWT_SECRET`, `JWT_EXPIRE_MINUTES`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `SEED_DEMO`, `COOKIE_SECURE`, `NOTIF_RETENTION_DAYS`, `MATCH_THRESHOLD`, `LOGIN_MAX_FAILS`, `LOGIN_LOCK_MINUTES`, and `BRAND_NAME`.

## Demo Accounts (Demo Only)
- **Student**: `kushagra@medicaps.ac.in` / `Findwell@123`
- **Security Staff**: `security@medicaps.ac.in` / `Findwell@123`
- **Administrator**: `admin@medicaps.ac.in` / `Findwell@123`

## Team
- **Kushagra Gaikwad** (`EN24CS3010577`) — Backend & System Integration
- **Love Pandey** (`EN24CS3010590`) — Frontend, UI & Documentation
- **Kunal Yadav** (`EN24CS3010576`) — Database, Testing & Documentation
- **Institution**: Medicaps University · B.Tech CSE 5th Semester · Section 5J
