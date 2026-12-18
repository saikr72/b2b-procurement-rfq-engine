import { extract } from './extract';

export async function readQuotation(file: File) {
  if (!file.size || file.size > 5 * 1024 * 1024) throw new Error();
  if (/\.xlsx$/i.test(file.name)) {
    const { default: read } = await import('read-excel-file/browser');
    const sheets = await read(file);
    if (sheets.length !== 1 || sheets[0].data.length > 500) throw new Error();
    return extract(sheets[0].data.map(row => row.map(value => String(value ?? '').trim())));
  }
  if (!/\.pdf$/i.test(file.name)) throw new Error();
  const pdf = await import('pdfjs-dist');
  pdf.GlobalWorkerOptions.workerSrc = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default;
  const task = pdf.getDocument({ data: await file.arrayBuffer(), useWorkerFetch: false });
  try {
    const doc = await task.promise;
    if (doc.numPages > 10) throw new Error();
    const rows: string[][] = [];
    for (let i = 1; i <= doc.numPages; i++) {
      const page = await doc.getPage(i);
      const { items } = await page.getTextContent();
      let y = Infinity;
      for (const item of items) {
        if (!('str' in item) || !item.str.trim()) continue;
        if (Math.abs(item.transform[5] - y) > 2) rows.push([]);
        y = item.transform[5];
        rows[rows.length-1].push(item.str.trim());
      }
    }
    return extract(rows);
  } finally { await task.destroy(); }
}
