import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

const passwords = { buyer: process.env.BUYER_PASSWORD, summit: process.env.SUMMIT_PASSWORD, harbor: process.env.HARBOR_PASSWORD };
assert.ok(Object.values(passwords).every(Boolean), 'Set the three account passwords.');
const channel = process.env.BROWSER_CHANNEL;
const browser = await chromium.launch(channel ? { channel } : {});
const base = process.env.APP_URL ?? 'http://127.0.0.1:8082';
const title = 'Loading bay fixtures';

try {
  const page = await browser.newPage({ viewport: { width: 1360, height: 900 } });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const signIn = async password => {
    await page.getByLabel('Workspace password').fill(password);
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  };
  const signOut = async () => {
    await page.getByRole('button', { name: 'Sign out' }).click();
    await page.getByRole('heading', { name: 'Procurement workspace' }).waitFor();
  };
  const openRequest = async () => {
    await page.getByRole('navigation', { name: 'Requests' }).getByRole('button', { name: title }).first().click();
    await page.getByRole('heading', { name: title }).waitFor();
  };
  const quote = async (price, days) => {
    await page.getByLabel('Unit price (USD)').fill(price);
    await page.getByLabel('Lead time (days)').fill(days);
    await page.getByRole('button', { name: 'Submit quote' }).click();
    await page.getByRole('status').getByText('Quote saved.').waitFor();
  };
  assert.equal((await page.goto(base)).status(), 200);
  assert.equal((await page.request.get(base + '/health')).status(), 200);
  await signIn('invalid-password');
  await page.getByRole('alert').getByText('Enter a valid workspace password.').waitFor();
  await signIn(passwords.buyer);
  await page.getByRole('button', { name: 'New request' }).click();
  await page.getByLabel('Item title').fill(title);
  await page.getByLabel('Specification').fill('Powder-coated steel fixtures for sheltered loading bays.');
  await page.getByLabel('Quantity').fill('25');
  await page.getByRole('button', { name: 'Save draft' }).click();
  await page.getByRole('heading', { name: title }).waitFor();
  await page.getByRole('button', { name: 'Publish request' }).click();
  await page.getByRole('status').getByText('Request published.').waitFor();
  await signOut();
  await signIn(passwords.summit);
  await openRequest();
  await quote('18.90', '5');
  await signOut();
  await signIn(passwords.harbor);
  await openRequest();
  assert.equal(await page.getByText('$472.50', { exact: false }).count(), 0);
  await quote('18.00', '8');
  await signOut();
  await signIn(passwords.buyer);
  await openRequest();
  const table = page.getByRole('table');
  await table.getByRole('cell', { name: '$450.00', exact: true }).waitFor();
  await table.getByRole('cell', { name: '$472.50', exact: true }).waitFor();
  await page.getByRole('button', { name: 'Close quoting' }).click();
  await page.getByRole('button', { name: 'Award to Summit Industrial' }).click();
  await page.getByRole('button', { name: 'Confirm award' }).click();
  await page.getByText('Awarded to Summit Industrial.').waitFor();
  if (process.env.SCREENSHOT_PATH) await page.screenshot({ path: process.env.SCREENSHOT_PATH, fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
  await signOut();
  await signIn(passwords.summit);
  await openRequest();
  await page.getByText('This request was awarded to you.').waitFor();
  assert.equal(await page.getByRole('table').count(), 0);
  assert.deepEqual(errors, []);
  console.log('Browser smoke passed: sign-in, drafting, publishing, two suppliers, comparison, award, mobile and winner view.');
} finally {
  await browser.close();
}
