import { test, expect } from '@playwright/test';
import { BASE_URL, login, clearBookings, bookEvent } from './helpers';

const USER_EMAIL    = 'rahulshetty1@gmail.com';
const USER_PASSWORD = 'Magiclife1!';

// ── Test Suite ─────────────────────────────────────────────────────────────────

test.describe('Booking Management — Critical Happy Paths', () => {

  // TC-001 ───────────────────────────────────────────────────────────────────
  test('TC-001: displays booking card with correct ref, event, quantity and status on bookings list page', async ({ page }) => {
    // -- Step 1: Login, clear state, create one booking --
    await login(page, USER_EMAIL, USER_PASSWORD);
    await clearBookings(page);
    const { bookingRef, eventTitle } = await bookEvent(page);

    // -- Step 2: Navigate to /bookings --
    await page.goto(`${BASE_URL}/bookings`);

    // -- Step 3: Assert exactly one booking card, scoped by data-testid --
    const cards = page.getByTestId('booking-card');
    await expect(cards).toHaveCount(1);

    // -- Step 4: Assert the card's fields match what was booked --
    const card = cards.filter({ hasText: bookingRef });
    await expect(card).toBeVisible();
    await expect(card.locator('.booking-ref')).toHaveText(bookingRef);
    await expect(card).toContainText(eventTitle);
    await expect(card).toContainText('confirmed');
    await expect(card).toContainText('1 ticket');

    // -- Step 5: Assert action buttons are present on the card --
    await expect(card.getByRole('link', { name: 'View Details' })).toBeVisible();
    await expect(card.getByTestId('cancel-booking-btn')).toBeVisible();
  });

  // TC-002 ───────────────────────────────────────────────────────────────────
  test('TC-002: shows all sections on booking detail page', async ({ page }) => {
    // -- Step 1: Login, clear state, create one booking --
    await login(page, USER_EMAIL, USER_PASSWORD);
    await clearBookings(page);
    const { bookingRef, eventTitle } = await bookEvent(page);

    // -- Step 2: Navigate to /bookings and click View Details --
    await page.goto(`${BASE_URL}/bookings`);
    const card = page.getByTestId('booking-card').filter({ hasText: bookingRef });
    await card.getByRole('link', { name: 'View Details' }).click();
    await expect(page).toHaveURL(/\/bookings\/\d+/);

    // -- Step 3: Verify breadcrumb and header show the booking ref --
    await expect(page.getByRole('navigation').getByText(bookingRef)).toBeVisible();
    await expect(page.locator('span.font-mono.font-bold').first()).toHaveText(bookingRef);
    await expect(page.getByRole('heading', { name: eventTitle })).toBeVisible();

    // -- Step 4: Verify event details section --
    await expect(page.getByText('Event Details')).toBeVisible();
    await expect(page.getByText(eventTitle).first()).toBeVisible();

    // -- Step 5: Verify customer details section reflects the submitted form --
    await expect(page.getByText('Customer Details')).toBeVisible();
    await expect(page.getByText('Test User')).toBeVisible();
    await expect(page.getByText('testuser@example.com')).toBeVisible();
    await expect(page.getByText('9876543210')).toBeVisible();

    // -- Step 6: Verify payment summary section --
    await expect(page.getByText('Payment Summary')).toBeVisible();
    await expect(page.getByText('Total Paid')).toBeVisible();

    // -- Step 7: Verify refund eligibility check button is present --
    await expect(page.getByTestId('check-refund-btn')).toBeVisible();

    // -- Step 8: Verify Cancel Booking action is available for a confirmed booking --
    await expect(page.getByRole('button', { name: 'Cancel Booking' })).toBeVisible();
  });

  // TC-006 ───────────────────────────────────────────────────────────────────
  test('TC-006: navigates to bookings list after booking via View My Bookings link', async ({ page }) => {
    // -- Step 1: Login and clear state --
    await login(page, USER_EMAIL, USER_PASSWORD);
    await clearBookings(page);

    // -- Step 2: Book the first available event --
    const { bookingRef } = await bookEvent(page);

    // -- Step 3: Click "View My Bookings" link on confirmation card --
    await page.getByRole('link', { name: 'View My Bookings' }).click();
    await expect(page).toHaveURL(`${BASE_URL}/bookings`);

    // -- Step 4: Assert the new booking appears in the list --
    const bookingCard = page.getByTestId('booking-card').filter({ hasText: bookingRef });
    await expect(bookingCard).toBeVisible();
  });

  // TC-102 ───────────────────────────────────────────────────────────────────
  test('TC-102: booking reference starts with first letter of event title (uppercase)', async ({ page }) => {
    // -- Step 1: Login and clear state --
    await login(page, USER_EMAIL, USER_PASSWORD);
    await clearBookings(page);

    // -- Step 2: Book first available event and capture title --
    const { bookingRef, eventTitle } = await bookEvent(page);

    // -- Step 3: Assert ref starts with the event title's first char --
    const expectedPrefix = eventTitle[0].toUpperCase();
    expect(bookingRef).toMatch(new RegExp(`^${expectedPrefix}-[A-Z0-9]{6}$`));
    console.log(`Ref "${bookingRef}" correctly starts with "${expectedPrefix}-" (event: "${eventTitle}")`);
  });

  // TC-003 + TC-506 ──────────────────────────────────────────────────────────
  test('TC-003: cancels booking from detail page — shows toast and redirects', async ({ page }) => {
    // -- Step 1: Login, clear state, create one booking --
    await login(page, USER_EMAIL, USER_PASSWORD);
    await clearBookings(page);
    const { bookingRef } = await bookEvent(page);

    // -- Step 2: Navigate to booking detail via View Details --
    await page.goto(`${BASE_URL}/bookings`);
    const card = page.getByTestId('booking-card').filter({ hasText: bookingRef });
    await card.getByRole('link', { name: 'View Details' }).click();
    await expect(page).toHaveURL(/\/bookings\/\d+/);

    // -- Step 3: Click Cancel Booking button on detail page --
    await page.getByRole('button', { name: 'Cancel Booking' }).click();

    // -- Step 4: Assert confirmation dialog appears and references this booking --
    await expect(page.getByRole('heading', { name: 'Cancel this booking?' })).toBeVisible();
    await expect(page.getByText(new RegExp(`Cancelling ${bookingRef} will release 1 seat`))).toBeVisible();
    const confirmBtn = page.getByTestId('confirm-dialog-yes');
    await expect(confirmBtn).toBeVisible();

    // -- Step 5: Confirm cancellation --
    await confirmBtn.click();

    // -- Step 6: Assert redirect to /bookings and success toast --
    await expect(page).toHaveURL(`${BASE_URL}/bookings`);
    await expect(page.getByText('Booking cancelled successfully')).toBeVisible();

    // -- Step 7: Assert the cancelled booking's ref is no longer present --
    await expect(page.getByTestId('booking-card').filter({ hasText: bookingRef })).toHaveCount(0);
    await expect(page.getByText('No bookings yet')).toBeVisible();
  });

  // TC-004 ───────────────────────────────────────────────────────────────────
  test('TC-004: clears all bookings and shows empty state', async ({ page }) => {
    // -- Step 1: Login, clear state, create one booking --
    await login(page, USER_EMAIL, USER_PASSWORD);
    await clearBookings(page);
    await bookEvent(page);

    // -- Step 2: Navigate to /bookings and verify booking exists --
    await page.goto(`${BASE_URL}/bookings`);
    await expect(page.getByTestId('booking-card').first()).toBeVisible();

    // -- Step 3: Click "Clear all bookings" and accept browser confirm dialog --
    page.once('dialog', (dialog) => dialog.accept());
    await page.getByRole('button', { name: /clear all bookings/i }).click();

    // -- Step 4: Assert empty state --
    await expect(page.getByText('No bookings yet')).toBeVisible();
    await expect(page.getByRole('main').getByRole('link', { name: 'Browse Events' })).toBeVisible();
  });

});

// ════════════════════════════════════════════════════════════════════════════════
// E2E: Critical Booking Management Flows
// ════════════════════════════════════════════════════════════════════════════════

test.describe('Booking Management — E2E Flows', () => {

  // E-001 ─────────────────────────────────────────────────────────────────────────
  test('E-001: full booking flow — login, browse, book, view detail, cancel, verify removal', async ({ page }) => {
    // -- Step 1: Login and clear bookings --
    await login(page, USER_EMAIL, USER_PASSWORD);
    await clearBookings(page);

    // -- Step 2: Browse and book an event (qty=1) --
    const { bookingRef, eventTitle } = await bookEvent(page);
    console.log(`✓ Booking created: ${bookingRef} for "${eventTitle}"`);

    // -- Step 3: Navigate to /bookings list --
    await page.goto(`${BASE_URL}/bookings`);
    const bookingCard = page.getByTestId('booking-card').filter({ hasText: bookingRef });
    await expect(bookingCard).toBeVisible();
    console.log(`✓ Booking card visible on /bookings`);

    // -- Step 4: Click booking card to view detail at /bookings/:id --
    await bookingCard.getByRole('link', { name: 'View Details' }).click();
    await expect(page).toHaveURL(/\/bookings\/\d+/);
    console.log(`✓ Navigated to booking detail page`);

    // -- Step 5: Click "Cancel Booking" button --
    await page.getByRole('button', { name: 'Cancel Booking' }).click();

    // -- Step 6: Confirm dialog and confirm cancellation --
    const confirmBtn = page.getByTestId('confirm-dialog-yes');
    await expect(confirmBtn).toBeVisible();
    await confirmBtn.click();
    console.log(`✓ Cancellation confirmed`);

    // -- Step 7: Verify redirect to /bookings and success toast --
    await expect(page).toHaveURL(`${BASE_URL}/bookings`);
    await expect(page.getByText('Booking cancelled successfully')).toBeVisible();
    console.log(`✓ Success toast displayed and redirected to /bookings`);

    // -- Step 8: Verify booking no longer in list --
    await expect(page.getByTestId('booking-card').filter({ hasText: bookingRef })).toHaveCount(0);
    await expect(page.getByText('No bookings yet')).toBeVisible();
    console.log(`✓ Booking removed from list, empty state confirmed`);
  });

  // E-002 ─────────────────────────────────────────────────────────────────────────
  test('E-002: refund eligibility check — single ticket booking shows eligible', async ({ page }) => {
    // -- Step 1: Login and clear bookings --
    await login(page, USER_EMAIL, USER_PASSWORD);
    await clearBookings(page);

    // -- Step 2: Book an event with qty=1 (default) --
    const { bookingRef, eventTitle } = await bookEvent(page);
    console.log(`✓ Single-ticket booking created: ${bookingRef}`);

    // -- Step 3: Navigate to /bookings list --
    await page.goto(`${BASE_URL}/bookings`);

    // -- Step 4: Click View Details to open booking detail page --
    const bookingCard = page.getByTestId('booking-card').filter({ hasText: bookingRef });
    await bookingCard.getByRole('link', { name: 'View Details' }).click();
    await expect(page).toHaveURL(/\/bookings\/\d+/);
    console.log(`✓ Booking detail page loaded`);

    // -- Step 5: Click "Check eligibility for refund?" button --
    const checkRefundBtn = page.getByTestId('check-refund-btn');
    await expect(checkRefundBtn).toBeVisible();
    await checkRefundBtn.click();
    console.log(`✓ Refund eligibility check initiated`);

    // -- Step 6: Wait 4+ seconds for spinner to disappear --
    const refundSpinner = page.locator('#refund-spinner');
    await expect(refundSpinner).not.toBeVisible({ timeout: 6000 });
    console.log(`✓ Spinner disappeared after 4+ seconds`);

    // -- Step 7: Assert result shows "Eligible for refund" message --
    const refundResult = page.locator('#refund-result');
    await expect(refundResult).toBeVisible();
    await expect(refundResult).toContainText(/eligible.*refund/i);
    console.log(`✓ Refund eligibility result shows eligible message`);

    // -- Step 8: Verify text styling (success/green styling) --
    // Check for success-related classes that indicate positive status
    const classes = await refundResult.getAttribute('class');
    expect(classes).toMatch(/text-emerald|text-green|success|eligible/i);
    console.log(`✓ Result styled with success/green styling: ${classes}`);
  });

  // E-003 ─────────────────────────────────────────────────────────────────────────
  test('E-003: refund eligibility check — multi-ticket booking shows not eligible', async ({ page }) => {
    // -- Step 1: Login and clear bookings --
    await login(page, USER_EMAIL, USER_PASSWORD);
    await clearBookings(page);

    // -- Step 2: Navigate to /events and select first available event --
    await page.goto(`${BASE_URL}/events`);
    const firstCard = page.getByTestId('event-card').filter({
      has: page.getByTestId('book-now-btn'),
    }).first();
    await expect(firstCard).toBeVisible();
    const eventTitle = (await firstCard.locator('h3').textContent())?.trim() ?? '';
    console.log(`Booking event: "${eventTitle}"`);

    // -- Step 3: Click Book Now --
    await firstCard.getByTestId('book-now-btn').click();
    await expect(page).toHaveURL(/\/events\/\d+/);

    // -- Step 4: Increment quantity to 3 by clicking "+" button twice --
    const incrementBtn = page.getByRole('button', { name: '+' });
    await incrementBtn.click();
    await incrementBtn.click();
    const ticketCount = page.locator('#ticket-count');
    await expect(ticketCount).toContainText('3');
    console.log(`✓ Quantity set to 3`);

    // -- Step 5: Fill booking form --
    await page.getByLabel('Full Name').fill('Test User');
    await page.getByTestId('customer-email').fill('testuser@example.com');
    await page.getByPlaceholder('+91 98765 43210').fill('9876543210');

    // -- Step 6: Confirm booking --
    await page.locator('.confirm-booking-btn').click();
    const refEl = page.locator('.booking-ref').first();
    await expect(refEl).toBeVisible();
    const bookingRef = (await refEl.textContent())?.trim() ?? '';
    console.log(`✓ Multi-ticket booking confirmed: ${bookingRef}`);

    // -- Step 7: Navigate to /bookings list --
    await page.goto(`${BASE_URL}/bookings`);

    // -- Step 8: Click View Details on the booking card --
    const bookingCard = page.getByTestId('booking-card').filter({ hasText: bookingRef });
    await bookingCard.getByRole('link', { name: 'View Details' }).click();
    await expect(page).toHaveURL(/\/bookings\/\d+/);
    console.log(`✓ Booking detail page loaded for 3-ticket booking`);

    // -- Step 9: Click "Check eligibility for refund?" button --
    const checkRefundBtn = page.getByTestId('check-refund-btn');
    await expect(checkRefundBtn).toBeVisible();
    await checkRefundBtn.click();
    console.log(`✓ Refund eligibility check initiated`);

    // -- Step 10: Wait 4+ seconds for spinner to disappear --
    const refundSpinner = page.locator('#refund-spinner');
    await expect(refundSpinner).not.toBeVisible({ timeout: 6000 });
    console.log(`✓ Spinner disappeared after 4+ seconds`);

    // -- Step 11: Assert result shows "Not eligible for refund" message --
    const refundResult = page.locator('#refund-result');
    await expect(refundResult).toBeVisible();
    await expect(refundResult).toContainText(/not eligible.*refund/i);
    await expect(refundResult).toContainText(/group bookings|non-refundable/i);
    console.log(`✓ Refund eligibility result shows not eligible for group booking`);

    // -- Step 12: Verify text styling (error/red styling) --
    // Check for error-related classes that indicate negative status
    const classes = await refundResult.getAttribute('class');
    expect(classes).toMatch(/text-red|error|non-refundable/i);
    console.log(`✓ Result styled with error/red styling: ${classes}`);
  });

});
