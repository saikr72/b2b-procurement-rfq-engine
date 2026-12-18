import { useState, type FormEvent } from 'react';
import { createRoot } from 'react-dom/client';
import { dollars, summarize } from './analytics';
import { budgetCents, rankQuotes } from './scoring';
import { readQuotation } from './quotation';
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

type Evidence = Pick<Quote, 'supplier_id' | 'unit_cents' | 'lead_days'>;
type AuditEvent = {
  id: number; created_at: string; actor: string; event: string;
  details: { model?: string; brief?: string; goal?: string; status?: number; reason?: string;
    quote?: Evidence; previous?: Evidence; quotes?: Evidence[] };
};

function History({ rfq, session }: { rfq: Request; session: string }) {
  const [events, setEvents] = useState<AuditEvent[]>();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const name = (id: string) => id === 'buyer' ? 'Procurement team' :
    rfq.quotes.find(q => q.supplier_id === id)?.supplier_name ?? id;
  const terms = (q: Evidence) => name(q.supplier_id) + ' · ' + money(q.unit_cents * rfq.quantity) +
    ' total · ' + q.lead_days + (q.lead_days === 1 ? ' day' : ' days');
  async function load() {
    if (loading) return;
    setLoading(true);
    setError('');
    try { setEvents(await api<AuditEvent[]>('rfqs/' + rfq.id + '/history', session)); }
    catch { setError('Could not load decision history. Try refreshing.'); }
    finally { setLoading(false); }
  }
  return <details className="history" onToggle={event => { if (event.currentTarget.open) void load(); }}>
    <summary>Decision history and audit trail</summary>
    <p>Newest first. AI suggestions are advisory. History starts when tracking was enabled.</p>
    <button className="outline" disabled={loading} onClick={load}>{loading ? 'Loading…' : 'Refresh history'}</button>
    {error && <p role="alert">{error}</p>}
    {events?.length === 0 && <p>No recorded events for this request.</p>}
    <ol>{events?.map(({id, event, actor, created_at, details: d}) =>
      <li key={id}>
        <strong>{event}</strong> · {name(actor)}
        <small>#{id} · <time dateTime={created_at}>{new Date(created_at).toLocaleString()}</time> {d.model}</small>
        {d.previous && <div>Previous · {terms(d.previous)}</div>}
        {d.quote && <div>{terms(d.quote)}</div>}
        {d.goal && <div>Negotiation goal · {d.goal}</div>}
        {d.quotes?.map((q,i) => <div key={q.supplier_id}>Quote {i+1} · {terms(q)}</div>)}
        {d.status && <div>{d.status === 503 ? 'API key not configured' : 'Generation failed'}</div>}
        {d.brief && <p className="spec">{d.brief}</p>}
        {d.reason && <p className="spec">Buyer rationale · {d.reason}</p>}
      </li>)}</ol>
  </details>;
}

function Dashboard({ requests, open, busy }: { requests: Request[]; open: (id: number) => void; busy: boolean }) {
  const { counts, awards, total, baseline, savings, premium, competitive, allocation } = summarize(requests);
  return <details className="dashboard">
    <summary>Procurement analytics and savings</summary>
    <div className="pipeline" aria-label="Request counts">
      {(Object.keys(counts) as Request['status'][]).map(status =>
        <span key={status}>{statusText[status]} <strong>{counts[status]}</strong></span>)}
    </div>
    {!awards.length ? <p>Award a request to see supplier shares and quote comparisons.</p> : <>
      <div className="metrics">
        <div>Award value<strong>{dollars(total)}</strong>{awards.length} {awards.length === 1 ? 'award' : 'awards'}</div>
        <div>Estimated savings<strong>{competitive ? dollars(savings) : '—'}</strong>
          {competitive ? (100 * Number(savings) / Number(baseline)).toFixed(1) + '% vs highest quotes' : 'No competing quotes'}</div>
        <div>Premium over lowest<strong>{competitive ? dollars(premium) : '—'}</strong>
          {competitive} of {awards.length} awards compared</div>
      </div>
      <p className="benchmark">Savings use the highest quote as a baseline. Premiums use the lowest.
        Both exclude single offers. Actual payments may differ.</p>
      <h3>Share of award value</h3>
      {allocation.map(row => {
        const share = Number(row.value) / Number(total);
        return <div className="allocation" key={row.name}>
          <span>{row.name} · {row.wins} {row.wins === 1 ? 'award' : 'awards'}</span>
          <progress aria-label={row.name + ' share'} value={share} max="1" />
          <strong>{dollars(row.value)} · {(100*share).toFixed(1)}%</strong>
        </div>;
      })}
      <h3>Award breakdown</h3>
      <div className="table-frame" tabIndex={0} role="region" aria-label="Award breakdown">
        <table><thead><tr>{['Request','Supplier','Lowest','Award','Highest','Est. savings','Premium'].map(name =>
          <th scope="col" key={name}>{name}</th>)}</tr></thead>
          <tbody>{awards.map(({request, winner, value, high, low, compared}) =>
            <tr key={request.id}>
              <th scope="row"><button className="outline" disabled={busy} onClick={event => {
                event.currentTarget.closest('details')?.removeAttribute('open');
                open(request.id);
              }}>RFQ-{String(request.id).padStart(3,'0')} · {request.title}</button></th>
              <td>{winner.supplier_name}</td><td>{compared ? dollars(low) : '—'}</td>
              <td>{dollars(value)}</td><td>{compared ? dollars(high) : '—'}</td>
              <td>{compared ? dollars(high-value) : '—'}</td><td>{compared ? dollars(value-low) : '—'}</td>
            </tr>)}</tbody>
        </table>
      </div>
    </>}
  </details>;
}

function Negotiation({ rfq, session }: { rfq: Request; session: string }) {
  const [supplier, setSupplier] = useState(rfq.quotes[0].supplier_id);
  const [goal, setGoal] = useState('price');
  const [draft, setDraft] = useState<{ subject: string; body: string; source: string }>();
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState('');
  const quote = rfq.quotes.find(q => q.supplier_id === supplier)!;
  const reference = 'RFQ-' + String(rfq.id).padStart(3, '0');
  async function compose(ai: boolean) {
    setMessage('');
    setPending(true);
    try {
      const ask = goal === 'price' ? 'a lower price' : goal === 'delivery' ? 'a shorter lead time' : 'a lower price and a shorter lead time';
      const paragraph = ai ? (await api<{ paragraph: string }>('rfqs/' + rfq.id + '/draft-email', session,
        { supplier_id: supplier, goal })).paragraph :
        'Could you offer ' + ask + '? Please confirm any revised terms in writing.';
      setDraft({
        source: ai ? 'GPT-6.3 Astra' : 'Local template',
        subject: 'Request for revised terms · ' + reference + ' · ' + rfq.title,
        body: ['Hello ' + quote.supplier_name + ' team,',
          'Thank you for quoting ' + money(quote.total_cents) + ' for ' + rfq.quantity + ' units with a lead time of ' +
          quote.lead_days + (quote.lead_days === 1 ? ' day.' : ' days.'),
          paragraph, 'This request does not constitute an award.', 'Best regards,\nProcurement team'].join('\n\n'),
      });
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Draft unavailable.');
    } finally { setPending(false); }
  }
  async function copy() {
    if (!draft) return;
    try {
      await navigator.clipboard.writeText('Subject: ' + draft.subject + '\n\n' + draft.body);
      setMessage('Copied subject and body.');
    } catch { setMessage('Clipboard unavailable. Select and copy the text manually.'); }
  }
  return <section className="intelligence negotiation" aria-labelledby="email-heading">
    <h3 id="email-heading">Negotiation email</h3>
    <div className="quote-fields">
      <div><label htmlFor="recipient">Supplier</label>
        <select id="recipient" value={supplier} disabled={pending || !!draft} onChange={e => setSupplier(e.target.value)}>
          {rfq.quotes.map(q => <option key={q.supplier_id} value={q.supplier_id}>{q.supplier_name}</option>)}
        </select></div>
      <div><label htmlFor="goal">Negotiation goal</label>
        <select id="goal" value={goal} disabled={pending || !!draft} onChange={e => setGoal(e.target.value)}>
          <option value="price">Lower price</option><option value="delivery">Faster delivery</option>
          <option value="both">Price and delivery</option>
        </select></div>
    </div>
    {draft ? <>
      <p>{draft.source} · Review before copying. Drafts are never sent and clear when you leave this request or award it.</p>
      <label htmlFor="subject">Email subject</label>
      <input id="subject" value={draft.subject} onChange={e => { setMessage(''); setDraft({...draft, subject: e.target.value}); }} />
      <label htmlFor="body">Email body</label>
      <textarea id="body" rows={12} value={draft.body} onChange={e => { setMessage(''); setDraft({...draft, body: e.target.value}); }} />
      <button onClick={copy} disabled={!draft.subject.trim() || !draft.body.trim()}>Copy email</button>
      <button className="outline" onClick={() => { setDraft(undefined); setMessage(''); }}>Discard draft</button>
    </> : <>
      <p>Astra uses the goal and sends only this offer’s numbered total and lead time to OpenAI. API charges may apply. The template works locally.</p>
      <button disabled={pending} onClick={() => compose(true)}>{pending ? 'Drafting…' : 'Draft with Astra'}</button>
      <button disabled={pending} className="outline" onClick={() => compose(false)}>Use local template</button>
    </>}
    <div role="status">{message}</div>
  </section>;
}

function Scorecard({ quotes }: { quotes: Quote[] }) {
  const [weight, setWeight] = useState(60);
  const [budget, setBudget] = useState('');
  const [target, setTarget] = useState('');
  const cents = budgetCents(budget);
  const invalidBudget = Number.isNaN(cents);
  const invalidDays = !!target && (!/^\d{1,3}$/.test(target) || +target < 1 || +target > 365);
  const limits = !!(budget || target);
  const scores = rankQuotes(quotes, weight, cents, target ? Number(target) : undefined);
  const leaders = scores.filter(row => row.score === scores[0].score);
  return <section className="scorecard" aria-labelledby="score-heading">
    <h3 id="score-heading">Supplier scoring and risk</h3>
    <label htmlFor="weight">Cost weight {weight}% · Delivery weight {100-weight}%</label>
    <input id="weight" type="range" min="0" max="100" value={weight}
      aria-valuetext={weight + '% cost, ' + (100-weight) + '% delivery'}
      onChange={event => setWeight(Number(event.target.value))} />
    <div className="quote-fields">
      <div><label htmlFor="budget">Total budget (USD)</label>
        <input id="budget" inputMode="decimal" placeholder="Optional" value={budget}
          aria-invalid={invalidBudget} onChange={event => setBudget(event.target.value)} /></div>
      <div><label htmlFor="target">Lead time limit (days)</label>
        <input id="target" inputMode="numeric" placeholder="Optional" value={target}
          aria-invalid={invalidDays} onChange={event => setTarget(event.target.value)} /></div>
    </div>
    {invalidBudget && <p className="error" role="alert">Enter a positive USD amount with up to two decimal places, such as 500.00.</p>}
    {invalidDays && <p className="error" role="alert">Enter 1 to 365 whole days.</p>}
    {!invalidBudget && !invalidDays && <>
      <p className="leader" aria-live="polite">{quotes.length === 1 ? 'Only one offer. No competing quote to compare.' :
        (leaders.length > 1 ? 'Tied for first · ' : 'Highest score · ') +
        leaders.map(row => row.quote.supplier_name).join(', ')}</p>
      {limits && scores.every(row => row.over || row.late) &&
        <p className="risk">No quote meets all entered limits.</p>}
      {scores.map(({quote, score, cost, speed, over, late, premium, extraDays}) =>
        <article key={quote.supplier_id}>
          <strong>{quote.supplier_name}</strong>
          {quotes.length > 1 && <>
            <b>{score.toFixed(1)} / 100</b>
            <meter aria-label={quote.supplier_name + ' weighted score'} max="100" value={score} />
            <div>Cost {(cost*100).toFixed(1)} · Delivery {(speed*100).toFixed(1)}</div>
            <div>{premium ? money(premium) + ' above lowest' : 'Lowest cost'} · {extraDays ?
              extraDays + (extraDays === 1 ? ' day' : ' days') + ' slower' : 'Fastest delivery'}</div>
          </>}
          {over > 0 && <div className="risk">{money(over)} over budget</div>}
          {late > 0 && <div className="risk">{late} {late === 1 ? 'day' : 'days'} beyond limit</div>}
          {limits && !over && !late && <div>Within entered limits</div>}
        </article>)}
    </>}
    <details><summary>How scores and limits work</summary>
      Each score combines the lowest total divided by this total and the shortest lead time
      divided by this lead time, using the weights above. Scores tie at one decimal place.
      Limits flag risks independently of rank. Settings reset when you leave this request.
      Astra reviews the original quotes without these settings.
    </details>
  </section>;
}

function Intelligence({ rfq, session }: { rfq: Request; session: string }) {
  const [brief, setBrief] = useState('');
  const [loading, setLoading] = useState(false);
  const [failure, setFailure] = useState('');
  const low = [...rfq.quotes].sort((a,b) => a.total_cents - b.total_cents || a.lead_days - b.lead_days)[0];
  const fast = [...rfq.quotes].sort((a,b) => a.lead_days - b.lead_days || a.total_cents - b.total_cents)[0];
  const days = low.lead_days - fast.lead_days;
  async function analyze() {
    setLoading(true);
    setFailure('');
    try {
      const result = await api<{brief: string}>('rfqs/' + rfq.id + '/brief', session, {});
      setBrief(result.brief);
    } catch (error) {
      setFailure(error instanceof Error ? error.message : 'Brief unavailable.');
    } finally { setLoading(false); }
  }
  return <section className="intelligence" aria-label="Procurement intelligence">
    <h3>Cost and delivery</h3>
    <p>{days ? <>Compared with {low.supplier_name}, {fast.supplier_name} saves {days} {days === 1 ? 'day' : 'days'} for {money(fast.total_cents - low.total_cents)} more.</>
      : <>{low.supplier_name} matches both the lowest total and shortest lead time.</>}</p>
    <small>{rfq.quotes.map((q,i) => 'Quote ' + (i+1) + ' · ' + q.supplier_name).join('  /  ')}</small>
    {!brief && <>
      <p>Generating a brief sends numbered quote totals and lead times to OpenAI. API charges may apply.</p>
      <button className="outline" disabled={loading} onClick={analyze}>{loading ? 'Analyzing quotes…' : 'Generate Astra brief'}</button>
    </>}
    {failure && <p role="alert" className="error">{failure}</p>}
    <div role="status">{brief && <><h4>GPT-6.3 Astra · Verify before awarding</h4><p className="spec">{brief}</p></>}</div>
  </section>;
}

function ImportQuote({ disabled }: { disabled: boolean }) {
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState('');
  const [preview, setPreview] = useState<{price: string; days: string}>();
  return <div className="intelligence">
    <label htmlFor="quotation">Import quotation</label>
    <p>Choose a text PDF or single-sheet Excel file (.xlsx), up to 5 MB. Files stay in this browser.</p>
    <input id="quotation" type="file" accept=".pdf,.xlsx" disabled={disabled || pending}
      onChange={async event => {
        const file = event.currentTarget.files?.[0];
        if (!file) return;
        event.currentTarget.value = '';
        setPending(true);
        setPreview(undefined);
        setMessage('Reading quotation…');
        try {
          setPreview(await readQuotation(file));
          setMessage('Check these values against your quotation.');
        } catch {
          setMessage('Could not identify one USD unit price and lead time in days. Check the file or enter both manually.');
        } finally { setPending(false); }
      }} />
    <div role="status">{message}</div>
    {preview && <>
      <p>${preview.price} per unit · {preview.days} days</p>
      <button type="button" disabled={disabled} onClick={event => {
        const form = event.currentTarget.form!;
        (form.elements.namedItem('price') as HTMLInputElement).value = preview.price;
        (form.elements.namedItem('lead') as HTMLInputElement).value = preview.days;
        setPreview(undefined);
        setMessage('Values applied. Review the fields before submitting.');
      }}>Apply to quote</button>
    </>}
  </div>;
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
    <header><div><span className="brand"><svg aria-hidden="true" width="30" height="30" viewBox="0 0 32 32">
      <path fill="#77e5cd" d="M2 9 16 2l14 7-14 7zM2 14l14 7 14-7v5l-14 7-14-7z"/>
      <path fill="white" d="m8 25 8 4 8-4v3l-8 4-8-4z"/></svg>Supply Desk</span>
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
        {buyer && <Dashboard requests={workspace.rfqs} open={select} busy={busy} />}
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
                  {rfq.status === 'closed' && rfq.quotes.length > 0 &&
                    <Scorecard key={rfq.id} quotes={rfq.quotes} />}
                  {rfq.status === 'closed' && rfq.quotes.length >= 2 &&
                    <Intelligence key={rfq.id} rfq={rfq} session={session} />}
                  {rfq.status === 'closed' && rfq.quotes.length > 0 &&
                    <Negotiation key={rfq.id} rfq={rfq} session={session} />}
                  {proposed && <div className="confirm">
                    <p>Award this request to {proposed.supplier_name} for {money(proposed.total_cents)}?</p>
                    <label htmlFor="reason">Award rationale (optional, saved in buyer history)</label>
                    <textarea id="reason" maxLength={500} rows={3} />
                    <button disabled={busy} onClick={() => change(rfq.id, 'award', 'Award recorded.', {
                      supplier_id: proposed.supplier_id, reason: (document.getElementById('reason') as HTMLTextAreaElement).value,
                    })}>Confirm award</button>
                    <button className="outline" disabled={busy} onClick={() => setProposed(undefined)}>Cancel</button>
                  </div>}
                </section>}
                <History key={rfq.id + rfq.status} rfq={rfq} session={session} />
              </> : <>
                <h3>Your quote</h3>
                {rfq.status === 'awarded' && <p className="notice">{rfq.awarded_to_you ? 'This request was awarded to you.' : 'This request was awarded to another supplier.'}</p>}
                {rfq.quotes[0] && <p>{money(rfq.quotes[0].unit_cents)} per unit · {money(rfq.quotes[0].total_cents)} total · {rfq.quotes[0].lead_days} days</p>}
                {rfq.status === 'open' ? <form key={rfq.id} onSubmit={event => {
                  event.preventDefault();
                  const fields = new FormData(event.currentTarget);
                  change(rfq.id, 'quote', 'Quote saved.', { price: fields.get('price'), lead_days: Number(fields.get('lead')) });
                }}>
                  <ImportQuote key={notice} disabled={busy} />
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
