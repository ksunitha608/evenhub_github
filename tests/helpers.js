import { expect } from '@playwright/test';

export const BASE_URL = 'https://eventhub.rahulshettyacademy.com';

const DEFAULT_CUSTOMER = {
  name:  'Test User',
  email: 'testuser@example.com',
  phone: '9876543210',
};

// ── Auth ───────────────────────────────────────────────────────────────────────

export async function login(page, email, password) {
  await page.goto(`${BASE_URL}/login`);
  await page.getByPlaceholder('you@email.com').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.locator('#login-btn').click();
  // Home page loads after login — "Browse Events →" link confirms successful auth
  await expect(page.getByRole('link', { name: /Browse Events/i }).first()).toBeVisible();
}

// ── Bookings ───────────────────────────────────────────────────────────────────

/**
 * Clears all bookings for the currently logged-in user. Safe to call when already empty.
 */
export async function clearBookings(page) {
  await page.goto(`${BASE_URL}/bookings`);
  const alreadyEmpty = await page.getByText('No bookings yet').isVisible().catch(() => false);
  if (alreadyEmpty) return;

  page.once('dialog', (dialog) => dialog.accept());
  await page.getByRole('button', { name: /clear all bookings/i }).click();
  await expect(page.getByText('No bookings yet')).toBeVisible();
}

/**
 * Books the first available (non-sold-out) event on the events page.
 * Leaves the page on the booking confirmation card.
 * Returns { bookingRef, eventTitle }.
 * Precondition: caller must be logged in.
 */
export async function bookEvent(page, customer = DEFAULT_CUSTOMER) {
  await page.goto(`${BASE_URL}/events`);

  // Pick the first card that has a visible "Book Now" button (not sold out)
  const firstCard = page.getByTestId('event-card').filter({
    has: page.getByTestId('book-now-btn'),
  }).first();
  await expect(firstCard).toBeVisible();

  // Capture title before navigating away
  const eventTitle = (await firstCard.locator('h3').textContent())?.trim() ?? '';
  console.log(`Booking event: "${eventTitle}"`);

  await firstCard.getByTestId('book-now-btn').click();
  await expect(page).toHaveURL(/\/events\/\d+/);

  // Fill booking form
  await page.getByLabel('Full Name').fill(customer.name);
  await page.getByTestId('customer-email').fill(customer.email);
  await page.getByPlaceholder('+91 98765 43210').fill(customer.phone);
  await page.locator('.confirm-booking-btn').click();

  // Wait for confirmation card
  const refEl = page.locator('.booking-ref').first();
  await expect(refEl).toBeVisible();
  const bookingRef = (await refEl.textContent())?.trim() ?? '';
  console.log(`Booking confirmed. Ref: ${bookingRef}`);
  return { bookingRef, eventTitle };
}

/**
 * Books the first available event, then navigates from the confirmation card to
 * its detail page via "View My Bookings" -> "View Details".
 * Returns { bookingRef, eventTitle, bookingId } — bookingId is parsed from the
 * /bookings/:id URL.
 * Precondition: caller must be logged in.
 */
export async function bookEventAndOpenDetail(page, customer = DEFAULT_CUSTOMER) {
  const { bookingRef, eventTitle } = await bookEvent(page, customer);

  await page.getByRole('link', { name: 'View My Bookings' }).click();
  const card = page.getByTestId('booking-card').filter({ hasText: bookingRef });
  await card.getByRole('link', { name: 'View Details' }).click();
  await expect(page).toHaveURL(/\/bookings\/\d+/);

  const bookingId = page.url().match(/\/bookings\/(\d+)/)?.[1];
  console.log(`Booking id: ${bookingId}`);
  return { bookingRef, eventTitle, bookingId };
}

/** Cancels the booking currently open on its detail page and waits for the redirect. */
export async function cancelCurrentBooking(page) {
  await page.getByRole('button', { name: 'Cancel Booking' }).click();
  await page.getByTestId('confirm-dialog-yes').click();
  await expect(page).toHaveURL(`${BASE_URL}/bookings`);
}
