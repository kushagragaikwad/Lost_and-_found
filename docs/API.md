# Findwell REST API Reference

Base prefix: `/api`. All payloads use JSON (`application/json`) except image uploads (`multipart/form-data`). Error responses follow `{ "error": { "code": "...", "message": "...", "fields": {} } }`.

## Authentication
- `POST /api/auth/register` — Register a new `user` account (`name`, `email`, `password`, optional `phone`, `department`).
- `POST /api/auth/login` — Sign in (`email`, `password`, `remember_me`). Sets HttpOnly session cookie and returns `{ user, token }`.
- `POST /api/auth/logout` — Clear session cookie.
- `GET /api/auth/me` — Return `{ authenticated, user }`.
- `PATCH /api/auth/profile` — Update own `name`, `phone`, `department`.
- `POST /api/auth/change-password` — Change own password (`current_password`, `new_password`).

## Items & Search
- `POST /api/items` — Create `lost` or `found` report (supports `Idempotency-Key` header). Runs rule-based matching automatically.
- `GET /api/items/mine` — List signed-in user's active reports.
- `GET /api/items/:id` — Item details + similar items (`hidden_details` stripped for non-staff/non-owner).
- `PATCH /api/items/:id` — Edit own active/matched report.
- `DELETE /api/items/:id` — Soft-delete own active/matched report.
- `POST /api/items/:id/image` — Upload JPEG/PNG/WebP image (max 1 MB, validated via magic bytes).
- `GET /api/items/:id/image` — Serve stored item image.
- `POST /api/items/:id/flag` — Flag listing for moderator review.
- `GET /api/search` — Search active/matched/claimed/returned items with `q`, `type`, `category`, `location`, `date_from`, `date_to`, `status`, `sort`, `page`, `page_size`.

## Matching & Claims
- `GET /api/items/:id/matches` — View rule-based possible matches (owner or staff).
- `POST /api/matches/:id/dismiss` — Dismiss a match suggestion.
- `POST /api/claims` — Submit a claim with `identifying_info` (>= 20 chars).
- `GET /api/claims/mine` — List claimant's claims.
- `GET /api/claims/:id` — Private claim details (claimant or staff).
- `POST /api/claims/:id/cancel` — Cancel a pending claim.
- `GET /api/staff/claims` — Staff (`security`/`admin`) verification queue.
- `POST /api/claims/:id/approve` — Staff approve claim.
- `POST /api/claims/:id/reject` — Staff reject claim with required note.
- `POST /api/claims/:id/return` — Staff record physical handover and mark item returned.

## Notifications & Admin
- `GET /api/notifications`, `GET /api/notifications/unread-count`, `POST /api/notifications/:id/read`, `POST /api/notifications/read-all`.
- `GET /api/admin/stats`, `GET/POST/PATCH /api/admin/users`, `POST /api/admin/users/:id/reset-password`, `GET /api/admin/items`, `POST /api/admin/items/:id/moderate`, `GET /api/admin/flags`, `POST /api/admin/flags/:id/resolve`, `GET /api/admin/audit` (`?format=csv`), `GET/PUT /api/admin/settings`, `GET /api/admin/export`, `POST /api/admin/demo/reset`.
