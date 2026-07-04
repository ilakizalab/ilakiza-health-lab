# Welcome to Your Miaoda Project
Miaoda Application Link URL
    URL:https://medo.dev/projects/app-c3dvfaf4775t

# ILAKIZA HEALTH DIAGNOSTIC LABORATORY SYSTEM

A full-featured **Laboratory Information Management System (LIMS)** built with React + TypeScript + Supabase.

---

## Table of Contents

1. [Overview](#overview)
2. [Features](#features)
3. [Tech Stack](#tech-stack)
4. [Prerequisites](#prerequisites)
5. [Getting Started](#getting-started)
6. [Environment Variables](#environment-variables)
7. [Supabase Setup](#supabase-setup)
8. [Running Locally](#running-locally)
9. [Building for Production](#building-for-production)
10. [Deploying](#deploying)
11. [Edge Functions](#edge-functions)
12. [Role & Permission System](#role--permission-system)
13. [Project Structure](#project-structure)
14. [Multi-Branch Support](#multi-branch-support)
15. [Financial Engine](#financial-engine)
16. [Offline / PWA Support](#offline--pwa-support)

---

## Overview

ILAKIZA HEALTH DIAGNOSTIC LABORATORY SYSTEM is a production-ready LIMS designed for Tanzanian clinical laboratories. It covers the complete lab workflow: patient registration → test ordering → result entry → billing → financial reporting, with multi-branch support and offline capability.

**WE CARE ABOUT YOUR HEALTH**

---

## Features

| Module | Description |
|---|---|
| Patient Registration | Auto-generated Patient IDs, age calculation, demographics |
| Test Ordering | Multi-test bills with price catalog |
| Results Entry | Per-test result values + reference ranges |
| Billing | Paid/Pending/Cancelled bills, receipt printing |
| Drug Dispensing | Pharmacy / drug sales with inventory deduction |
| Treatment Payments | Clinic consultations, injection monitoring |
| Other Payments | Miscellaneous income (walk-in services) |
| Expenses | Category-based expense tracking |
| Financial Reports | Daily Revenue Report, Monthly P&L, Revenue Audit |
| Dashboard | 6 KPI cards + Daily Revenue Report with Print/PDF/Excel export |
| Inventory | Stock management, low-stock alerts, consumption rules |
| Notifications | SMS (Beem Africa), WhatsApp, in-app notification center |
| Backup | Google Drive + email backup, scheduled auto-backup |
| Multi-Branch | Branch-isolated data, branch admin role |
| User Management | Admin / Technician / Receptionist / Viewer / Branch Admin |
| Offline / PWA | IndexedDB cache, service worker, install prompt |
| Lab Settings | Logo, name, motto, contact per branch |
| Analytics | 7-day trend charts, 12-month overview, yearly P&L |

---

## Tech Stack

| Layer | Technology |
|---|---|
| Frontend | React 18, TypeScript, Vite (rolldown-vite) |
| UI | shadcn/ui, Tailwind CSS v3, Radix UI primitives |
| Routing | React Router v7 |
| State | React Context + Hooks |
| Backend | Supabase (PostgreSQL + Auth + Storage + Edge Functions) |
| PDF Export | jsPDF + jspdf-autotable |
| Excel Export | xlsx (SheetJS) |
| Charts | Recharts |
| Offline DB | Dexie (IndexedDB) |
| SMS | Beem Africa API (via Edge Function) |
| Backup | Google Drive OAuth2, SMTP email (via Edge Functions) |
| Linting | Biome |

---

## Prerequisites

- **Node.js** >= 18.x
- **pnpm** >= 8.x  (`npm install -g pnpm`)
- **Supabase CLI** >= 1.170.x  (`npm install -g supabase`)
- A **Supabase project** (free tier works — https://supabase.com)
- (Optional) Beem Africa account for SMS/WhatsApp
- (Optional) Google Cloud project with Drive API enabled for backups

---

## Getting Started

```bash
# 1. Extract / clone the project
cd ilakiza-health-lab

# 2. Install dependencies
pnpm install

# 3. Copy and fill environment variables
cp .env.example .env
# Open .env and paste your Supabase URL and anon key

# 4. Apply database migrations (see Supabase Setup)

# 5. Start dev server
pnpm dev
# App runs at http://localhost:5173
```

---

## Environment Variables

Copy `.env.example` to `.env`:

```env
# Required — Supabase project Settings > API
VITE_SUPABASE_URL=https://<your-project-ref>.supabase.co
VITE_SUPABASE_ANON_KEY=<your-anon-key>

VITE_APP_ID=ilakiza-health-lab
```

> **Never commit `.env` to version control.** It is already in `.gitignore`.

### Edge Function Secrets

Set these in **Supabase Dashboard → Settings → Edge Functions → Secrets**
or via CLI: `supabase secrets set KEY=value`

| Secret | Required | Purpose |
|---|---|---|
| `BEEM_API_KEY` | SMS/WhatsApp | Beem Africa API key |
| `BEEM_SECRET_KEY` | SMS/WhatsApp | Beem Africa secret |
| `BEEM_SENDER_ID` | SMS/WhatsApp | Beem sender ID |
| `GOOGLE_CLIENT_ID` | Drive backup | Google OAuth2 client ID |
| `GOOGLE_CLIENT_SECRET` | Drive backup | Google OAuth2 secret |
| `SMTP_HOST` | Email backup | SMTP server |
| `SMTP_PORT` | Email backup | SMTP port (e.g. 587) |
| `SMTP_USER` | Email backup | SMTP username |
| `SMTP_PASS` | Email backup | SMTP password |
| `SMTP_FROM` | Email backup | Sender address |

---

## Supabase Setup

### 1. Create a project

Go to https://supabase.com → New Project. Note the **Project URL** and **anon key**.

### 2. Apply migrations via CLI

```bash
supabase login
supabase link --project-ref <your-project-ref>
supabase db push
```

This runs all 41 migration files in `supabase/migrations/` in order.

### 3. Or apply migrations manually

Open your Supabase SQL Editor. Paste and run each file from
`supabase/migrations/` in numeric order (00001_initial_schema.sql → 00041_…).

### 4. Disable email/phone confirmations

In Supabase Dashboard → **Authentication → Settings**:
- Email confirmations: **OFF**
- Phone confirmations: **OFF**

### 5. Create the first Super Admin

In the Supabase Dashboard → **Authentication → Users** → Add User (or Invite).
Then run in SQL Editor:

```sql
SELECT admin_confirm_and_set_role(
  '<paste-user-uuid-here>',
  'admin'::user_role,
  'Super Admin'
);
```

You can then promote them to `super_admin` in the User Management page.

### 6. Deploy Edge Functions

```bash
for fn in send-sms send-whatsapp beem-balance \
           google-drive-auth google-drive-backup google-drive-import \
           scheduled-auto-backup send-backup-email; do
  supabase functions deploy $fn
done
```

---

## Running Locally

```bash
pnpm dev
```

Hot reload is enabled. The Supabase backend runs remotely (cloud project).

---

## Building for Production

```bash
pnpm build
# Static output in dist/
```

---

## Deploying

### Vercel / Netlify / Cloudflare Pages

| Setting | Value |
|---|---|
| Build command | `pnpm build` |
| Output directory | `dist` |
| Environment variables | `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` |

### Nginx (self-hosted)

```nginx
server {
    listen 80;
    root /var/www/ilakiza-lab/dist;
    index index.html;
    location / { try_files $uri $uri/ /index.html; }
}
```

### Docker

```dockerfile
FROM node:20-alpine AS build
WORKDIR /app
COPY . .
RUN npm install -g pnpm && pnpm install && pnpm build

FROM nginx:alpine
COPY --from=build /app/dist /usr/share/nginx/html
```

---

## Edge Functions

All functions live in `supabase/functions/` and run on Deno.

| Function | Description |
|---|---|
| `send-sms` | Send SMS via Beem Africa; logs to `patient_notifications` |
| `send-whatsapp` | Send WhatsApp via Beem Africa |
| `beem-balance` | Query remaining Beem Africa SMS credit |
| `google-drive-auth` | OAuth2 authorization flow for Google Drive |
| `google-drive-backup` | Upload backup JSON to Google Drive |
| `google-drive-import` | Download and restore a backup from Drive |
| `scheduled-auto-backup` | Supabase Cron — automated scheduled backup |
| `send-backup-email` | Email a backup file via SMTP |

Shared CORS headers: `supabase/functions/_shared/cors.ts`

---

## Role & Permission System

Defined in `src/lib/permissions.ts`:

| Role | Description |
|---|---|
| `super_admin` | Full access to all branches and settings |
| `admin` | Full access within assigned branch |
| `branch_admin` | Manage their own branch |
| `technician` | Results entry, patient management |
| `receptionist` | Registration, billing, dispensing |
| `viewer` | Read-only |

Permission helpers: `canViewFinancials()`, `canManageUsers()`, `canManageInventory()`, etc.

---

## Project Structure

```
ilakiza-health-lab/
├── public/                    # Static assets
│   ├── favicon.png
│   ├── manifest.json          # PWA manifest
│   ├── sw.js                  # Service Worker
│   └── offline.html
├── src/
│   ├── components/
│   │   ├── common/            # RouteGuard, PageHeader, SignatureManager, …
│   │   ├── layouts/           # MainLayout (sidebar + nav)
│   │   ├── payments/          # Payment-specific UI components
│   │   └── ui/                # shadcn/ui primitives (DO NOT EDIT)
│   ├── contexts/              # Auth, Branch, LabSettings, Financial, Offline …
│   ├── db/supabase.ts         # Supabase client singleton
│   ├── hooks/                 # useInventoryAlerts, usePendingResults, …
│   ├── lib/
│   │   ├── financialEngine.ts # Revenue calculation engine (Africa/Dar_es_Salaam)
│   │   ├── permissions.ts     # RBAC helpers
│   │   ├── labConfig.ts       # Lab branding constants
│   │   └── …
│   ├── pages/                 # One file per route
│   ├── routes.tsx             # React Router route config
│   ├── App.tsx                # Root + providers
│   └── index.css              # Tailwind + CSS custom properties
├── supabase/
│   ├── config.toml
│   ├── functions/             # Deno Edge Functions
│   ├── migrations/            # 41 ordered SQL migration files
│   └── secrets/required.json
├── docs/prd.md
├── .env.example
├── SCHEMA.md                  # Full DB schema reference
├── MIGRATIONS.md              # Migration history
├── package.json
└── README.md
```

---

## Multi-Branch Support

- Every data table has a `branch_id uuid` column.
- **Super Admin / Admin**: can switch between branches via the Branch Selector.
- **Branch Admin**: sees only their branch.
- A default **MAIN** branch is created by migration `00027`.
- All financial queries respect `branch_id` when a branch is active.

---

## Financial Engine

**`src/lib/financialEngine.ts`** is the **only** place revenue is calculated.
All pages (Dashboard, Monthly Financial, Revenue Audit, Analytics) call this module.

### Three revenue sources

| Source | Table | Key column |
|---|---|---|
| Lab Test Bills | `bills` | `total_amount` (where `payment_status = 'paid'`) |
| Treatment / Dispensing | `treatment_payments` | `amount_paid` (where `> 0`) |
| Other Payments | `other_payments` | `amount` |

**Total Revenue = Lab Bills + Treatment Payments + Other Payments**

### Timezone — Africa/Dar_es_Salaam (UTC+3, no DST)

| Helper | Returns |
|---|---|
| `today()` | Tanzania local date `YYYY-MM-DD` |
| `yesterday()` | Tanzania yesterday `YYYY-MM-DD` |
| `tzDayStart(d)` | `d + T00:00:00+03:00` for timestamptz boundaries |
| `tzDayEnd(d)` | `d + T23:59:59+03:00` for timestamptz boundaries |
| `tzLocalDate(ts)` | Convert a timestamptz to Tanzania local date string |

> **Important**: The `bills.created_at` column is `timestamptz`.
> Always use `tzDayStart` / `tzDayEnd` so PostgreSQL applies the correct UTC+3 boundary.
> Using bare `T00:00:00` without offset shifts boundaries by 3 hours and produces wrong daily totals.

---

## Offline / PWA Support

- **Service Worker** (`public/sw.js`) caches the app shell.
- **Dexie** (IndexedDB) stores patients + test orders locally for offline access.
- **`offline_sync_logs`** table tracks pending writes for sync.
- **`OfflineBanner`** notifies staff when connectivity is lost.
- App is installable on Android/iOS via `PWAInstallButton`.

---

## License

Proprietary — ILAKIZA HEALTH DIAGNOSTIC LABORATORY. All rights reserved.
