import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { test } from 'node:test';
import { actors, makeProcurement, openDatabase, unitCents } from '../src/procurement.mjs';
import { createHandler } from '../src/server.mjs';

test('parses exact USD cents and bounds price inputs', () => {
  for (const [value, cents] of [['0.01', 1], ['19.9', 1990], ['19.99', 1999], ['1000000', 100000000]]) {
    assert.equal(unitCents(value), cents);
  }
  for (const value of [0.01, '0', '1.001', '1e2', '-1', '1000000.01']) {
    assert.throws(() => unitCents(value), { status: 400 });
  }
});

test('SQLite seeds price-ordered buyer quotes and supplier-isolated views', () => {
  const db = openDatabase(':memory:');
  try {
    const engine = makeProcurement(db);
    assert.equal(db.prepare('PRAGMA user_version').get().user_version, 2);
    const buyer = engine.workspace(actors[0]).rfqs[0];
    assert.deepEqual(buyer.quotes.map(quote => [quote.supplier_id, quote.total_cents]), [['harbor', 94800], ['summit', 102000]]);
    for (const supplier of actors.slice(1)) {
      const view = engine.workspace(supplier).rfqs[0];
      assert.deepEqual(view.quotes.map(quote => quote.supplier_id), [supplier.id]);
      assert.equal('awarded_supplier' in view, false);
    }
  } finally {
    db.close();
  }
});

test('HTTP lifecycle enforces role, isolation, transitions and a single winning award', async t => {
  const db = openDatabase(':memory:');
  const environment = { BUYER_PASSWORD: 'test buyer password', SUMMIT_PASSWORD: 'test summit password', HARBOR_PASSWORD: 'test harbor password' };
  assert.throws(() => createHandler({ db, environment: { ...environment, HARBOR_PASSWORD: environment.BUYER_PASSWORD } }), /different password/);
  const send = async () => Response.json({ status: 'completed', output: [{ type: 'message',
    content: [{ type: 'output_text', text: 'Synthetic advice' }] }] });
  const server = createServer(createHandler({ db, environment, send, log() {} }));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(async () => {
    await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
    db.close();
  });
  const base = 'http://127.0.0.1:' + server.address().port;
  const request = (path, key, body) => fetch(base + '/api/' + path, {
    method: body === undefined ? 'GET' : 'POST',
    headers: key ? { Authorization: 'Bearer ' + encodeURIComponent(environment[key]), 'Content-Type': 'application/json' } : {},
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const buyer = 'BUYER_PASSWORD';
  const summit = 'SUMMIT_PASSWORD';
  const harbor = 'HARBOR_PASSWORD';
  const draft = { title: 'Dock signs', specification: 'Reflective signs for loading dock doors', quantity: 10 };
  assert.equal((await fetch(base + '/health')).status, 200);
  assert.equal((await request('workspace')).status, 401);
  assert.equal((await request('rfqs', summit, draft)).status, 403);
  assert.equal((await request('rfqs', buyer, { ...draft, quantity: 1.5 })).status, 400);
  const created = await request('rfqs', buyer, draft);
  assert.equal(created.status, 201);
  const { id } = await created.json();
  const action = (verb, account, body = {}) => request('rfqs/' + id + '/' + verb, account, body);
  const read = async account => (await (await request('workspace', account)).json()).rfqs.find(rfq => rfq.id === id);
  assert.equal(await read(summit), undefined);
  assert.equal((await action('quote', summit, { price: '1.99', lead_days: 3 })).status, 404);
  assert.equal((await action('publish', summit)).status, 403);
  assert.equal((await action('publish', buyer)).status, 200);
  assert.equal((await action('award', buyer, { supplier_id: 'summit' })).status, 409);
  assert.equal((await action('quote', buyer, { price: '1.99', lead_days: 3 })).status, 403);
  assert.equal((await action('quote', summit, { price: '1.999', lead_days: 3 })).status, 400);
  assert.equal((await action('quote', summit, { price: '2.50', lead_days: 3 })).status, 200);
  assert.equal((await action('quote', summit, { price: '1.99', lead_days: 4 })).status, 200);
  assert.equal((await action('quote', harbor, { price: '2.11', lead_days: 2 })).status, 200);
  assert.deepEqual((await read(summit)).quotes.map(quote => quote.supplier_id), ['summit']);
  assert.deepEqual((await read(buyer)).quotes.map(quote => quote.total_cents), [1990, 2110]);
  const draftEmail = { supplier_id: 'summit', goal: 'price' };
  assert.equal((await action('draft-email', buyer, draftEmail)).status, 409);
  assert.equal((await action('brief', buyer)).status, 409);
  assert.equal((await action('close', buyer)).status, 200);
  assert.equal((await action('brief', summit)).status, 403);
  assert.equal((await action('brief', buyer)).status, 503);
  assert.equal((await action('draft-email', summit, draftEmail)).status, 403);
  assert.equal((await action('draft-email', buyer, { ...draftEmail, supplier_id: 'unknown' })).status, 400);
  assert.equal((await action('draft-email', buyer, { ...draftEmail, goal: 'custom' })).status, 400);
  assert.equal((await action('draft-email', buyer, draftEmail)).status, 503);
  environment.OPENAI_API_KEY = 'synthetic-key';
  assert.equal((await action('brief', buyer)).status, 200);
  assert.equal((await action('draft-email', buyer, draftEmail)).status, 200);
  assert.equal((await action('quote', summit, { price: '1.90', lead_days: 4 })).status, 409);
  assert.equal((await action('award', buyer, { supplier_id: 'unknown' })).status, 400);
  const awards = await Promise.all(['summit', 'harbor'].map(supplier_id => action('award', buyer, { supplier_id })));
  assert.deepEqual(awards.map(response => response.status).sort(), [200, 409]);
  const winner = (await read(buyer)).awarded_supplier;
  assert.equal((await action('draft-email', buyer, draftEmail)).status, 409);
  assert.equal((await read(summit)).awarded_to_you, winner === 'summit');
  assert.equal((await read(harbor)).awarded_to_you, winner === 'harbor');
  assert.equal('awarded_supplier' in await read(harbor), false);
  const path = 'rfqs/' + id + '/history';
  assert.equal((await request(path, summit)).status, 403);
  assert.equal((await request(path, buyer, {})).status, 405);
  const events = await (await request(path, buyer)).json();
  assert.equal(events.filter(e => e.event === 'Award confirmed').length, 1);
  assert.equal(events[0].details.quote.supplier_id, winner);
  assert.equal(events.find(e => e.event === 'Quote revised').details.previous.unit_cents, 250);
  assert.equal(events.find(e => e.event === 'AI brief generated').details.brief, 'Synthetic advice');
  assert.equal(events.filter(e => e.details.status === 503).length, 2);
  assert.equal(JSON.stringify(events).includes('synthetic-key'), false);
  assert.equal(JSON.stringify(events.find(e => e.event === 'AI email draft generated')).includes('Synthetic advice'), false);
});
