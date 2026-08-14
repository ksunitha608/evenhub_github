# EventHub — Booking Management Test Strategy

Generated: 2026-03-06 (refreshed 2026-08-13)
Input: `docs/test-scenarios.md` (58 scenarios, TC-001 to TC-510, incl. TC-309–313 and TC-409 added 2026-08-13)
Existing implementation checked: `tests/booking-management.spec.js` (6 E2E tests — no anti-patterns found, see §4)

---

## 1. Layer Distribution Summary

| Layer | TC Count | Focus | Approx. Run Time |
|---|---|---|---|
| **Unit** | 4 | Pure functions with no I/O (`randomRef`, `generateUniqueRef`, price formula) | < 1s total |
| **API / Integration** | 27 | Backend contract, auth enforcement, business rule execution, validator rules, DB state | 15–35s total |
| **Component** | 14 | Client-side UI states, conditional rendering, mocked API responses | 5–15s total |
| **E2E** | 13 | Critical user journeys, multi-page flows, cross-session security | 2–5 min total |
| **Total** | **58** | | |

**Pyramid shape**: Unit (4) → API (27) → Component (14) → E2E (13) ✓ — wide base, narrow top.

> **Note on multi-layer coverage**: TC-102 (booking ref prefix) and TC-106 (price calculation) are intentionally tested at **Unit + API** (and TC-102 additionally at **E2E**) for defense-in-depth on business-critical rules. Counts above assign each TC to its *primary* layer only; see §5 for the full multi-layer map so the total still reconciles to 58.

---

## 2. Layer Assignments

### Unit Tests
_Criteria: Pure function, no I/O, no DB. Source: `backend/src/services/bookingService.js`_

| TC | Title | Function Under Test | File:Line |
|---|---|---|---|
| TC-102 | Booking ref prefix matches event title first character | `randomRef(eventTitle)` | `bookingService.js:11-18` |
| TC-106 | Total price is calculated as price × quantity | inline expression `parseFloat(event.price) * data.quantity` | `bookingService.js:99` |
| TC-405 | Booking ref uniqueness — collision retry mechanism | `generateUniqueRef(eventTitle)` with mocked `findByRef` | `bookingService.js:21-32` |
| TC-408 | Event title starting with a digit — prefix is that digit char | `randomRef('100 Days Festival')` | `bookingService.js:11-18` |

**Rationale**: `randomRef()` and `generateUniqueRef()` are pure/near-pure functions requiring only a mocked `bookingRepository.findByRef`. Testing them at API or E2E adds login/network overhead with no added confidence. The price formula is a one-liner with no branching — unit is the correct and only layer needed to exhaustively cover it (fractional prices, quantity=10, etc. can be table-tested cheaply here, which is impractical at API/E2E).

---

### API / Integration Tests
_Criteria: Backend business rule, API contract, or requires real DB state. Auth enforced via JWT. Source: `bookingController.js`, `bookingService.js`, `bookingValidator.js`_

#### Happy Path — API contracts
| TC | Title | Endpoint | Service Function |
|---|---|---|---|
| TC-007 | Lookup booking by reference | `GET /api/bookings/ref/:ref` | `bookingService.getBookingByRef` |
| TC-107 | Bookings list pagination response shape | `GET /api/bookings?page=1&limit=10` | `bookingService.getBookings` |
| TC-407 | Page 2 pagination with partial results | `GET /api/bookings?page=2&limit=5` | `bookingService.getBookings` |

#### Business Rules — DB-dependent
| TC | Title | Service Function | Key Code |
|---|---|---|---|
| TC-100 / TC-400 | FIFO pruning — 10th booking deletes oldest from a different event | `bookingService.createBooking` | `findOldestUserBookingExcludingEvent` at `bookingService.js:73` |
| TC-101 / TC-401 | FIFO same-event fallback — seat permanently burned | `bookingService.createBooking` | `sameEventFallback` + `eventRepository.decrementSeats` at `bookingService.js:95-96` |
| TC-108 | Seat release after cancel (dynamic event, computed availability) | `bookingService.cancelBooking` | `bookingRepository.delete(id)` at `bookingService.js:133` |
| TC-406 | Clear all with 1 booking — `deleted` count = 1 | `bookingService.clearAllBookings` | `bookingRepository.deleteAllForUser` at `bookingService.js:122` |
| TC-102 *(dual)* | Booking ref prefix — verified in API response, not just unit-tested logic | `bookingService.createBooking` | asserts `data.bookingRef` in `POST /api/bookings` response |
| TC-106 *(dual)* | Total price — verified in API response contract | `bookingService.createBooking` | asserts `data.totalPrice` in `POST /api/bookings` response |

#### Security — Auth Enforcement
| TC | Title | Endpoint | Enforcement Point |
|---|---|---|---|
| TC-201 | Cross-user GET booking returns 403 | `GET /api/bookings/:id` | `bookingService.js:57`: `booking.userId !== userId` |
| TC-202 | Cross-user DELETE booking returns 403 | `DELETE /api/bookings/:id` | `bookingService.js:129`: `booking.userId !== userId` |
| TC-206 | Cross-user ref lookup returns 403 | `GET /api/bookings/ref/:ref` | `bookingService.js:64`: `booking.userId !== userId` |
| TC-203 | Unauthenticated GET /api/bookings returns 401 | `GET /api/bookings` | Auth middleware (no token) |
| TC-204 | Unauthenticated GET /api/bookings/:id returns 401 | `GET /api/bookings/:id` | Auth middleware |
| TC-205 | Unauthenticated DELETE /api/bookings returns 401 | `DELETE /api/bookings` | Auth middleware |

#### Negative / Validation
| TC | Title | Validator / Service | Validation Rule |
|---|---|---|---|
| TC-301 | GET non-existent booking returns 404 | `bookingService.getBookingById` | `NotFoundError` at `bookingService.js:56` |
| TC-302 | Create booking with insufficient seats returns 400 | `bookingService.createBooking` | `InsufficientSeatsError` at `bookingService.js:89` |
| TC-303 | Create booking for non-existent event returns 404 | `bookingService.createBooking` | `NotFoundError` at `bookingService.js:83` |
| TC-304 | Missing required fields returns 400 | `bookingValidator.validateCreateBooking` | `bookingValidator.js:16-41` |
| TC-305 | Quantity = 0 or negative returns 400 | `bookingValidator.validateCreateBooking` | `isInt({ min: 1, max: 10 })` at `bookingValidator.js:40` |
| TC-306 | Quantity > 10 returns 400 | `bookingValidator.validateCreateBooking` | `isInt({ min: 1, max: 10 })` at `bookingValidator.js:40` |
| TC-307 | Cancel already-cancelled booking returns 404 | `bookingService.cancelBooking` | `bookingRepository.findById` returns null → `NotFoundError` |
| TC-309 *(new)* | `customerName` under 2 characters returns 400 | `bookingValidator.validateCreateBooking` | `isLength({ min: 2 })` at `bookingValidator.js:24` |
| TC-310 *(new)* | Malformed `customerEmail` returns 400 | `bookingValidator.validateCreateBooking` | `isEmail()` at `bookingValidator.js:29` |
| TC-311 *(new)* | Letters in `customerPhone` returns 400 | `bookingValidator.validateCreateBooking` | `.matches(/^[0-9+\-\s()]+$/)` at `bookingValidator.js:36` |
| TC-312 *(new)* | Non-integer `quantity` returns 400 | `bookingValidator.validateCreateBooking` | `.isInt({ min: 1, max: 10 })` at `bookingValidator.js:40` |

#### Edge Case — Boundary (API-verifiable)
| TC | Title | Validator | Boundary |
|---|---|---|---|
| TC-409 *(new)* | `customerPhone` exactly 10 digits accepted (minimum boundary) | `bookingValidator.validateCreateBooking` | `isLength({ min: 10 })` at `bookingValidator.js:35` — 10 is the pass/fail boundary |

**Rationale for TC-309–312, TC-409 → API (not E2E)**: These are all `express-validator` rules that run before the service layer — see `bookingValidator.js:15-44`. They are the same class of check as the already-confirmed TC-304/305/306 (input validation belongs at API, not E2E). Routing them through a real browser form would just add DOM-fill overhead to prove a regex/length check that a raw `POST` proves in milliseconds.

---

### Component Tests
_Criteria: Single component renders correctly for a given prop or mocked state. No real network calls. Source: `frontend/app/bookings/page.tsx`, `frontend/app/bookings/[id]/page.tsx`, `frontend/app/events/[id]/page.tsx`_

#### Refund Eligibility — `RefundEligibility` component (`[id]/page.tsx:21`)
| TC | Title | Props / State | Assertion |
|---|---|---|---|
| TC-103 | quantity=1 → "Eligible for refund" result | `quantity={1}`, click check, wait 4s | `#refund-result` contains "Eligible for refund." |
| TC-104 | quantity=3 → "Not eligible" with correct count | `quantity={3}`, click check, wait 4s | `#refund-result` contains "Group bookings (3 tickets) are non-refundable" |
| TC-404 | quantity=2 boundary → NOT eligible | `quantity={2}`, click check, wait 4s | `#refund-result` shows ineligible message |
| TC-105 | Spinner shows during the 4-second check | `quantity={1}`, click check | `#refund-spinner` visible immediately; disappears after 4s (`timeout: 6000`) |
| TC-508 | Full state machine: idle → checking → result | `quantity={1}` | Button hidden after click; spinner visible then replaced by result |

#### Bookings List — `BookingsContent` component (`page.tsx:14`)
| TC | Title | Mocked State | Assertion |
|---|---|---|---|
| TC-500 | Loading skeleton renders while fetching | `isLoading = true` (mock) | 5 `BookingCardSkeleton` elements visible |
| TC-501 | Empty state when no bookings | `data.data = []` (mock empty response) | "No bookings yet" heading + "Browse Events" link |
| TC-313 | Error state when server unreachable | `isError = true` (mock) | "Couldn't load bookings" + "Retry" button visible |
| TC-109 | "Clear all bookings" button always visible with bookings | `data.data = [booking]` | "Clear all bookings" link in DOM |
| TC-507 | Button shows "Clearing…" during in-flight API call | `clearing = true` state | Button text = "Clearing…", `disabled` attribute set |
| TC-510 | Pagination renders when totalPages > 1 | Mock `pagination.totalPages = 3` | Pagination component visible with correct page |

#### Booking Detail — `BookingDetailPage` component (`[id]/page.tsx:91`)
| TC | Title | Mocked State | Assertion |
|---|---|---|---|
| TC-502 | Full-screen spinner while loading | `isLoading = true` (mock) | `Spinner size="lg"` visible |
| TC-300 | "Booking not found" renders on 404 | `isError = true`, `error.status = 404` | EmptyState title = "Booking not found" |
| TC-005 | "Back to My Bookings" link points at `/bookings` | Rendered with any `booking` prop | `Link href="/bookings"` present and clickable |

**Rationale for TC-005 → Component (not E2E)**: The back-link is a static `<Link href="/bookings">`. Its correctness (does it point to the right route) doesn't require a live navigation round-trip; a component/DOM assertion on the `href` is sufficient and is already implicitly re-verified every time TC-002's E2E flow runs.

---

### E2E Tests
_Criteria: Multi-page user journey, full-stack data flow, cross-session security requiring real browser state. Source: Playwright, `playwright.config.ts`, `tests/booking-management.spec.js`_

#### Critical Happy Paths (must have green before shipping)
| TC | Title | Precondition | Journey Scope | Implemented? |
|---|---|---|---|---|
| TC-001 | View bookings list with existing bookings | 1+ bookings in DB | Login → `/bookings` → assert cards rendered | ✅ `booking-management.spec.js:71` |
| TC-002 | View single booking detail page | 1+ bookings | Login → `/bookings` → "View Details" → `/bookings/:id` → assert all sections | ✅ `booking-management.spec.js:89` |
| TC-003 | Cancel a single booking from detail page | 1+ bookings | Login → detail → "Cancel Booking" → confirm → assert redirect + toast | ✅ `booking-management.spec.js:171` |
| TC-004 | Clear all bookings | 1+ bookings | Login → `/bookings` → "Clear all bookings" → confirm → assert empty state | ✅ `booking-management.spec.js:202` |
| TC-006 | Navigate to bookings after completing a booking | Fresh account | Login → book event → "View My Bookings" → assert booking in list | ✅ `booking-management.spec.js:121` |

#### Business Rule Validation (E2E confirms end-to-end rule enforcement)
| TC | Title | What E2E Adds Over API Test | Implemented? |
|---|---|---|---|
| TC-102 | Booking ref prefix matches event title first character | Validates the confirmation card UI displays the correct ref, not just the API response | ✅ `booking-management.spec.js:156` |

#### Security (requires two browser sessions)
| TC | Title | Why Must Be E2E | Implemented? |
|---|---|---|---|
| TC-200 | Cross-user access shows "Access Denied" UI | Requires login as User A, capture booking ID, logout, login as User B, navigate — multi-session flow | ❌ not yet |
| TC-509 | Access Denied vs Booking Not Found — correct state rendered | Validates `error.status === 403` branch in `[id]/page.tsx:119` renders "Access Denied" not "not found" | ❌ not yet |

#### Edge Case UI Behaviors (requires real UI interaction)
| TC | Title | Why Must Be E2E | Implemented? |
|---|---|---|---|
| TC-402 | Quantity = 1 minimum — decrement button disabled at 1 | UI button disabling requires real DOM interaction | ❌ not yet |
| TC-403 | Quantity = 10 maximum — increment button disabled at max | UI button disabling requires real DOM interaction | ❌ not yet |

#### UI State Requiring Real Navigation
| TC | Title | Why Must Be E2E | Implemented? |
|---|---|---|---|
| TC-503 | Cancel booking confirmation dialog appears | Requires real booking ID + navigation to detail page; dialog needs live DOM | Partially — assertion folded into TC-003 test at `booking-management.spec.js:187` |
| TC-504 | Dismiss cancel dialog — booking NOT cancelled | Must verify no API call was made after dismiss | ❌ not yet |
| TC-505 | Breadcrumb shows booking ref | Part of TC-002; verify `booking.bookingRef` rendered in breadcrumb nav | Partially — asserted inside TC-002 test at `booking-management.spec.js:102` |
| TC-506 | Cancel success — toast + redirect to `/bookings` | Validates `onSuccess` callback: toast visible + `router.push('/bookings')` | Partially — folded into TC-003 test at `booking-management.spec.js:193-198` |

---

## 3. Decision Rationale — Contested Assignments

### TC-103 / TC-104 / TC-105 — Refund Eligibility → Component (not E2E)
**Original suggestion**: E2E / Component
**Decision**: Component only

**Rationale**: The `RefundEligibility` component at `[id]/page.tsx:21` is 100% client-side:
```javascript
setTimeout(() => {
  setStatus(quantity === 1 ? 'eligible' : 'ineligible');
}, 4000);
```
There is no backend API call, no database, no network. E2E testing this rule is wasteful — it adds login overhead, navigation to a real booking, and 4+ seconds of waiting per test. A component test with `quantity={1}` and `quantity={2}` covers all branches in milliseconds.

---

### TC-304 / TC-305 / TC-306 / TC-309 / TC-310 / TC-311 / TC-312 — Validation Errors → API (not E2E)
**Original suggestion**: API
**Decision**: API confirmed — do NOT add E2E coverage

**Rationale**: Input validation lives entirely in `bookingValidator.validateCreateBooking` (`bookingValidator.js:15-44`) and runs before the service layer is even reached. Testing `quantity: 0`, a malformed email, or a non-digit phone at E2E would require filling a form, submitting, and reading an error toast — but each rule is proven more precisely and 10-50x faster with a direct `POST /api/bookings` returning `400` with the specific validator message. E2E for validation errors is the **ice cream cone anti-pattern**: slow, brittle, and testing at the wrong level. This reasoning extends identically to the four new validator scenarios (TC-309–312) added in the 2026-08-13 scenario refresh.

---

### TC-100 / TC-101 / TC-400 / TC-401 — FIFO Pruning → API (not E2E)
**Original suggestion**: API
**Decision**: API confirmed — do NOT add E2E coverage for FIFO

**Rationale**: FIFO pruning is orchestrated entirely in `bookingService.createBooking` (`bookingService.js:70-97`):
1. `bookingRepository.countUserBookings(userId)` — count check
2. `bookingRepository.findOldestUserBookingExcludingEvent(userId, eventId)` — FIFO selection
3. `bookingRepository.delete(oldest.id)` — pruning
4. `eventRepository.decrementSeats(eventId, quantity)` — seat burn for the same-event fallback

None of these are directly observable in the UI without checking booking counts before and after. An API test can precisely seed 9 bookings, issue the 10th, and assert DB/response state. E2E would be fragile (requires pre-seeding 9 bookings through the UI and is timing-sensitive).

---

### TC-200 / TC-509 — Cross-User Security → E2E (not just API)
**Original suggestion**: E2E (Security)
**Decision**: Both API and E2E required

**Rationale**: TC-201/TC-202/TC-206 cover the API-level 403. But TC-200 and TC-509 test the **frontend handling** of the 403 response:
```typescript
// [id]/page.tsx:119
const is403 = (error as any)?.status === 403;
return <EmptyState title={is403 ? 'Access Denied' : 'Booking not found'} ... />
```
This branch is only exercised by navigating to a real cross-user URL in a real browser with two authenticated sessions. The correct `EmptyState` variant being rendered is a UI-layer assertion that API tests cannot make. **These two E2E tests are currently missing from `tests/booking-management.spec.js` — see §6, Tier 1.**

---

### TC-500 / TC-501 / TC-313 — Loading/Error/Empty States → Component (not E2E)
**Original suggestion**: E2E / Component
**Decision**: Component with mocked API responses

**Rationale**: All three states (loading, error, empty) are driven by React Query flags (`isLoading`, `isError`, empty `data.data`) — testable via Playwright's `page.route()` interception:
```javascript
await page.route('**/api/bookings**', async (route) => {
  await route.fulfill({ status: 500, body: JSON.stringify({ error: 'Server error' }) });
});
```
Running a full E2E test just to verify skeleton/error/empty rendering is wasteful and couples frontend-only assertions to backend availability.

---

### TC-005 — Back-to-bookings link → Component (not E2E)
**Original suggestion**: E2E (P2)
**Decision**: Component

**Rationale**: A static `<Link href="/bookings">` doesn't need a full navigation round-trip to prove correctness, and the same link is already exercised implicitly whenever TC-002's E2E flow is run. Adding a dedicated E2E test for one link is unnecessary top-of-pyramid weight; a DOM/href assertion at component level is enough, pushed down per Decision Rule 5.

---

## 4. Anti-Patterns Found

**In `docs/test-scenarios.md` suggested layers** (must NOT be implemented as suggested):

| Anti-Pattern | Affected TCs | Correct Approach |
|---|---|---|
| Testing `quantity`/format validation (0, 11, non-integer, bad email, bad phone, short name) at E2E | TC-305, TC-306, TC-309, TC-310, TC-311, TC-312 | API test: `POST /api/bookings` with invalid field → verify 400 + specific validator message |
| Testing 4-second refund spinner at E2E (login + navigate + wait) | TC-103, TC-104, TC-105 | Component test: render `<RefundEligibility quantity={1} />`, click, assert spinner then result |
| Testing FIFO pruning at E2E (requires 9+ bookings pre-seeded) | TC-100, TC-101 | API test: use direct `POST /api/bookings` calls to set up state precisely |
| Testing "Booking not found" by navigating to `/bookings/99999` at E2E | TC-300 | Component test: mock `isError=true` with `error.status=404` via route interception |
| Testing auth 401 responses by manipulating UI session at E2E | TC-203, TC-204, TC-205 | API test: send requests without `Authorization` header, assert 401 |

**In `tests/booking-management.spec.js` (existing implementation)**: **None found.** All 6 implemented tests (TC-001, TC-002, TC-003, TC-004, TC-006, TC-102) are exactly the ones assigned to E2E in this strategy — the suite correctly avoids testing validation, FIFO, or refund-timer logic at the E2E layer. The only gap is *missing* coverage, not misplaced coverage:
- No E2E coverage yet for cross-user security (TC-200, TC-509) — flagged as Tier 1 in §6.
- No API-layer test suite exists yet (`tests/api/` is not present) — all 27 API-layer scenarios and all 4 unit-layer scenarios are currently undocumented in code, only in `test-scenarios.md`.
- No component-layer test suite exists yet (`tests/components/` is not present) — all 14 component scenarios are undocumented in code.

---

## 5. Defense-in-Depth Coverage Map

Critical rules covered at multiple layers for maximum confidence:

| Rule | Unit | API | Component | E2E |
|---|---|---|---|---|
| Booking ref prefix = event title first char | TC-102 | TC-102 | — | TC-102 |
| Price = price × quantity | TC-106 | TC-106 | — | TC-006 (implicit) |
| Refund: qty=1 eligible, qty>1 not eligible | — | — | TC-103, TC-104, TC-404 | — |
| Cross-user access denied | — | TC-201, TC-202, TC-206 | — | TC-200, TC-509 |
| Cancel booking — data deleted, redirect shown | — | TC-307 | — | TC-003, TC-506 |
| FIFO pruning at 9 bookings | — | TC-100, TC-101, TC-400, TC-401 | — | — |
| Auth required (401 on all endpoints) | — | TC-203, TC-204, TC-205 | — | — |
| Booking field validation (name/email/phone/qty) | — | TC-304, TC-305, TC-306, TC-309, TC-310, TC-311, TC-312 | — | — |

---

## 6. Implementation Priority Order

Ship in this order — each tier unblocks the next.

**Tier 1 — P0, must pass before any release**
- `TC-001, TC-002, TC-003, TC-004` (E2E happy paths) — ✅ implemented
- `TC-102` (booking ref rule — Unit + API + E2E) — E2E ✅ implemented; Unit/API not yet written
- `TC-201, TC-202` (security — API) — not yet written
- `TC-200` (cross-user access — E2E) — **missing, highest-priority gap**
- `TC-302` (insufficient seats — API) — not yet written

**Tier 2 — P1, run in CI on every PR**
- `TC-100, TC-101` (FIFO pruning — API)
- `TC-103, TC-104, TC-105` (refund eligibility — Component)
- `TC-203, TC-204, TC-205` (auth enforcement — API)
- `TC-304, TC-305, TC-306` (validation — API)
- `TC-500, TC-501, TC-313` (UI states — Component)
- `TC-503, TC-506` (cancel dialog + success — E2E) — partially covered inside TC-003's E2E test

**Tier 3 — P2, run nightly or pre-release**
- `TC-405, TC-408` (edge cases — Unit)
- `TC-107, TC-407` (pagination — API)
- `TC-402, TC-403` (quantity UI boundaries — E2E)
- `TC-507, TC-508, TC-510` (UI micro-states — Component)
- `TC-309, TC-310, TC-311, TC-312` (field-format validation — API) — new since 2026-08-13
- `TC-409` (phone boundary — API) — new since 2026-08-13
- `TC-005` (back link — Component) — new to this strategy pass

---

## 7. Source File Map for Test Generation

| Layer | Test File Location | Key Source Files | Status |
|---|---|---|---|
| Unit | `tests/unit/bookingService.test.js` | `backend/src/services/bookingService.js` | Not created |
| API | `tests/api/bookings.api.spec.js` | `backend/src/routes/`, `backend/src/validators/bookingValidator.js` | Not created |
| Component | `tests/components/booking-ui.spec.js` | `frontend/app/bookings/page.tsx`, `frontend/app/bookings/[id]/page.tsx` | Not created |
| E2E | `tests/booking-management.spec.js` | Full stack; use ``rahulshetty1@gmail.com` / `rahulshetty1@yahoo.com`| **Exists** — 6/13 E2E scenarios implemented |
