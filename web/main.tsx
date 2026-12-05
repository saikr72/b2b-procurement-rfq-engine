import { useState, type FormEvent } from 'react';
import { createRoot } from 'react-dom/client';
import './style.css';

type Quote = { supplier_id: string; supplier_name: string; unit_cents: number; total_cents: number; lead_days: number };
type Request = {
  id: number; title: string; specification: string; quantity: number;
  status: 'draft' | 'open' | 'closed' | 'awarded'; quotes: Quote[];
  awarded_supplier?: string; awarded_to_you?: boolean;
};
type Workspace = { actor: { id: string; name: string; role: 'buyer' | 'supplier' }; rfqs: Request[] };
const format = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
const money = (cents: number) => format.format(cents / 100);
const statusText = { draft: 'Draft', open: 'Open for quotes', closed: 'Closed', awarded: 'Awarded' };

async function api<T>(path: string, password: string, body?: object): Promise<T> {
  const headers = { Authorization: 'Bearer ' + encodeURIComponent(password) };
  const response = await fetch('/api/' + path, body === undefined ? { headers } : {
    method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error ?? 'The request could not be completed.');
  return result;
}

function App() {
  const [password, setPassword] = useState('');
  const [session, setSession] = useState('');
  const [workspace, setWorkspace] = useState<Workspace>();
  const [selected, setSelected] = useState<number>();
  const [creating, setCreating] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [proposed, setProposed] = useState<Quote>();
  const buyer = workspace?.actor.role === 'buyer';
  const rfq = workspace?.rfqs.find(item => item.id === selected);

  async function run(operation: () => Promise<void>) {
    setBusy(true);
    setError('');
    setNotice('');
    try { await operation(); }
    catch (failure) { setError(failure instanceof Error ? failure.message : 'The request could not be completed.'); }
    finally { setBusy(false); }
  }

  function select(id?: number, newRequest = false) {
    setSelected(id);
    setCreating(newRequest);
    setError('');
    setNotice('');
    setProposed(undefined);
    requestAnimationFrame(() => document.getElementById('request-title')?.focus());
  }

  function unlock(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void run(async () => {
      const next = await api<Workspace>('workspace', password);
      setWorkspace(next);
      setSession(password);
      setPassword('');
      select(next.rfqs[0]?.id);
    });
  }

  function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    void run(async () => {
      const result = await api<Workspace & { id: number }>('rfqs', session, {
        title: fields.get('title'), specification: fields.get('specification'), quantity: Number(fields.get('quantity')),
      });
      setWorkspace(result);
      select(result.id);
      setNotice('Draft created.');
    });
  }

  function change(id: number, action: 'publish' | 'close' | 'award' | 'quote', message: string, data = {}) {
    void run(async () => {
      const next = await api<Workspace>('rfqs/' + id + '/' + action, session, data);
      setWorkspace(next);
      setProposed(undefined);
      setNotice(message);
    });
  }

  function refresh() {
    void run(async () => {
      const next = await api<Workspace>('workspace', session);
      setWorkspace(next);
      if (!creating && !next.rfqs.some(item => item.id === selected)) setSelected(next.rfqs[0]?.id);
      setProposed(undefined);
      setNotice('Requests refreshed.');
    });
  }

  return <>
    <header><div><span className="brand">Supply Desk</span>
      {workspace && <div className="account"><span>{workspace.actor.name}</span>
        <button className="outline" disabled={busy} onClick={() => {
          setWorkspace(undefined); setSession(''); select();
        }}>Sign out</button></div>}
    </div></header>
    <main>
      {!workspace ? <div className="login">
        <h1>Procurement workspace</h1>
        <p>Sign in with your buyer or supplier password.</p>
        {error && <p className="error" role="alert">{error}</p>}
        <form onSubmit={unlock}>
          <label htmlFor="password">Workspace password</label>
          <input id="password" type="password" required autoComplete="current-password" disabled={busy}
            value={password} onChange={event => setPassword(event.target.value)} />
          <button disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
        </form>
      </div> : <>
        <div className="page-heading"><h1>Requests for quote</h1>
          <button className="outline" disabled={busy} onClick={refresh}>Refresh requests</button>
        </div>
        {error && <p className="error" role="alert">{error}</p>}
        {notice && <p className="notice" role="status">{notice}</p>}
        <div className="desk">
          <nav aria-label="Requests">
            {buyer && <button className="new" disabled={busy} onClick={() => select(undefined, true)}>New request</button>}
            <ul>{workspace.rfqs.map(item => <li key={item.id}>
              <button className="request-link" aria-current={item.id === selected ? 'true' : undefined}
                disabled={busy} onClick={() => select(item.id)}>
                <span>{item.title}</span><small>{statusText[item.status]}</small>
              </button>
            </li>)}</ul>
          </nav>
          <section className="panel" aria-labelledby="request-title">
            {creating ? <>
              <h2 id="request-title" tabIndex={-1}>New request</h2>
              <form onSubmit={create}>
                <label htmlFor="title">Item title</label>
                <input id="title" name="title" required minLength={3} maxLength={100} disabled={busy} />
                <label htmlFor="specification">Specification</label>
                <textarea id="specification" name="specification" rows={5} required minLength={5} maxLength={1500} disabled={busy} />
                <label htmlFor="quantity">Quantity</label>
                <input id="quantity" name="quantity" type="number" min={1} max={100000} step={1} required disabled={busy} />
                <button disabled={busy}>{busy ? 'Saving…' : 'Save draft'}</button>
              </form>
            </> : rfq ? <>
              <p className="status">{statusText[rfq.status]}</p>
              <h2 id="request-title" tabIndex={-1}>{rfq.title}</h2>
              <dl><div><dt>Request</dt><dd>RFQ-{String(rfq.id).padStart(3, '0')}</dd></div>
                <div><dt>Quantity</dt><dd>{rfq.quantity.toLocaleString('en-US')} units</dd></div></dl>
              <p className="spec">{rfq.specification}</p>
              {buyer ? <>
                {rfq.status === 'draft' && <button disabled={busy} onClick={() => change(rfq.id, 'publish', 'Request published.')}>Publish request</button>}
                {rfq.status === 'open' && <button disabled={busy} onClick={() => change(rfq.id, 'close', 'Quote submissions closed.')}>Close quoting</button>}
                {rfq.status === 'awarded' && <p className="notice">
                  Awarded to {rfq.quotes.find(quote => quote.supplier_id === rfq.awarded_supplier)?.supplier_name}.
                </p>}
                {rfq.status !== 'draft' && <section className="comparison" aria-labelledby="comparison">
                  <h3 id="comparison">Quote comparison</h3>
                  {rfq.quotes.length ? <div className="table-frame" tabIndex={0} role="region" aria-label="Supplier prices and lead times">
                    <table><thead><tr><th scope="col">Supplier</th><th scope="col">Unit price</th>
                      <th scope="col">Total</th><th scope="col">Lead time</th>{rfq.status === 'closed' && <th scope="col">Award</th>}</tr></thead>
                      <tbody>{rfq.quotes.map(quote => <tr key={quote.supplier_id}>
                        <th scope="row">{quote.supplier_name}</th><td>{money(quote.unit_cents)}</td>
                        <td>{money(quote.total_cents)}</td><td>{quote.lead_days} days</td>
                        {rfq.status === 'closed' && <td><button className="outline" disabled={busy || !!proposed}
                          onClick={() => setProposed(quote)}>Award to {quote.supplier_name}</button></td>}
                      </tr>)}</tbody>
                    </table>
                  </div> : <p>No quotes have been submitted.</p>}
                  {proposed && <div className="confirm">
                    <p>Award this request to {proposed.supplier_name} for {money(proposed.total_cents)}?</p>
                    <button disabled={busy} onClick={() => change(rfq.id, 'award', 'Award recorded.', { supplier_id: proposed.supplier_id })}>Confirm award</button>
                    <button className="outline" disabled={busy} onClick={() => setProposed(undefined)}>Cancel</button>
                  </div>}
                </section>}
              </> : <>
                <h3>Your quote</h3>
                {rfq.status === 'awarded' && <p className="notice">{rfq.awarded_to_you ? 'This request was awarded to you.' : 'This request was awarded to another supplier.'}</p>}
                {rfq.quotes[0] && <p>{money(rfq.quotes[0].unit_cents)} per unit · {money(rfq.quotes[0].total_cents)} total · {rfq.quotes[0].lead_days} days</p>}
                {rfq.status === 'open' ? <form key={rfq.id} onSubmit={event => {
                  event.preventDefault();
                  const fields = new FormData(event.currentTarget);
                  change(rfq.id, 'quote', 'Quote saved.', { price: fields.get('price'), lead_days: Number(fields.get('lead')) });
                }}>
                  <div className="quote-fields"><div><label htmlFor="price">Unit price (USD)</label>
                    <input id="price" name="price" type="number" min=".01" max="1000000" step=".01" required disabled={busy}
                      defaultValue={rfq.quotes[0] ? (rfq.quotes[0].unit_cents / 100).toFixed(2) : ''} /></div>
                    <div><label htmlFor="lead">Lead time (days)</label>
                    <input id="lead" name="lead" type="number" min="1" max="365" step="1" required disabled={busy} defaultValue={rfq.quotes[0]?.lead_days} /></div>
                  </div>
                  <button disabled={busy}>{rfq.quotes.length ? 'Update quote' : 'Submit quote'}</button>
                </form> : !rfq.quotes.length && <p>You did not submit a quote for this request.</p>}
              </>}
            </> : <h2 id="request-title" tabIndex={-1}>No requests to display</h2>}
          </section>
        </div>
      </>}
    </main>
  </>;
}

createRoot(document.getElementById('root')!).render(<App />);
