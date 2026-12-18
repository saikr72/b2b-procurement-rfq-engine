import { ApiError } from './procurement.mjs';

export const model = 'gpt-6.3-astra';

export async function generateBrief(quotes, key, send = fetch) {
  const instructions = 'Write a plain text buyer brief under 100 words. Use the supplied Quote labels. Compare cost versus speed, give conditional advice for budget and urgent buyers, and suggest one negotiation question. Totals are USD cents. Do not invent terms, quality or reliability. Never claim an award.';
  return { brief: await generateText(quotes, instructions, key, send) };
}

export async function generateDraft(quote, goal, key, send = fetch) {
  const goals = { price: 'a lower total price', delivery: 'a shorter lead time', both: 'a lower total price and a shorter lead time' };
  if (typeof goal !== 'string' || !Object.hasOwn(goals, goal)) throw new ApiError(400, 'Choose a negotiation goal.');
  const instructions = 'Write only the middle paragraph of a polite procurement negotiation email asking the supplier for ' +
    goals[goal] + '. Ask for written confirmation of revised terms. Use plain text under 80 words. The buyer adds the subject, greeting, existing terms and signature separately. Do not include numbers, quote labels, placeholders, deadlines, names, other bids, promises or award claims.';
  return { paragraph: await generateText([quote], instructions, key, send) };
}

async function generateText(quotes, instructions, key, send) {
  if (!key?.trim()) throw new ApiError(503, 'Astra is disabled. Configure OPENAI_API_KEY on the server.');
  const input = quotes.map(({ total_cents, lead_days }, index) => ({
    label: 'Quote ' + (index + 1), total_cents, lead_days,
  }));
  try {
    const response = await send('https://api.openai.com/v1/responses', {
      method: 'POST', signal: AbortSignal.timeout(30000),
      headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model, store: false, max_output_tokens: 1500,
        instructions,
        input: JSON.stringify(input),
      }),
    });
    if (!response.ok) throw new Error();
    const result = await response.json();
    const brief = result.output?.find(item => item.type === 'message')?.content
      ?.find(part => part.type === 'output_text')?.text?.trim();
    if (result.status !== 'completed' || !brief || brief.length > 2000) throw new Error();
    return brief;
  } catch {
    throw new ApiError(502, 'Astra could not generate text. Check API access or try again later.');
  }
}
