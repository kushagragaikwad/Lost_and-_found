# Findwell System Architecture

## High-Level Flow
```
User Browser (public/index.html, login.html, register.html, app.html)
      │  HTTPS / JSON + HttpOnly Cookie
      ▼
Application Server (server.ts Express on Node / api/index.py FastAPI on Vercel)
      ├── Authentication & RBAC (bcrypt + JWT + CSRF + rate limits)
      ├── Rule-Based Matching Engine (category + title + description + location + date)
      ├── Claims & Verification Workflow (pending -> approved -> returned)
      ├── Website Notifications (20s polling)
      └── Audit Log & Administration
      │
      ▼
Database Layer (MySQL 8 InnoDB via DATABASE_URL, or SQLite fallback in demo mode)
```

## Role Separation (REQ-SEC-06)
- **user** (Students / Faculty / Staff): report lost/found items, edit/delete own active reports, search, view own possible matches, submit claims, receive website notifications.
- **security** (Authorized Campus Staff): inspect verification queue, view private `hidden_details`, approve/reject claims, record physical handover & ID check.
- **admin** (System Administrator): full user/role management, moderation, flag resolution, audit logs, CSV exports, and matching rule weights.
