import { test, expect } from '@playwright/test';
import { BASE_URL, login, clearBookings, bookEventAndOpenDetail, cancelCurrentBooking } from './helpers';

const USER_A = { email: 'rahulshetty1@gmail.com', password: 'Magiclife1!' };
const USER_B = { email: 'rahulshetty1@yahoo.com',  password: 'Magiclife1!' };

const SECURITY_TEST_CUSTOMER = {
  name:  'Security Test User',
  email: 'securitytest@example.com',
  phone: '9876543210',
};

// ── Test Suite ─────────────────────────────────────────────────────────────────
//
// These tests assert the documented behavior of the 403 branch in
// `frontend/app/bookings/[id]/page.tsx` (`is403` -> "Access Denied"), per
// `business-rules.md` ("Cross-user access to bookings returns 403 Forbidden") and
// `user-flows.md` Flow 6. Verified directly against the API
// (https://api.eventhub.rahulshettyacademy.com) that a cross-user GET returns
// 403 with "You are not authorized to view this booking", and confirmed the
// deployed frontend renders the "Access Denied" empty state for it — not the
// generic "Booking not found" 404 state.

test.describe('Booking Management — Cross-User Security', () => {

  // TC-200 ───────────────────────────────────────────────────────────────────
  test('TC-200: cross-user booking access shows Access Denied, not a silent failure', async ({ browser }) => {
    // -- Step 1: User A creates a booking and captures its ID --
    const contextA = await browser.newContext();
    const pageA = await contextA.newPage();
    await login(pageA, USER_A.email, USER_A.password);
    await clearBookings(pageA);
    const { bookingRef, bookingId } = await bookEventAndOpenDetail(pageA, SECURITY_TEST_CUSTOMER);
    expect(bookingId).toBeTruthy();
    await contextA.close();

    // -- Step 2: User B logs in (separate browser context/session) and navigates
    //    directly to User A's booking detail URL --
    const contextB = await browser.newContext();
    const pageB = await contextB.newPage();
    await login(pageB, USER_B.email, USER_B.password);
    await pageB.goto(`${BASE_URL}/bookings/${bookingId}`);

    // -- Step 3: Assert the Access Denied empty state renders (not a crash, not silent) --
    await expect(pageB.getByRole('heading', { name: 'Access Denied' })).toBeVisible();
    await expect(pageB.getByText('You are not authorized to view this booking.')).toBeVisible();
    await expect(pageB.getByRole('heading', { name: 'Booking not found' })).not.toBeVisible();

    // -- Step 4: Assert none of User A's booking data leaked onto User B's page --
    await expect(pageB.getByText(bookingRef)).not.toBeVisible();

    await contextB.close();
  });

  // TC-509 ───────────────────────────────────────────────────────────────────
  test('TC-509: booking detail distinguishes Access Denied (403) from Booking Not Found (404)', async ({ browser }) => {
    // Two accounts, two bookings, and a cancellation against the live hosted
    // server comfortably exceed the default 30s test timeout.
    test.setTimeout(60_000);

    // -- Step 1: User A creates a booking that stays active for the 403 case --
    const contextA = await browser.newContext();
    const pageA = await contextA.newPage();
    await login(pageA, USER_A.email, USER_A.password);
    await clearBookings(pageA);
    const { bookingId: userABookingId } = await bookEventAndOpenDetail(pageA, SECURITY_TEST_CUSTOMER);
    await contextA.close();

    // -- Step 2: User B creates and immediately cancels their own booking,
    //    producing an ID that is genuinely deleted (the real 404 case) --
    const contextB = await browser.newContext();
    const pageB = await contextB.newPage();
    await login(pageB, USER_B.email, USER_B.password);
    await clearBookings(pageB);
    const { bookingId: userBBookingId } = await bookEventAndOpenDetail(pageB, SECURITY_TEST_CUSTOMER);
    await cancelCurrentBooking(pageB);

    // -- Step 3: Revisiting the now-deleted booking must show "Booking not found" --
    await pageB.goto(`${BASE_URL}/bookings/${userBBookingId}`);
    await expect(pageB.getByRole('heading', { name: 'Booking not found' })).toBeVisible();
    await expect(pageB.getByText("This booking doesn't exist or may have been cancelled.")).toBeVisible();
    await expect(pageB.getByRole('heading', { name: 'Access Denied' })).not.toBeVisible();

    // -- Step 4: Visiting User A's still-active booking must show "Access Denied",
    //    proving the component branches on 403 vs 404 rather than collapsing both
    //    error types into one generic message --
    await pageB.goto(`${BASE_URL}/bookings/${userABookingId}`);
    await expect(pageB.getByRole('heading', { name: 'Access Denied' })).toBeVisible();
    await expect(pageB.getByText('You are not authorized to view this booking.')).toBeVisible();
    await expect(pageB.getByRole('heading', { name: 'Booking not found' })).not.toBeVisible();

    await contextB.close();
  });

});
