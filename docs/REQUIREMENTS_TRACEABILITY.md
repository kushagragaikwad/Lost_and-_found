# Requirements Traceability Matrix — Findwell v1.0

| ID | Requirement Summary | Backend Endpoint / Module | UI Screen | Verification | Status |
|---|---|---|---|---|---|
| REQ-AUTH-01 | Register with email and password | `POST /api/auth/register` | `register.html` | `smoke.sh` / live register | Done |
| REQ-AUTH-02 | Validate required registration fields | `server/routes.ts` / `backend/main.py` | `register.html` inline errors | Unit & live validation | Done |
| REQ-AUTH-03 | Block duplicate email accounts | `POST /api/auth/register` (409) | `register.html` | `test_smoke.py` | Done |
| REQ-AUTH-04 | Authenticate with email & password | `POST /api/auth/login` | `login.html` | `smoke.sh` | Done |
| REQ-AUTH-05 | Role-based authorization (`user`, `security`, `admin`) | `requireRole` in `server/security.ts` | Sidebar & route guards in `router.js` | `smoke.sh` (403 check) | Done |
| REQ-AUTH-06 | Deny protected routes when unauthenticated | `requireAuth` (401) | Redirect to `/login?next=` | `router.js` | Done |
| REQ-LOST-01..06 | Create/edit/delete lost reports with categories & optional image | `POST/PATCH/DELETE /api/items`, `POST /api/items/:id/image` | `#/report/lost`, `#/mine`, `#/item/:id` | Live API + UI | Done |
| REQ-FOUND-01..05 | Create/edit/delete found reports & staff review | `POST/PATCH/DELETE /api/items`, `GET /api/staff/claims` | `#/report/found`, `#/staff/claims` | Live API + UI | Done |
| REQ-SEARCH-01..05 | Keyword search, category/location/date filters, empty state | `GET /api/search` | `#/search` & landing footer | `smoke.sh` | Done |
| REQ-MATCH-01..05 | Rule-based matching (no AI/image matching, suggestions only) | `server/matching.ts`, `GET /api/items/:id/matches` | `#/dashboard`, `#/item/:id` | Live matching on seed & create | Done |
| REQ-CLAIM-01..07 | Claim submission, staff approve/reject, handover & return | `POST /api/claims`, `/approve`, `/reject`, `/return` | `#/item/:id`, `#/claims`, `#/staff/claims` | Live workflow | Done |
| REQ-NOTIF-01..05 | In-system notifications for matches, decisions, returns | `GET /api/notifications`, `/read`, `/read-all` | Bell dropdown & `#/notifications` | 20s polling | Done |
| REQ-ADMIN-01..07 | Admin dashboard, users, moderation, verification, audit log | `/api/admin/*` | `#/admin` | Live admin tabs | Done |
| REQ-PERF-01..04 | <3s response times, indexed queries | SQLite & MySQL indexes (`db/schema.sql`) | All views | `smoke.sh` | Done |
| REQ-SAFE-01..04 | No auto ownership, hidden details private, soft delete | `server/routes.ts` | Disclaimers & role views | Live check | Done |
| REQ-SEC-01..08 | bcrypt cost 12, JWT cookies, CSRF, headers, audit logs | `server/security.ts` | Auth & admin audit | Verified | Done |
