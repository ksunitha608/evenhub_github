# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview
EventHub is a full-stack event ticket booking platform built for QA training/test-automation practice. Users sign up, browse events, book tickets, and manage bookings. Each user operates in an isolated sandbox (own dynamic events/bookings; static seeded events are shared read-only).

## Tech Stack
- **Frontend**: Next.js 14 (App Router), React 18, TypeScript, Tailwind CSS, React Query v5, Axios
- **Backend**: Express 4, Prisma ORM 5, MySQL 8+, express-validator, Swagger (swagger-jsdoc/ui at `/api/docs`)
- **Auth**: JWT (7-day expiry) via `jsonwebtoken`, passwords hashed with `bcryptjs`
- **Testing**: Playwright E2E (Chromium only)

## Commands
```bash
npm run setup        # Install deps in both backend/ and frontend/
npm run dev           # Start backend (3001) + frontend (3000) concurrently
npm run db:push       # Push Prisma schema to DB, non-interactive
npm run migrate       # prisma migrate dev (interactive, creates migration files)
npm run seed           # Seed 10 static events
npm run build          # Build frontend for production
npm run lint            # Lint frontend (next lint)
npm run test             # Run all Playwright tests
npm run test:ui           # Playwright UI mode
npm run test:report        # Open last HTML report
npx playwright test tests/<file>.spec.js --reporter=line   # Run a single test file
```
Backend-only: `cd backend && npx prisma studio` / `npx prisma generate` / `npx prisma format`.

Required env files (not committed): `backend/.env` (`DATABASE_URL`, `PORT`, `CORS_ORIGIN`, `JWT_SECRET`) and `frontend/.env.local` (`NEXT_PUBLIC_API_URL`). See `backend/.env.example` and `frontend/.env.local.example`.

## Architecture
Backend is layered: **Routes → Controllers → Services → Repositories → Prisma/MySQL**. Routes only wire HTTP + Swagger docs; controllers are thin request handlers; services hold business logic, validation, and transactions; repositories are pure Prisma data access. Domain errors (`NotFoundError`, `InsufficientSeatsError`, `ValidationError`, etc. in `backend/src/utils/errors.js`) are thrown from services and mapped to HTTP responses in `middleware/errorHandler.js`. `authMiddleware.js` verifies the JWT and attaches the user to the request; protected routes rely on it rather than re-checking auth in controllers.

Frontend uses the Next.js App Router under `frontend/app/` (routes: `/`, `/login`, `/register`, `/events`, `/events/[id]`, `/bookings`, `/bookings/[id]`, `/admin/events`, `/admin/bookings`). `components/auth/AuthGuard.tsx` + `lib/hooks/useAuth.tsx` gate authenticated pages client-side. Data fetching goes through React Query hooks in `lib/hooks/` (`useEvents`, `useBookings`) backed by API clients in `lib/api/`. Note the frontend `lib/api/` currently has duplicate `.js`/`.ts` client modules for events/bookings side by side — check which one a component actually imports before editing.

Data model (`backend/prisma/schema.prisma`): `User 1—N Event`, `User 1—N Booking`, `Event 1—N Booking`, all cascade-delete from the parent side. `Event.isStatic` marks seeded, immutable, cross-user events (`userId` null); dynamic events belong to a `userId`.

## Key Business Rules
- Max 6 user-created events and max 9 bookings per user; oldest is auto-deleted (FIFO) when a new one would exceed the limit. Static events don't count toward the event limit and can't be edited/deleted.
- Booking reference format `[FIRST_LETTER]-[6_RANDOM_ALPHANUMERIC]`, where the first letter is the **event title's** first character, uppercased (e.g. "Tech Summit" → `T-A3B2C1`).
- Cross-user access to another user's booking returns 403 "Access Denied".
- Seat math: static events use the DB `availableSeats` field directly; dynamic events compute availability as `totalSeats - sum(that user's booking quantities)`.
- Refund eligibility is frontend-only logic (no backend endpoint): quantity = 1 is eligible, quantity > 1 is not, shown after a 4s spinner.

Full details (validation rules, error codes, API request/response shapes, UI `data-testid` selectors, user flows/test data) live in the `evenhub-domain` skill (`.claude/skills/evenhub-domain/`) — read the relevant sub-file (`business-rules.md`, `api-reference.md`, `ui-selectors.md`, `user-flows.md`) rather than assuming.

## Testing Conventions
Full standards are in the `playwright-best-practices` skill — read it before writing or reviewing tests. Highlights:
- Test files: `tests/<feature-name>.spec.js`, self-contained (login → action → assert), no `page.waitForTimeout()`.
- Locator priority: `data-testid` > role > label/placeholder > ID > CSS class.
- Test accounts: `rahulshetty1@gmail.com` / `rahulshetty1@yahoo.com`, password `Magiclife1!` (gmail = primary, yahoo = cross-user tests).
- **`playwright.config.ts`'s `baseURL` points at the deployed instance (`https://eventhub.rahulshettyacademy.com`)**, not `localhost:3000` — tests run against that hosted app by default even though `npm run dev` also works locally. Confirm which target is intended before writing/running tests.
- `workers: 1` in `playwright.config.ts` is deliberate: spec files share the same live hosted test accounts with real, mutable server-side state, so parallel workers would race each other's booking/clearBookings calls. Keep tests sequential unless the shared-account model changes.
- `tests/helpers.js` has shared flows other specs should reuse rather than reimplementing: `login`, `clearBookings`, `bookEvent`, `bookEventAndOpenDetail`, `cancelCurrentBooking`.
- Tests can also run in a Playwright-preinstalled Docker container (`Dockerfile` + `docker-compose.yml`) via `docker compose up --build`; reports land in `./playwright-report` and `./test-results` on the host.

## CI/CD (`.github/workflows/`)
- `ci.yml` — runs on every PR to `main`: `backend-checks` (install, JS syntax check, Prisma validate/format/generate) and `frontend-checks` (install, `tsc --noEmit`, production build) run in parallel, no external dependencies or secrets required.
- `playwright.yml` — runs the full Playwright suite against the live hosted site (`https://eventhub.rahulshettyacademy.com`, matching `playwright.config.ts`'s `baseURL`) on every push to `main`; HTML report uploaded as an artifact.
- There is no deploy workflow — a prior `deploy.yml` SSHed into a production server that doesn't exist for this training project (it required `SERVER_HOST`/`SERVER_USER`/`SERVER_SSH_KEY` repo secrets that were never configured, so every run failed instantly); it and the schema-drift job in `ci.yml` that shared the same SSH target were removed.

## Custom Slash Commands (Skills, invoked explicitly via `/name`, not auto-triggered by the model)
- `/generate-tests <feature>` — writes Playwright tests, validates them against a real browser with a self-healing debug loop
- `/create-scenarios <area>` — generates functional test scenarios (writes to `docs/test-scenarios.md`)
- `/test-strategy <scenarios>` — assigns scenarios to test-pyramid layers (reads `docs/test-scenarios.md`)
- `/review-tests [test file path]` — reviews Playwright test files for quality, best-practice compliance, and correctness
