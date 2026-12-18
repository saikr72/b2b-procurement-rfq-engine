import test from 'node:test';
import assert from 'node:assert/strict';
import { extract } from '../web/extract.ts';

test('reads a two-column PDF header and rejects conflicting currency', () => {
  assert.deepEqual(extract([['Unit price Lead time'], ['$18.90 5 days']]), { price: '18.90', days: '5' });
  assert.throws(() => extract([['Currency: CAD'], ['Unit price: $20'], ['Lead time: 3 days']]));
});

test('reads labeled USD amounts and day counts', () => {
  assert.deepEqual(extract([['Unit price', '$1,200.05'], ['Lead time (days)', '4']]),
    { price: '1200.05', days: '4' });
});

test('rejects missing, conflicting, imprecise and out-of-range fields', () => {
  for (const value of ['0','1.002','€20','1000001','10-20'])
    assert.throws(() => extract([['Unit price', value], ['Lead time', '3']]));
  for (const value of ['0','366','1 week','3-5 days'])
    assert.throws(() => extract([['Unit price', '10'], ['Lead time', value]]));
  assert.throws(() => extract([['Total', '200'], ['Lead time', '4']]));
  assert.throws(() => extract([['Unit price','Lead time'],['10','2'],['11','3']]));
});
