# Architecture & Design Decisions

1. **Dual Runtime Parity (Express + SQLite live preview / FastAPI + MySQL + Vercel repository)**:
   - The AI Studio runtime runs Node.js v22 + Vite on port 3000 without Python FastAPI installed, so `server.ts` implements the complete `/api/*` contract, rule-based matching, bcrypt hashing, JWT cookies, security headers, and `node:sqlite` persistence for immediate full-stack execution.
   - All FastAPI (`api/index.py`, `backend/*`), MySQL (`db/schema.sql`, `db/seed.sql`), and Vercel (`vercel.json`, `requirements.txt`) files are shipped in the repository with matching endpoints and schemas.
2. **SRS TBD Defaults**:
   - `TBD-01 / TBD-02`: Hosted via Vercel (`vercel.json`) or Node server on port 3000.
   - `TBD-03`: MySQL 8 InnoDB `utf8mb4` schema with nightly backups recommended in production.
   - `TBD-04`: JWT session lifetime defaults to 480 minutes (8 hours), extendable to 7 days with "Remember me"; account lockout after 5 consecutive failed logins for 15 minutes; admin password reset issues a one-time temporary password.
   - `TBD-05`: Website notifications retained for 90 days (`NOTIF_RETENTION_DAYS=90`), pruned opportunistically when an admin opens the dashboard.
   - `TBD-06 / TBD-07`: Online user guide shipped in `docs/USER_GUIDE.md` and accessible in-app; v1.0 baseline complete.
3. **Roles (REQ-SEC-06)**:
   - Three database roles (`user`, `security`, `admin`): `security` represents authorized institutional verification/handover staff; `admin` holds full system control.
4. **Asset Substitutes (Design Spec Override 2)**:
   - Local `.webp`/`.png` sprite grids and camera/sticker sheets from Flow were not attached; high-fidelity layered clay-style inline SVG illustrations matching the exact `#F1ECEA` / `#C0C9D9` / `#EFCEBE` / `#DDAD95` / `#BAD9E6` palette are rendered cleanly with zero broken images.
   - `hero.mp4`, `hero-scrub.mp4`, `poster-start.jpg`, and `poster-end.jpg` are copied directly to `public/media/`.
5. **Landing Page Font & Visual Tokens**:
   - Uses Plus Jakarta Sans + JetBrains Mono (woff2 from Google Fonts with system sans-serif fallback) and exact colour tokens with a solid black (`#0A0B0F`) header and white navigation text.
6. **Iframe Cookie Compatibility**:
   - Auth cookies set `HttpOnly`, `SameSite=None; Secure; Partitioned` over HTTPS (e.g., AI Studio iframe / Vercel) and `SameSite=Lax` on plain HTTP localhost, paired with CSRF origin/header verification.
7. **GitHub & Vercel CLI**:
   - Neither `gh` nor `vercel` CLI nor external credentials are configured in this sandbox; all Git commits, deployment configs, `scripts/smoke.sh`, and documentation are generated cleanly in-repo ready to push/deploy.
8. **Local Python & Windows Compatibility Fixes**:
   - Used `tempfile.gettempdir()` for SQLite demo fallback (`backend/db.py`), coerced JWT `sub` to `str` for PyJWT 2.10 (`backend/security.py`), added local `public/` static/clean-URL serving when `VERCEL` env is unset (`backend/main.py`), and excluded `*.sqlite*`/`.vercel/` in `.gitignore`.
