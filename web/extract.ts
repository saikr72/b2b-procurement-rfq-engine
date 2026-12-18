export function extract(rows: string[][]) {
  const prices = new Set<string>();
  const days = new Set<number>();
  const priceLabel = /^unit (?:price|cost)(?:\s*\(?USD\)?)?\s*:?$/i;
  const leadLabel = /^(?:lead|delivery) time(?:\s*\(?days\)?)?\s*:?$/i;
  function price(value: string) {
    const match = /^(?:USD\s*)?\$?\s*(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,2}))?(?:\s*USD)?$/i.exec(value);
    if (!match) throw new Error();
    const cents = Number(match[1].replaceAll(',', '')) * 100 + Number((match[2] ?? '').padEnd(2, '0'));
    if (cents < 1 || cents > 100000000) throw new Error();
    prices.add((cents / 100).toFixed(2));
  }
  function lead(value: string) {
    const match = /^(\d{1,3})(?:\s*days?)?$/i.exec(value);
    if (!match || +match[1] < 1 || +match[1] > 365) throw new Error();
    days.add(+match[1]);
  }
  const text = rows.map(row => row.join(' ').trim().replace(/\s+/g, ' '));
  if (text.some(line => /[€£¥₹]|\b(?:EUR|GBP|CAD|AUD|JPY|INR|CNY|NZD|CHF|MXN)\b/i.test(line))) throw new Error();
  for (const [index, row] of rows.entries()) {
    const line = text[index];
    if (row.length === 1 && /^unit (?:price|cost)(?: \(USD\))? (?:lead|delivery) time(?: \(days\))?$/i.test(line)) {
      const values = /^(.*?) (\d{1,3}(?: days?)?)$/i.exec(text[index+1] ?? '');
      if (!values || /^\$?\d/.test(text[index+2] ?? '')) throw new Error();
      price(values[1]);
      lead(values[2]);
      continue;
    }
    const p = row.findIndex(cell => priceLabel.test(cell));
    const d = row.findIndex(cell => leadLabel.test(cell));
    if (p >= 0 && d >= 0 && rows[index+1]?.[p] && rows[index+1]?.[d]) {
      for (const values of rows.slice(index+1)) {
        if (!values[p] && !values[d]) break;
        price(values[p]);
        lead(values[d]);
      }
      break;
    }
    const cost = /^unit (?:price|cost)(?:\s*\(USD\))?\s*:?\s*(.+)$/i.exec(line);
    const time = /^(?:lead|delivery) time(?:\s*\(days\))?\s*:?\s*(.+)$/i.exec(line);
    if (cost) price(cost[1]);
    if (time) lead(time[1]);
  }
  if (prices.size !== 1 || days.size !== 1) throw new Error();
  return { price: [...prices][0], days: String([...days][0]) };
}
