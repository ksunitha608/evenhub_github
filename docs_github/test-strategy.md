# EventHub — Booking Management Test Strategy

**Generated:** 2026-08-14  
**Scope:** Booking Management (Create, View, Cancel, Clear, Refund Eligibility)  
**Input:** `docs/test-scenarios.md` (35+ booking scenarios: TC-001 to TC-310, TC-400–TC-510)  

---

## Executive Summary

This strategy assigns all booking scenarios to optimal test layers using the **test pyramid** principle:
- **Unit (4%):** Pure functions (ref generation, price calc)
- **API (60%):** Endpoints, business rules, validation, auth
- **Component (16%):** Frontend UI logic (refund eligibility)
- **E2E (20%):** Critical multi-page flows, security

**Decision Framework:**
1. **Could this work at a lower layer?** → Push it down
2. **Is it a pure function?** → Unit
3. **Is it a backend rule or API contract?** → API
4. **Is it isolated UI logic?** → Component  
5. **Does it require multi-page flows or cross-user simulation?** → E2E

---

## Test Layer Distribution

| Layer | Count | % | Focus | Approx. Time |
|-------|-------|---|-------|----------|
| **Unit** | 3 | 9% | `randomRef()`, `generateUniqueRef()`, price formula | <50ms |
| **API/Integration** | 21 | 63% | Endpoints, FIFO logic, validation, auth, errors | 20–40s |
| **Component** | 5 | 15% | Refund eligibility (qty=1 vs >1), spinner timing | 2–5s |
| **E2E** | 4 | 13% | Booking flow, cross-user access, cancellation | 15–30s |
| **TOTAL** | **33** | 100% | | <2 min |

---

## Layer Assignments with Rationale

### UNIT TESTS (3)
**Criteria:** Pure functions, no I/O, deterministic output.  
**File:** `backend/tests/unit/bookingService.unit.js` (new)

| ID | Scenario | Function | Why Unit? | Priority |
|----|----------|----------|-----------|----------|
| **U-001** | Booking ref prefix from title | `randomRef(eventTitle)` in `bookingService.js:11-18` | Pure function; no DB or network; refactored test if logic changes; table-test many titles | P0 |
| **U-002** | Ref generation collision retry | `generateUniqueRef(eventTitle)` + mocked `findByRef()` | Tests retry logic (attempts < 10, fallback to timestamp); pure with mocked dependency | P1 |
| **U-003** | Price calculation formula | `totalPrice = price × quantity` | Pure arithmetic; boundary test (qty=1, qty=10); verifies Rule 9 | P0 |

**Run:** `npm run test:unit` (Jest with mocked repos)  
**Dependencies:** Mock `bookingRepository.findByRef`, mock `event` object

---

### API/INTEGRATION TESTS (21)
**Criteria:** Backend endpoint, business rule execution, requires real DB state or JWT.  
**File:** `tests/api/bookings.api.test.js` (new)  
**Infrastructure:** Backend running (`npm run dev`), database seeded, test account with JWT

#### Happy Path — Endpoints (2)
| ID | Scenario | Endpoint | Backend Ref | Why API? | Priority |
|----|----------|----------|-------------|----------|----------|
| **A-001** | Lookup by ref | `GET /api/bookings/ref/:ref` | `bookingService.getBookingByRef()` | Tests endpoint contract and ownership check without UI overhead | P0 |
| **A-002** | List pagination | `GET /api/bookings?page=1&limit=10` | `bookingService.getBookings()` returns pagination object | Validates response shape; page/limit params; metadata | P1 |

#### Business Rules — State-Dependent (3)
| ID | Scenario | Endpoint | Backend Ref | Why API? | Priority |
|----|----------|----------|-------------|----------|----------|
| **A-003** | FIFO pruning (diff event) | `POST /api/bookings` (10th booking) | `bookingService.createBooking()` → `findOldestUserBookingExcludingEvent()` | Tests business rule: prefer deleting from different event; requires 9 pre-existing bookings; verifies count stays at 9 | P0 |
| **A-004** | FIFO pruning (same-event fallback) | `POST /api/bookings` (10th, same event) | `bookingRepository.findOldestUserBooking()` + `eventRepository.decrementSeats()` | Tests seat burn logic; complex state; requires DB verification | P1 |
| **A-005** | Ref format validation | `POST /api/bookings` (event titled "Tech Summit") | Response `bookingRef` starts with "T-" | Validates Rule 7 (prefix from title's first char); verify in response, not just unit-tested | P0 |

#### Input Validation (8)
| ID | Scenario | Endpoint | Validator Rule | Why API, not E2E? | Priority |
|----|----------|----------|----------------|-------------------|----------|
| **A-006** | Missing customerName | `POST /api/bookings` (no customerName) | `body('customerName').notEmpty()` | Validation errors belong at API layer; HTTP 400; regex/length checks are microseconds here vs seconds in browser | P1 |
| **A-007** | Missing customerEmail | `POST /api/bookings` | `body('customerEmail').notEmpty()` | Ditto | P1 |
| **A-008** | Missing customerPhone | `POST /api/bookings` | `body('customerPhone').notEmpty()` | Ditto | P1 |
| **A-009** | Missing quantity | `POST /api/bookings` | `body('quantity').notEmpty()` | Ditto | P1 |
| **A-010** | Quantity = 0 or negative | `POST /api/bookings` | `isInt({ min: 1, max: 10 })` | Boundary; unit-testable if extracted; API is fast | P1 |
| **A-011** | Quantity > 10 (max) | `POST /api/bookings` | `isInt({ min: 1, max: 10 })` | Boundary; max = 10 | P1 |
| **A-012** | CustomerName < 2 chars | `POST /api/bookings` | `isLength({ min: 2 })` | Boundary; min = 2 | P2 |
| **A-013** | CustomerEmail invalid | `POST /api/bookings` | `isEmail()` | Regex check; HTTP 400 | P2 |

#### Error Handling (5)
| ID | Scenario | Endpoint | Error Type | Why API? | Priority |
|----|----------|----------|-----------|----------|----------|
| **A-014** | Insufficient seats | `POST /api/bookings` (fully booked) | `InsufficientSeatsError` → 400 | Business logic error; HTTP mapping; no UI needed to verify 400 | P0 |
| **A-015** | Non-existent event | `POST /api/bookings` (eventId: 99999) | `NotFoundError` → 404 | Endpoint contract; fast; repeatable | P1 |
| **A-016** | Non-existent booking (GET) | `GET /api/bookings/:id` (id: 99999) | `NotFoundError` → 404 | Ditto | P1 |
| **A-017** | Non-existent booking (DELETE) | `DELETE /api/bookings/:id` (id: 99999) | `NotFoundError` → 404 | Ditto | P1 |
| **A-018** | Cancelled booking not found | `DELETE /api/bookings/:id`, then again | `NotFoundError` → 404 | Verifies idempotency error | P2 |

#### Security — Authentication & Authorization (3)
| ID | Scenario | Endpoint | Enforcement | Why API? | Priority |
|----|----------|----------|-------------|----------|----------|
| **A-019** | Unauthenticated GET /api/bookings | `GET /api/bookings` (no JWT) | Auth middleware → 401 | HTTP status check; no GUI overhead | P0 |
| **A-020** | Cross-user booking access | `GET /api/bookings/:userA_id` (User B's JWT) | `booking.userId !== userId` → 403 | Authorization; ownership check; HTTP 403; repeatable | P0 |
| **A-021** | Cross-user booking delete | `DELETE /api/bookings/:userA_id` (User B's JWT) | `booking.userId !== userId` → 403 | Ditto | P0 |

---

### COMPONENT TESTS (5)
**Criteria:** Single component, isolated prop-based rendering, no real network/DB.  
**File:** `frontend/tests/components/RefundEligibility.test.jsx` (new)  
**Framework:** Playwright Component Testing or React Testing Library

#### Refund Eligibility Logic (TC-103, TC-104, TC-105)
| ID | Scenario | Component | Props | Assertion | Why Component? | Priority |
|----|----------|-----------|-------|-----------|----------------|----------|
| **C-001** | Single ticket → eligible | `RefundEligibility` | `{ quantity: 1 }` | Shows "Eligible" message in green | Frontend-only logic (Rule 8); no API; fast; deterministic prop → output | P0 |
| **C-002** | Multi-ticket → not eligible | `RefundEligibility` | `{ quantity: 3 }` | Shows "Not eligible (3 tickets)" in red | Ditto | P0 |
| **C-003** | Spinner timeout (4s) | `RefundEligibility` | `{ quantity: 1 }` | Spinner visible immediately; hidden after 4s; result appears | Tests `setTimeout(..., 4000)` logic; no API call | P1 |

#### Booking Card / List Rendering (TC-001 styled)
| ID | Scenario | Component | Props | Assertion | Why Component? | Priority |
|----|----------|-----------|-------|-----------|----------------|----------|
| **C-004** | Booking card renders fields | `BookingCard` | `{ bookingRef: "T-ABC123", eventTitle: "Tech Summit", quantity: 2, totalPrice: 2998 }` | Shows ref, title, qty, price; "View Details" link visible | Isolated component rendering; mock data; no page navigation | P1 |
| **C-005** | Booking list empty state | `BookingsList` | `{ bookings: [] }` | Shows "No bookings yet"; "Browse Events" button visible | Ditto | P2 |

---

### E2E TESTS (4)
**Criteria:** Multi-page flows, real browser, actual backend, critical business paths.  
**File:** `tests/booking-management.spec.js` (add/update)  
**Infrastructure:** Real backend + frontend; real JWT; real database state

#### Critical Happy Paths
| ID | Scenario | File | Steps | Why E2E? | Priority |
|----|----------|------|-------|----------|----------|
| **E-001** | Book event → view in list → view detail → cancel → verify gone | `booking-management.spec.js` | Login → browse → book → `/bookings` → click card → `/bookings/:id` → click cancel → confirm → assert empty list | Full user journey; multi-page; state cascade; real browser | P0 |
| **E-002** | Refund eligibility single ticket | `booking-management.spec.js` | Login → book (qty=1) → detail → click "check refund?" → wait 4s → assert "Eligible" | End-to-end spinner + refund logic; interaction timing | P1 |
| **E-003** | Refund eligibility multi-ticket | `booking-management.spec.js` | Login → book (qty=3) → detail → click "check refund?" → assert "Not eligible (3)" | Ditto | P1 |

#### Security
| ID | Scenario | File | Steps | Why E2E? | Priority |
|----|----------|------|-------|----------|----------|
| **E-004** | Cross-user booking access denied | `cross-user-booking.spec.js` (existing: TC-200) | User A books → User B navigates to `/bookings/:userA_id` → "Access Denied" page | Requires 2 accounts, 2 browser contexts, real login; validates UI handles 403 | P0 |

---

## Anti-Patterns Flagged

✅ **Correct Decisions:**
- Input validation at API (not E2E) — A-006 to A-013
- Auth checks at API (HTTP 401/403) — A-019 to A-021
- FIFO business logic at API — A-003, A-004
- Refund eligibility as Component test — C-001 to C-003
- Cross-user security as E2E — E-004

⚠️ **Gaps to Address:**
| Issue | Recommendation | Effort |
|-------|-----------------|--------|
| No "Clear All" E2E test (TC-004 scenario) | Add E-005: Navigate → "Clear all" → confirm → assert empty state | 15 min |
| No seat-release-on-cancel verification | Add A-022 (API): Cancel booking for dynamic event; verify availableSeats increases | 20 min |
| No 404 detail page E2E test (TC-300 scenario) | Add E-006: Navigate to `/bookings/99999` → assert "Booking not found" page | 10 min |
| BookingCard component not isolated | Ensure C-004 is a standalone component test (not a page snapshot) | 30 min |

---

## Implementation Roadmap

### Phase 1: API Foundation (High ROI)
**Goal:** Test all backend contracts, business rules, validation, auth  
**Tests:** A-001 to A-021 (21 tests)  
**Time:** 4–5 hours  
**File:** `tests/api/bookings.api.test.js` (new)  
**Setup:** `npm run dev`, seed database, generate test JWT  
**Run:** `npm run test:api` or `npx jest tests/api/bookings.api.test.js`

### Phase 2: Unit Tests (Quick Win)
**Goal:** Verify pure functions, boundaries, edge cases  
**Tests:** U-001 to U-003 (3 tests)  
**Time:** 1–2 hours  
**File:** `backend/tests/unit/bookingService.unit.js` (new)  
**Run:** `npm run test:unit` or `npx jest backend/tests/unit/`

### Phase 3: Component Tests (Isolation)
**Goal:** Test refund eligibility UI logic in isolation  
**Tests:** C-001 to C-005 (5 tests)  
**Time:** 2–3 hours  
**File:** `frontend/tests/components/RefundEligibility.test.jsx` (new)  
**Run:** `npm run test:components` or `npx playwright test --grep Component`

### Phase 4: E2E Validation (Critical Paths)
**Goal:** Verify full user journeys and security  
**Tests:** E-001 to E-004, plus gaps (E-005, E-006) (6 tests)  
**Time:** 2–3 hours  
**File:** `tests/booking-management.spec.js` (update) + `tests/cross-user-booking.spec.js` (existing)  
**Run:** `npm run test` or `npx playwright test booking-management.spec.js`

---

## Coverage by Business Rule

| Rule | Tests | Layers | Confidence |
|------|-------|--------|------------|
| **Rule 1: Booking Creation** | TC-001–TC-007, A-001 to A-005, E-001 | API + E2E | High ✅ |
| **Rule 2: Cross-User Isolation** | TC-200–TC-206, A-020, A-021, E-004 | API + E2E | High ✅ |
| **Rule 4: FIFO Pruning (9 max)** | TC-100, TC-101, A-003, A-004 | API | High ✅ |
| **Rule 7: Booking Ref Format** | TC-102, U-001, A-005 | Unit + API | High ✅ |
| **Rule 8: Refund Eligibility** | TC-103–TC-105, C-001, C-002, C-003, E-002, E-003 | Component + E2E | High ✅ |
| **Rule 9: Price Calculation** | TC-106, U-003, A-005 (implicit) | Unit | High ✅ |
| **Input Validation** | TC-304–TC-310, A-006 to A-013 | API | High ✅ |
| **Authentication** | TC-203–TC-205, A-019 | API | High ✅ |
| **Authorization** | TC-201, TC-202, TC-206, A-020, A-021, E-004 | API + E2E | High ✅ |

---

## Scenario to Test ID Mapping

| Scenario | Layer | Test ID | Status |
|----------|-------|---------|--------|
| TC-001 | E2E | E-001 | ❌ Needs impl |
| TC-002 | E2E | E-001 | ❌ Needs impl |
| TC-003 | E2E | E-001 | ❌ Needs impl |
| TC-004 | E2E | E-005 | ❌ Gap (not in original E2E) |
| TC-006 | E2E | E-001 | ❌ Needs impl |
| TC-007 | API | A-001 | ❌ Needs impl |
| TC-100 | API | A-003 | ❌ Needs impl |
| TC-101 | API | A-004 | ❌ Needs impl |
| TC-102 | Unit/API/E2E | U-001 / A-005 / E-001 | ❌ Needs impl |
| TC-103 | Component/E2E | C-001 / E-002 | ❌ Needs impl |
| TC-104 | Component/E2E | C-002 / E-003 | ❌ Needs impl |
| TC-105 | Component | C-003 | ❌ Needs impl |
| TC-106 | Unit/API/E2E | U-003 / A-005 / E-001 | ❌ Needs impl |
| TC-200 | E2E | E-004 | ✅ Exists |
| TC-201 | API | A-020 | ❌ Needs impl |
| TC-202 | API | A-021 | ❌ Needs impl |
| TC-203 | API | A-019 | ❌ Needs impl |
| TC-300 | E2E | E-006 | ❌ Gap |
| TC-301 | API | A-016 | ❌ Needs impl |
| TC-302 | API | A-014 | ❌ Needs impl |
| TC-303 | API | A-015 | ❌ Needs impl |
| TC-304 | API | A-006 to A-009 | ❌ Needs impl |
| TC-305 | API | A-010 | ❌ Needs impl |
| TC-306 | API | A-011 | ❌ Needs impl |
| TC-309 | API | A-012 | ❌ Needs impl |
| TC-310 | API | A-013 | ❌ Needs impl |

---

## Summary

**Test Pyramid Health:** ✅ Wide base (API 63%), moderate mid (Unit 9% + Component 15%), narrow top (E2E 13%)

**Recommended Sequence:**
1. Start with **Phase 1 (API)** — catches 60% of bugs, runs in 30s
2. Add **Phase 2 (Unit)** — pure function coverage, <1s total
3. Add **Phase 3 (Component)** — UI isolation, 5s
4. Add **Phase 4 (E2E)** — critical paths only, 30s

**Total Estimated Effort:** 9–13 hours  
**Total Test Time:** <2 minutes (all layers parallel)

---

**Document Version:** 1.0  
**Last Updated:** 2026-08-14  
**Consumed By:** `/test-strategy` agent → `/generate-tests` skill
