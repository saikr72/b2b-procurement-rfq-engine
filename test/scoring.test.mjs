import test from 'node:test';
import assert from 'node:assert/strict';
import { budgetCents, rankQuotes } from '../web/scoring.ts';

const cheap = { total_cents: 10000, lead_days: 8 };
const fast = { total_cents: 20000, lead_days: 4 };
const quotes = [cheap, fast];

test('weight changes flip ranking without changing quote order', () => {
  assert.deepEqual(rankQuotes(quotes, 60).map(row => row.score), [80, 70]);
  assert.equal(rankQuotes(quotes, 0)[0].quote, fast);
  assert.equal(rankQuotes(quotes, 100)[0].quote, cheap);
  assert.deepEqual(rankQuotes(quotes, 50).map(row => row.score), [75, 75]);
  assert.equal(quotes[0], cheap);
  for (const invalid of [-1, 101, NaN, 1.5]) assert.throws(() => rankQuotes(quotes, invalid));
});

test('limits are inclusive and flag even a top ranked quote', () => {
  const [first, second] = rankQuotes(quotes, 0, budgetCents('199.99'), 4);
  assert.equal(first.over, 1);
  assert.equal(first.late, 0);
  assert.equal(second.late, 4);
  assert.equal(second.over, 0);
  assert.equal(rankQuotes([cheap], 60, 10000)[0].over, 0);
  assert.deepEqual(rankQuotes([], 60), []);
});

test('optional budget uses exact cents', () => {
  assert.equal(budgetCents(''), undefined);
  assert.equal(budgetCents('100000000000.00'), 10000000000000);
  assert.equal(budgetCents('1.1'), 110);
  for (const value of ['0', '-3', '10.005', '1e3']) assert.ok(Number.isNaN(budgetCents(value)));
});
