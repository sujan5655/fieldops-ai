# FieldOps AI

**One platform. Every field operation. Smarter decisions.**

FieldOps AI is a multi-tenant field service management (FSM) SaaS for HVAC, electrical, plumbing, appliance and equipment service businesses. It replaces phone calls, WhatsApp threads, spreadsheets and paper job cards with one workflow, from the customer's first request to a paid invoice, and puts AI inside that workflow.

```
Customer request ─► AI triage ─► Work order ─► Smart assignment ─► Field work ─► Customer approval ─► Invoice ─► Khalti / eSewa / Stripe ─► Analytics
```

---

## What's included

| Module | Highlights |
|---|---|
| **Auth & tenancy** | JWT access tokens + rotating refresh tokens with reuse detection, email verification, organizations, invitations, role-based access (Owner, Admin, Dispatcher, Technician, Accountant), Super Admin console |
| **Customers** | Homes & businesses, site notes, GPS location, service history, invoices, quotes, contact log, lifetime value and balance |
| **Service requests** | Public request form per company (`/request/:slug`) with photo upload, phone/WhatsApp/walk-in logging, automatic AI triage, one-click conversion to a work order |
| **Work orders** | Full lifecycle (Pending → Scheduled → En route → In progress → On hold → Completed → Approved / Cancelled) with enforced transitions, checklist, notes (internal or customer-visible), before/after photos, live timer, parts used (deducted from stock), activity history |
| **Dispatch board** | Technician × hour timeline, drag-and-drop booking from the backlog, live "now" line, overlapping jobs stacked in lanes |
| **Technician app** | "My day" view built for phones: next job, directions, call customer, availability, start/complete job |
| **Customer portal** | Tracking page (`/track/:code`) with timeline, photos, work summary, sign-off with rating, invoice payment |
| **Quotations** | Line-item editor, AI estimate, draft → sent → approved → converted to invoice, printable |
| **Invoices & payments** | Built automatically from time and parts (or an approved quote), 13% VAT, overdue tracking, payment links, manual payments with receipts, printable tax invoice |
| **Payment gateways** | Khalti ePayment v2, eSewa ePay v2 (HMAC-signed, sandbox works out of the box), Stripe Checkout, plus a demo checkout for local testing |
| **Inventory** | Items, reorder levels, receive stock, adjustments, full stock ledger, low-stock alerts |
| **Analytics & reports** | Dashboard KPIs, month-to-date vs same day last month, revenue chart (collected vs invoiced), service mix, technician leaderboard, activity feed |

### AI capabilities

Every AI feature has two engines. With an API key it uses an LLM (Anthropic or any OpenAI-compatible endpoint), grounded in your live data. Without one, a deterministic rules engine produces useful results, so the product works offline and in development.

| Feature | What it does |
|---|---|
| **AI Service Assistant** | Classifies each request (service type, priority, confidence), writes a dispatcher summary, flags safety issues (sparks, gas, flooding), suggests a checklist and questions for the customer |
| **Smart Job Assignment** | Scores technicians on skills, availability, workload that day, time clashes, distance from base (haversine), similar past jobs and ratings, and shows the reasons |
| **AI Work Order Assistant** | Writes the technician brief from the job and the customer's service history; writes the completion summary used on the invoice and tracking page |
| **AI Quotation Assistant** | Prices labour and parts from your own invoice history for similar jobs (falls back to a rate card) and gives a price range |
| **AI Business Analyst** | Chat that answers questions about revenue, receivables, technicians, customers, service lines and stock |
| **Predictive Maintenance** | Finds customers due for preventive service (by category interval) and sites with repeat breakdowns |
| **Operational insights** | Unassigned urgent jobs, stale requests, overdue money, low stock, technician overload, demand surges, month pace |

---

## Tech stack

| Layer | Technology |
|---|---|
| Frontend | Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS 4, Redux Toolkit + RTK Query, Recharts, lucide icons |
| Backend | Node.js, Express 5, TypeScript, Zod |
| Database | PostgreSQL 16 with Prisma 6 (Rust-free client with the `pg` driver adapter) |
| Auth | JWT + httpOnly rotating refresh cookie, Argon2 password hashing |
| Infrastructure | Docker Compose (PostgreSQL) |

The web app proxies `/api` and `/uploads` to the API (see `apps/web/next.config.ts`), so the refresh cookie stays first-party.

---

## Getting started

### 1. Requirements
- Node.js 20+ and pnpm 10 (`corepack enable`)
- Docker Desktop (for PostgreSQL), or a local PostgreSQL 16

### 2. Install
```bash
pnpm install          # also runs `prisma generate` for the API
```

### 3. Database
```bash
docker compose up -d                 # PostgreSQL on localhost:5440
cp apps/api/.env.example apps/api/.env   # skip if you already have one; set DATABASE_URL & JWT secret
pnpm db:deploy                       # apply migrations
pnpm db:seed                         # optional: demo company with 6 months of data
```

### 4. Run
```bash
pnpm dev              # API on :5000 and web on :3000
```
Open http://localhost:3000.

### Demo accounts (after seeding)
Password for all: **`FieldOps@2026`**

| Email | Role | What to try |
|---|---|---|
| `owner@demo.fieldops.ai` | Owner | Dashboard, AI analyst, reports, team |
| `dispatch@demo.fieldops.ai` | Dispatcher | Review requests, convert to jobs, drag jobs on the dispatch board |
| `tech@demo.fieldops.ai` | Technician | "My day" on a phone-sized window, start/complete a job, add photos and parts |
| `accounts@demo.fieldops.ai` | Accountant | Issue invoices, record payments, share payment links |
| `superadmin@demo.fieldops.ai` | Super Admin | `/admin` platform console |

Customer portal: http://localhost:3000/request/himalayan-cooling

> In development, verification and invitation links are printed in the API console and shown in the UI, because no email provider is configured.

---

## Configuration

See `apps/api/.env.example` for every variable.

- **AI**: set `ANTHROPIC_API_KEY` (or `AI_PROVIDER=openai` + `OPENAI_API_KEY`). Leave it empty to use the rules engine.
- **eSewa**: works in sandbox with the default test credentials. Set your merchant `ESEWA_PRODUCT_CODE`/`ESEWA_SECRET_KEY` and the production URLs for live payments.
- **Khalti**: set `KHALTI_SECRET_KEY` from the Khalti merchant dashboard (`KHALTI_BASE_URL=https://khalti.com/api/v2` for live).
- **Stripe**: set `STRIPE_SECRET_KEY`.
- `PAYMENTS_DEMO=true` enables a simulated checkout for any gateway without keys. It is ignored when `NODE_ENV=production`.

---

## Project structure

```
apps/
  api/
    prisma/            schema, migrations, seed
    src/
      lib/             errors, validation, money, numbering, geo, uploads, activity log
      middleware/      auth (JWT), org context + RBAC, error handler
      modules/
        auth, email-verification, organizations, invitations, members   (identity & tenancy)
        customers, service-requests, work-orders, technicians, inventory
        billing/       quotations, invoices, payments, gateways (Khalti, eSewa, Stripe)
        ai/            llm client, domain knowledge, AI services
        analytics, settings, public (customer portal), admin
  web/
    src/
      app/             landing, auth, /app/* dashboard pages, /request, /track, /invoice, /admin
      components/ui    design-system primitives
      components/app   shell, timeline, pickers, billing documents, charts, insights
      lib/             RTK Query API, auth slice, session, formatting, types
```

### API overview
All tenant data lives under `/api/orgs/:orgId/…`. The `orgContext` middleware resolves the caller's membership, and every query is scoped to `organizationId`.

| Area | Endpoints |
|---|---|
| Customers | `GET/POST /customers`, `GET/PATCH/DELETE /customers/:id`, `POST /customers/:id/communications` |
| Requests | `GET/POST /service-requests`, `GET/PATCH /service-requests/:id`, `POST /:id/analyze`, `POST /:id/convert` |
| Work orders | `GET/POST /work-orders`, `GET /work-orders/board/schedule`, `GET/PATCH/DELETE /:id`, `POST /:id/assign`, `POST /:id/status`, notes, checklist, `time/start`, `time/stop`, photos, materials |
| Technicians | `GET /technicians`, `GET /:id`, `PUT /:id/profile`, `PATCH /:id/availability` |
| Inventory | `GET/POST /inventory/items`, `PATCH/DELETE /items/:id`, `POST /items/:id/adjust`, `GET /inventory/transactions` |
| Billing | `/quotations` (CRUD, `status`, `convert`), `/invoices` (CRUD, `from-work-order/:id`, `issue`, `void`, `payments`), `/payments` |
| AI | `POST /ai/classify`, `/ai/recommend-technicians`, `/ai/work-orders/:id/instructions`, `/ai/work-orders/:id/summary`, `/ai/estimate`, `/ai/analyst`, `GET /ai/insights`, `/ai/predictive-maintenance` |
| Analytics | `GET /analytics/dashboard`, `/analytics/revenue`, `/analytics/technicians` |
| Public | `/api/public/orgs/:slug/requests`, `/track/:code`, `/track/:code/approve`, `/invoices/:token`, `/invoices/:token/pay`, gateway callbacks |
| Admin | `/api/admin/overview`, `/api/admin/organizations` |

---

## Roadmap ideas
- Email/SMS delivery (Sparrow SMS, Resend) for verification, invites, booking confirmations and payment links
- Background jobs with Redis + BullMQ for reminders, overdue chasing and nightly insights
- Recurring maintenance contracts (AMC) that generate jobs on a schedule
- Offline-capable technician PWA with push notifications
- Map view of jobs and live technician location

## License
MIT
