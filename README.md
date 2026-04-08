# Restaurant Reservation Platform

A modern full-stack restaurant reservation app built with Next.js App Router, MongoDB, Razorpay checkout, and realtime UI updates.

## Highlights

- Live table-seat map with availability checks by date, time, section, and guest count
- Smart reservation handling with conflict-window logic to prevent overlapping bookings
- Razorpay security charge flow with server-side signature verification
- Admin authentication using signed, HTTP-only session cookies
- Admin modules for sections, tables, and reservation status management
- Realtime refresh events using Socket.IO + custom Node server

## Tech Stack

- Next.js 15 (App Router)
- React 19
- TypeScript
- Tailwind CSS 4
- MongoDB + Mongoose
- Socket.IO
- Razorpay

## Architecture Snapshot

- `server.js` runs a custom Next.js server and attaches Socket.IO
- `src/app` contains App Router pages and API routes
- `src/lib` contains database access, auth, reservation logic, and websocket emitters
- All business writes (sections/tables/reservations/payment verification) can trigger realtime update events

## Quick Start

### Prerequisites

- Node.js `>=22.12.0`
- npm
- A MongoDB database URI
- Razorpay test/live keys

### 1) Install dependencies

```bash
npm install
```

### 2) Configure environment variables

Copy env template:

```bash
cp .env.example .env
```

PowerShell alternative:

```powershell
Copy-Item .env.example .env
```

Then update `.env` with the keys listed below, especially `MONGODB_URI`, `RAZORPAY_KEY_ID`, and `RAZORPAY_KEY_SECRET`.

### 3) Run in development

```bash
npm run dev
```

Open `http://localhost:3000`.

### 4) Build and run production mode

```bash
npm run build
npm start
```

## Environment Variables

| Variable | Required | Description |
| --- | --- | --- |
| `MONGODB_URI` | Yes | MongoDB connection string |
| `MONGODB_DB_NAME` | No | Database name (default: `restaurant_reservation`) |
| `SESSION_SECRET` | Yes (recommended) | Secret used to sign admin session tokens |
| `ADMIN_EMAIL` | No | Seed admin email if no admin exists |
| `ADMIN_PASSWORD` | No | Seed admin password if no admin exists |
| `RESERVATION_CONFLICT_WINDOW_MINUTES` | No | Reservation conflict window (default: `120`) |
| `RAZORPAY_KEY_ID` | Yes | Razorpay public key used to initialize checkout |
| `RAZORPAY_KEY_SECRET` | Yes | Razorpay secret used for order creation and signature verification |
| `PORT` | No | Server port (default: `3000`) |

Current template file: `.env.example`

## NPM Scripts

| Script | What it does |
| --- | --- |
| `npm run dev` | Starts custom Node server (`server.js`) in dev mode |
| `npm run build` | Creates production build with Next.js |
| `npm start` | Starts custom Node server in production mode |

## Main Routes

| Route | Purpose |
| --- | --- |
| `/` | Landing page |
| `/reserve` | Customer reservation with live seat map and payment |
| `/reserve/confirmation` | Reservation confirmation page |
| `/admin/login` | Admin sign-in |
| `/admin/dashboard` | Reservation + operational summary |
| `/admin/sections` | Section CRUD |
| `/admin/tables` | Table CRUD + layout coordinates |
| `/admin/reservations` | Reservation list and status updates |

## API Overview

| Endpoint | Methods | Notes |
| --- | --- | --- |
| `/api/auth` | `GET`, `POST` | Session check, login, and logout (`action: "logout"`) |
| `/api/sections` | `GET`, `POST`, `PUT`, `DELETE` | Admin-only section management |
| `/api/tables` | `GET`, `POST`, `PUT`, `DELETE` | Admin-only table management |
| `/api/tables/availability` | `GET` | Public seat map availability by date/time/guests/section |
| `/api/reservations` | `GET`, `POST`, `PUT` | Public create + admin listing/status updates |
| `/api/payments/razorpay/create-order` | `POST` | Creates Razorpay order for a reservation |
| `/api/payments/razorpay/verify` | `POST` | Verifies payment signature and confirms reservation |

## Realtime Behavior

- App emits `system_update` events over Socket.IO after relevant writes.
- Admin pages and reserve seat map listen for updates and refresh accordingly.
- This is powered by `server.js` + `src/lib/socketClient.js`.

## Troubleshooting

### 1) `Please define the MONGODB_URI environment variable inside .env`

Add `MONGODB_URI` to `.env`, then restart the server.

### 2) Razorpay endpoints return credential errors

Set both `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET` in `.env`.

### 3) Static assets or JS chunks fail to load

1. Stop all running app instances.
2. Start one mode only (`npm run dev` or `npm run build` then `npm start`).
3. Hard refresh browser (`Ctrl+F5`).

### 4) `npm start` fails due to missing build

Run `npm run build` first.

## Notes

- Payments currently use a fixed security charge amount in `create-order` route (`5000` paise = Rs. 50).
- Seed admin defaults are controlled by `ADMIN_EMAIL` and `ADMIN_PASSWORD`.
