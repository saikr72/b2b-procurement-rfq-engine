type Offer = { supplier_id: string; supplier_name: string; total_cents: number };
type RFQ = {
  id: number; title: string; status: 'draft' | 'open' | 'closed' | 'awarded';
  awarded_supplier?: string; quotes: Offer[];
};

export function dollars(cents: bigint) {
  return '$' + (cents / 100n).toLocaleString('en-US') + '.' + String(cents % 100n).padStart(2, '0');
}

export function summarize(requests: RFQ[]) {
  const counts = { draft: 0, open: 0, closed: 0, awarded: 0 };
  const suppliers = new Map<string, { name: string; wins: number; value: bigint }>();
  const awards = [];
  let total = 0n, baseline = 0n, savings = 0n, premium = 0n;
  let competitive = 0;
  for (const request of requests) {
    counts[request.status]++;
    if (request.status !== 'awarded') continue;
    const winner = request.quotes.find(q => q.supplier_id === request.awarded_supplier);
    if (!winner) throw new Error('Award has no matching quote.');
    const value = BigInt(winner.total_cents);
    total += value;
    const supplier = suppliers.get(winner.supplier_id) ?? { name: winner.supplier_name, wins: 0, value: 0n };
    supplier.value += value;
    supplier.wins++;
    suppliers.set(winner.supplier_id, supplier);
    const prices = request.quotes.map(q => q.total_cents);
    const high = BigInt(Math.max(...prices));
    const low = BigInt(Math.min(...prices));
    const compared = prices.length > 1;
    if (compared) {
      competitive++;
      baseline += high;
      savings += high - value;
      premium += value - low;
    }
    awards.push({ request, winner, value, high, low, compared });
  }
  const allocation = [...suppliers.values()].sort((a,b) => a.value === b.value ? 0 : a.value > b.value ? -1 : 1);
  return { counts, awards, total, baseline, savings, premium, competitive, allocation };
}
