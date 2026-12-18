type Bid = { total_cents: number; lead_days: number };

export function budgetCents(value: string) {
  if (!value) return undefined;
  const match = /^(\d{1,12})(?:\.(\d{1,2}))?$/.exec(value);
  if (!match) return NaN;
  return Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0')) || NaN;
}

export function rankQuotes<T extends Bid>(quotes: T[], weight: number, budget?: number, deadline?: number) {
  if (!Number.isInteger(weight) || weight < 0 || weight > 100) throw new RangeError('Invalid cost weight');
  const lowest = Math.min(...quotes.map(q => q.total_cents));
  const fastest = Math.min(...quotes.map(q => q.lead_days));
  return quotes.map(quote => {
    const cost = lowest / quote.total_cents;
    const speed = fastest / quote.lead_days;
    return {
      quote, cost, speed,
      score: Math.round((weight * cost + (100 - weight) * speed) * 10) / 10,
      over: budget === undefined ? 0 : Math.max(0, quote.total_cents - budget),
      late: deadline === undefined ? 0 : Math.max(0, quote.lead_days - deadline),
      premium: quote.total_cents - lowest,
      extraDays: quote.lead_days - fastest,
    };
  }).sort((a,b) => b.score - a.score);
}
