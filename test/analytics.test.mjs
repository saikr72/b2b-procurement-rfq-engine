import test from 'node:test';
import assert from 'node:assert/strict';
import { summarize, dollars } from '../web/analytics.ts';

function award(a, b, winner = 'A') {
  const quotes = [{ supplier_id: 'A', supplier_name: 'Alpha', total_cents: a }];
  if (b) quotes.push({ supplier_id: 'B', supplier_name: 'Beta', total_cents: b });
  return { status: 'awarded', awarded_supplier: winner, quotes };
}

test('pipeline includes unawarded requests without counting their quotes as spend', () => {
  const data = summarize(['open','draft','closed'].map(status => ({ ...award(100,200), status })));
  assert.deepEqual(data.counts, { open: 1, draft: 1, closed: 1, awarded: 0 });
  assert.equal(data.total, 0n);
  assert.deepEqual(summarize([]).allocation, []);
});

test('competitive baseline excludes single bids, preserves ties and separates premiums', () => {
  const data = summarize([award(100,201), award(100,200,'B'), award(50,50), award(500)]);
  assert.equal(data.competitive, 3);
  assert.equal(data.baseline, 451n);
  assert.equal(data.savings, 101n);
  assert.equal(data.premium, 100n);
  assert.equal(data.total, 850n);
  assert.deepEqual(data.allocation, [{ name: 'Alpha', wins: 3, value: 650n }, { name: 'Beta', wins: 1, value: 200n }]);
});

test('aggregate dollars remain exact beyond safe integer cents', () => {
  const data = summarize([...Array(1000).fill(award(10000000000000)), award(1)]);
  assert.equal(dollars(data.total), '$100,000,000,000,000.01');
});
