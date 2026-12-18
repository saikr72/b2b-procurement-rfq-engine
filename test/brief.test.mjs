import test from 'node:test';
import assert from 'node:assert/strict';
import { generateBrief, generateDraft } from '../src/brief.mjs';

test('email asks for the chosen concession with only one anonymized quote', async () => {
  let body;
  const quote = { supplier_id: 'private', supplier_name: 'Private', total_cents: 2105, lead_days: 8 };
  const result = await generateDraft(quote, 'delivery', 'fake', async (_, options) => {
    body = JSON.parse(options.body);
    return Response.json({ status: 'completed', output: [{ type: 'message',
      content: [{ type: 'output_text', text: 'Could you deliver sooner?' }] }] });
  });
  assert.match(body.instructions, /shorter lead time/);
  assert.deepEqual(JSON.parse(body.input), [{ label: 'Quote 1', total_cents: 2105, lead_days: 8 }]);
  assert.equal(result.paragraph, 'Could you deliver sooner?');
});

test('Astra receives only numbered totals and days', async () => {
  let body;
  const result = await generateBrief([{ supplier_name: 'Private', total_cents: 122, lead_days: 4 },
    { total_cents: 180, lead_days: 2 }], 'fake', async (_, options) => {
    body = JSON.parse(options.body);
    return Response.json({ status: 'completed', output: [{ type: 'message',
      content: [{ type: 'output_text', text: 'Quote 2 arrives sooner.' }] }] });
  });
  assert.equal(body.model, 'gpt-6.3-astra');
  assert.equal(body.store, false);
  assert.deepEqual(JSON.parse(body.input), [
    { label: 'Quote 1', total_cents: 122, lead_days: 4 },
    { label: 'Quote 2', total_cents: 180, lead_days: 2 },
  ]);
  assert.equal(result.brief, 'Quote 2 arrives sooner.');
});

test('provider errors and incomplete briefs are withheld', async () => {
  for (const response of [new Response('private', { status: 429 }), Response.json({ status: 'incomplete' })])
    await assert.rejects(generateBrief([], 'fake', async () => response), { status: 502 });
});
