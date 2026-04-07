# Restaurant Table Reservation System (Next.js)

A full-stack reservation system built with Next.js App Router, SQLite, Tailwind CSS, and Paytm.

## Prerequisites

- Node.js `>=22.12.0`
- npm

## Features

- Customer reservation form with automatic table assignment
- Reservation conflict handling by configurable time window
- Paytm security charge flow (order creation, checkout redirect, callback verification)
- Admin authentication with signed HTTP-only cookie sessions
- Admin dashboard with live stats
- Section CRUD, table CRUD, QR generation, reservation status management

## Tech Stack

- Next.js (App Router)
- SQLite via `better-sqlite3`
- Tailwind CSS v4
- Paytm Payment Gateway APIs

## Environment Variables

Create a `.env` file in the project root.

You can copy values from `.env.example` and update secrets for your environment.

Required:

- `PAYTM_MID`
- `PAYTM_MERCHANT_KEY`
- `PAYTM_WEBSITE`
- `PAYTM_CALLBACK_URL`

Optional:

- `SESSION_SECRET`
- `ADMIN_EMAIL`
- `ADMIN_PASSWORD`
- `RESERVATION_CONFLICT_WINDOW_MINUTES`

## Local Development

1. Install dependencies:
	`npm install`

2. Start the dev server on port `3000`:
	`npm run dev`

3. Open:
	`http://localhost:3000`

## Production Run

1. Build the app:
	`npm run build`

2. Start the production server:
	`npm start`

## Scripts

- `npm run dev` - start development server on port `3000`
- `npm run build` - create production build
- `npm start` - start production server from build output

## Main Routes

- `/` - landing page
- `/reserve` - customer reservation + payment
- `/reserve/confirmation` - payment confirmation page
- `/admin/login` - admin login
- `/admin/dashboard` - admin dashboard
- `/admin/sections` - section management
- `/admin/tables` - table management
- `/admin/reservations` - reservation management

## API Routes

- `/api/auth`
- `/api/sections`
- `/api/tables`
- `/api/reservations`
- `/api/payments/paytm/create-order`
- `/api/payments/paytm/callback`

## Troubleshooting

### Styles or JS chunks not loading (404 under `/_next/static/...`)

1. Stop all running Node/Next servers.
2. Start only one server mode at a time:
	- Dev: `npm run dev`
	- Prod: `npm run build` then `npm start`
3. Hard refresh the browser (`Ctrl+F5`) to clear stale chunk references.

### Port 3000 is already in use

If `npm run dev` fails because port `3000` is occupied, stop the existing process using that port, then run `npm run dev` again.

### `npm start` fails with "Could not find a production build"

Run `npm run build` first, then run `npm start`.
