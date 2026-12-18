import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export const actors = [
  { id: 'buyer', name: 'Procurement team', role: 'buyer', env: 'BUYER_PASSWORD' },
  { id: 'summit', name: 'Summit Industrial', role: 'supplier', env: 'SUMMIT_PASSWORD' },
  { id: 'harbor', name: 'Harbor Supply', role: 'supplier', env: 'HARBOR_PASSWORD' },
];

export class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function transaction(db, task) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = task();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

export function openDatabase(path) {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  try {
    db.exec('PRAGMA busy_timeout = 5000; PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
    transaction(db, () => {
      if (db.prepare('PRAGMA user_version').get().user_version !== 0) return;
      db.exec(`CREATE TABLE rfqs (
        id INTEGER PRIMARY KEY,
        title TEXT NOT NULL,
        specification TEXT NOT NULL,
        quantity INTEGER NOT NULL CHECK(quantity BETWEEN 1 AND 100000),
        status TEXT NOT NULL CHECK(status IN ('draft', 'open', 'closed', 'awarded')),
        awarded_supplier TEXT,
        CHECK ((status = 'awarded') = (awarded_supplier IS NOT NULL)),
        FOREIGN KEY (id, awarded_supplier) REFERENCES quotes(rfq_id, supplier_id)
      );
      CREATE TABLE quotes (
        rfq_id INTEGER NOT NULL REFERENCES rfqs(id),
        supplier_id TEXT NOT NULL CHECK(supplier_id IN ('summit', 'harbor')),
        unit_cents INTEGER NOT NULL CHECK(unit_cents BETWEEN 1 AND 100000000),
        lead_days INTEGER NOT NULL CHECK(lead_days BETWEEN 1 AND 365),
        PRIMARY KEY (rfq_id, supplier_id)
      );
      INSERT INTO rfqs (id, title, specification, quantity, status) VALUES
        (1, 'Warehouse safety gloves', 'Nitrile-coated cut-resistant work gloves, size L, packaged in pairs.', 120, 'open');
      INSERT INTO quotes VALUES (1, 'summit', 850, 7), (1, 'harbor', 790, 11);
      PRAGMA user_version = 1;`);
    });
    transaction(db, () => {
      const version = db.prepare('PRAGMA user_version').get().user_version;
      if (version === 2) return;
      if (version !== 1) throw new Error('Unsupported database version.');
      db.exec(`CREATE TABLE audit_events (
        id INTEGER PRIMARY KEY,
        rfq_id INTEGER NOT NULL REFERENCES rfqs(id),
        created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
        actor TEXT NOT NULL, event TEXT NOT NULL, details TEXT NOT NULL CHECK(json_valid(details))
      );
      CREATE INDEX audit_by_request ON audit_events(rfq_id, id);
      CREATE TRIGGER audit_no_update BEFORE UPDATE ON audit_events
        BEGIN SELECT RAISE(ABORT, 'Audit events are append-only'); END;
      CREATE TRIGGER audit_no_delete BEFORE DELETE ON audit_events
        BEGIN SELECT RAISE(ABORT, 'Audit events are append-only'); END;
      PRAGMA user_version = 2;`);
    });
    return db;
  } catch (error) {
    db.close();
    throw error;
  }
}

function integer(value, minimum, maximum, label) {
  if (!Number.isInteger(value) || value < minimum || value > maximum) {
    throw new ApiError(400, label + ' must be an integer from ' + minimum + ' to ' + maximum + '.');
  }
  return value;
}

function text(value, min, max, label) {
  const trimmed = typeof value === 'string' ? value.trim() : '';
  if (trimmed.length < min || trimmed.length > max) {
    throw new ApiError(400, label + ' must have ' + min + '–' + max + ' characters.');
  }
  return trimmed;
}

export function unitCents(value) {
  if (typeof value !== 'string' || !/^\d{1,7}(?:\.\d{1,2})?$/.test(value)) {
    throw new ApiError(400, 'Enter a USD price with up to two decimal places.');
  }
  const [whole, fraction = ''] = value.split('.');
  return integer(Number(whole) * 100 + Number(fraction.padEnd(2, '0')), 1, 100000000, 'Price in cents');
}

export function makeProcurement(db) {
  const append = db.prepare('INSERT INTO audit_events (rfq_id, actor, event, details) VALUES (?, ?, ?, ?)');
  const events = db.prepare('SELECT * FROM audit_events WHERE rfq_id = ? ORDER BY id DESC');
  function record(actor, id, event, details = {}) {
    append.run(id, actor.id, event, JSON.stringify(details));
  }
  const all = db.prepare('SELECT * FROM rfqs ORDER BY id DESC');
  const find = db.prepare('SELECT * FROM rfqs WHERE id = ?');
  const bids = db.prepare('SELECT supplier_id, unit_cents, lead_days FROM quotes WHERE rfq_id = ? ORDER BY unit_cents, lead_days, supplier_id');
  const ownBid = db.prepare('SELECT supplier_id, unit_cents, lead_days FROM quotes WHERE rfq_id = ? AND supplier_id = ?');
  const create = db.prepare("INSERT INTO rfqs (title, specification, quantity, status) VALUES (?, ?, ?, 'draft') RETURNING id");
  const setStatus = db.prepare('UPDATE rfqs SET status = ?, awarded_supplier = ? WHERE id = ?');
  const upsert = db.prepare(`INSERT INTO quotes (rfq_id, supplier_id, unit_cents, lead_days) VALUES (?, ?, ?, ?)
    ON CONFLICT(rfq_id, supplier_id) DO UPDATE SET unit_cents = excluded.unit_cents, lead_days = excluded.lead_days`);

  function requireRole(actor, role) {
    if (actor.role !== role) throw new ApiError(403, 'This action is unavailable for your role.');
  }

  function get(id) {
    const rfq = find.get(id);
    if (!rfq) throw new ApiError(404, 'Request not found.');
    return rfq;
  }

  function workspace(actor) {
    const rfqs = all.all().filter(rfq => actor.role === 'buyer' || rfq.status !== 'draft').map(rfq => {
      const { awarded_supplier, ...request } = rfq;
      const own = actor.role === 'supplier' ? ownBid.get(rfq.id, actor.id) : undefined;
      const visible = actor.role === 'buyer' ? bids.all(rfq.id) : own ? [own] : [];
      return {
        ...request,
        ...(actor.role === 'buyer' ? { awarded_supplier } : { awarded_to_you: awarded_supplier === actor.id }),
        quotes: visible.map(quote => ({
          ...quote,
          supplier_name: actors.find(candidate => candidate.id === quote.supplier_id).name,
          total_cents: quote.unit_cents * rfq.quantity,
        })),
      };
    });
    return { actor: { id: actor.id, name: actor.name, role: actor.role }, rfqs };
  }

  return {
    workspace,
    history(actor, id) {
      requireRole(actor, 'buyer');
      get(id);
      return events.all(id).map(row => ({ ...row, details: JSON.parse(row.details) }));
    },
    recordAI(actor, id, event, details) {
      requireRole(actor, 'buyer');
      record(actor, id, event, details);
    },
    create(actor, payload) {
      requireRole(actor, 'buyer');
      return transaction(db, () => {
        const row = create.get(text(payload?.title, 3, 100, 'Title'),
          text(payload?.specification, 5, 1500, 'Specification'),
          integer(payload?.quantity, 1, 100000, 'Quantity'));
        record(actor, row.id, 'Request created');
        return row;
      });
    },
    transition(actor, id, action, payload) {
      requireRole(actor, 'buyer');
      transaction(db, () => {
        const rfq = get(id);
        const next = { publish: ['draft', 'open'], close: ['open', 'closed'], award: ['closed', 'awarded'] }[action];
        if (rfq.status !== next[0]) throw new ApiError(409, 'This action is unavailable in the current request status.');
        const supplier = action === 'award' ? payload?.supplier_id : null;
        if (action === 'award' && (typeof supplier !== 'string' || !ownBid.get(id, supplier))) {
          throw new ApiError(400, 'Select a supplier with a valid quote.');
        }
        setStatus.run(next[1], supplier, id);
        if (supplier) {
          const reason = payload.reason == null ? '' : text(payload.reason, 0, 500, 'Award rationale');
          record(actor, id, 'Award confirmed', { quote: ownBid.get(id, supplier), reason });
        } else record(actor, id, action === 'publish' ? 'Request published' : 'Quoting closed');
      });
    },
    quote(actor, id, payload) {
      requireRole(actor, 'supplier');
      transaction(db, () => {
        const rfq = get(id);
        if (rfq.status === 'draft') throw new ApiError(404, 'Request not found.');
        if (rfq.status !== 'open') throw new ApiError(409, 'Quote submissions are closed.');
        const previous = ownBid.get(id, actor.id);
        upsert.run(id, actor.id, unitCents(payload?.price), integer(payload?.lead_days, 1, 365, 'Lead time'));
        record(actor, id, previous ? 'Quote revised' : 'Quote submitted', { quote: ownBid.get(id, actor.id), previous });
      });
    },
  };
}
