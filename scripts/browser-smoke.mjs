import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright-core';

const passwords = { buyer: process.env.BUYER_PASSWORD, summit: process.env.SUMMIT_PASSWORD, harbor: process.env.HARBOR_PASSWORD };
assert.ok(Object.values(passwords).every(Boolean), 'Set the three account passwords.');
const channel = process.env.BROWSER_CHANNEL;
const browser = await chromium.launch(channel ? { channel } : {});
const base = process.env.APP_URL ?? 'http://127.0.0.1:8082';
const title = 'Loading bay fixtures';
const showcase = process.env.SHOWCASE === '1';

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
  const quote = async (price, days, file) => {
    const upload = page.getByLabel('Import quotation');
    const unit = page.getByLabel('Unit price (USD)');
    await unit.fill('99');
    await upload.setInputFiles({ name: 'broken.xlsx', mimeType: 'application/octet-stream', buffer: Buffer.from('invalid') });
    await page.getByText(/Could not identify/).waitFor();
    assert.equal(await unit.inputValue(), '99');
    await upload.setInputFiles(file);
    const apply = page.getByRole('button', { name: 'Apply to quote' });
    await apply.or(page.getByText(/Could not identify/)).waitFor();
    assert.ok(await apply.isVisible(), 'Quotation extraction failed');
    assert.equal(await unit.inputValue(), '99');
    await apply.click();
    assert.equal(await unit.inputValue(), price);
    assert.equal(await page.getByLabel('Lead time (days)').inputValue(), days);
    await page.getByRole('button', { name: 'Submit quote' }).click();
    await page.getByRole('status').getByText('Quote saved.').waitFor();
  };
  assert.equal((await page.goto(base)).status(), 200);
  assert.equal((await page.request.get(base + '/health')).status(), 200);
  await signIn('invalid-password');
  await page.getByRole('alert').getByText('Enter a valid workspace password.').waitFor();
  await signIn(passwords.buyer);
  if (showcase) {
    await mkdir('docs/images', { recursive: true });
    await page.getByRole('heading', { name: 'Warehouse safety gloves' }).waitFor();
    assert.equal(await page.getByRole('navigation').getByRole('listitem').count(), 1, 'Use a fresh demo volume');
    await page.getByRole('button', { name: 'Close quoting' }).click();
    await page.getByRole('button', { name: 'Award to Harbor Supply' }).click();
    await page.getByLabel(/Award rationale/).fill('Lowest price within our delivery window.');
    await page.getByRole('button', { name: 'Confirm award' }).click();
    await page.getByText('Awarded to Harbor Supply.').waitFor();
  }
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
  const sample = await browser.newPage();
  await sample.setContent('<p>Unit price: $18.90</p><p>Lead time: 5 days</p>');
  const buffer = await sample.pdf();
  await sample.close();
  await quote('18.90', '5', { name: 'quote.pdf', mimeType: 'application/pdf', buffer });
  await signOut();
  await signIn(passwords.harbor);
  await openRequest();
  assert.equal(await page.getByText('$472.50', { exact: false }).count(), 0);
  await quote('18.00', '8', 'test/quote.xlsx');
  await signOut();
  await signIn(passwords.buyer);
  await openRequest();
  const table = page.getByRole('table');
  await table.getByRole('cell', { name: '$450.00', exact: true }).waitFor();
  await table.getByRole('cell', { name: '$472.50', exact: true }).waitFor();
  await page.getByRole('button', { name: 'Close quoting' }).click();
  await page.getByRole('button', { name: 'Generate Astra brief' }).waitFor();
  const scores = page.getByRole('region', { name: 'Supplier scoring and risk' });
  await scores.getByText('Highest score · Summit Industrial').waitFor();
  if (showcase) {
    await scores.getByLabel('Total budget (USD)').fill('460');
    await scores.getByLabel('Lead time limit (days)').fill('6');
    await scores.getByLabel('Lead time limit (days)').blur();
    await scores.screenshot({ path: 'docs/images/scorecard.png' });
  }
  await scores.getByLabel('Total budget (USD)').fill('472.49');
  await scores.getByLabel('Lead time limit (days)').fill('6');
  await scores.getByText('$0.01 over budget').waitFor();
  await scores.getByText('2 days beyond limit').waitFor();
  await scores.getByText('No quote meets all entered limits.').waitFor();
  await scores.getByRole('slider').press('End');
  const email = page.getByRole('region', { name: 'Negotiation email' });
  await email.getByLabel('Supplier').selectOption('summit');
  await email.getByLabel('Negotiation goal').selectOption('delivery');
  await page.route('**/draft-email', route => route.fulfill({ json: { paragraph: 'Could you deliver sooner?' } }));
  await email.getByText('Draft with Astra').click();
  const body = email.getByLabel('Email body');
  assert.match(await body.inputValue(), /Summit Industrial[\s\S]*\$472\.50[\s\S]*Could you deliver sooner/);
  assert.doesNotMatch(await body.inputValue(), /Harbor|450\.00/);
  await body.fill('Reviewed draft');
  assert.equal(await body.inputValue(), 'Reviewed draft');
  await email.getByText('Discard draft').click();
  await email.getByLabel('Supplier').selectOption('harbor');
  await email.getByText('Use local template').click();
  assert.match(await body.inputValue(), /Harbor[\s\S]*shorter lead time/);
  assert.match(await scores.getByRole('article').first().innerText(), /Harbor/);
  await page.setViewportSize({ width: 390, height: 844 });
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
  await page.setViewportSize({ width: 1360, height: 900 });
  await page.getByRole('button', { name: 'Award to Summit Industrial' }).click();
  await page.getByLabel(/Award rationale/).fill('Earlier delivery for loading bay.');
  await page.getByRole('button', { name: 'Confirm award' }).click();
  await page.getByText('Awarded to Summit Industrial.').waitFor();
  const history = page.getByText('Decision history and audit trail', { exact: true });
  await history.click();
  await page.getByText('Buyer rationale · Earlier delivery for loading bay.').waitFor();
  if (showcase) await page.locator('.history').screenshot({ path: 'docs/images/history.png' });
  assert.equal(await page.getByText('Quote submitted', { exact: true }).count(), 2);
  const analytics = page.getByText('Procurement analytics and savings', { exact: true });
  await analytics.click();
  const breakdown = page.getByRole('region', { name: 'Award breakdown' });
  if (showcase) {
    await page.getByText('$1,420.50', { exact: true }).waitFor();
    await page.setViewportSize({ width: 1360, height: 960 });
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({ path: 'docs/images/dashboard.png' });
  }
  const latest = breakdown.getByRole('row').nth(1);
  assert.deepEqual((await latest.getByRole('cell').allTextContents()).slice(1),
    ['$450.00', '$472.50', '$472.50', '$0.00', '$22.50']);
  if (process.env.SCREENSHOT_PATH) await page.screenshot({ path: process.env.SCREENSHOT_PATH, fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
  await latest.getByRole('button').click();
  await page.getByRole('heading', { name: title }).waitFor();
  await signOut();
  await signIn(passwords.summit);
  await openRequest();
  await page.getByText('This request was awarded to you.').waitFor();
  assert.equal(await scores.count(), 0);
  assert.equal(await email.count(), 0);
  assert.equal(await analytics.count(), 0);
  assert.equal(await history.count(), 0);
  assert.equal(await page.getByRole('table').count(), 0);
  assert.deepEqual(errors, []);
  console.log('Browser smoke passed: sign-in, drafting, publishing, two suppliers, comparison, award, mobile and winner view.');
} finally {
  await browser.close();
}
