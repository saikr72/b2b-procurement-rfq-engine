import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { actors, makeProcurement, openDatabase } from '../src/procurement.mjs';

test('migration preserves old quotes and audit rows survive reopening', t => {
  const folder = mkdtempSync(join(tmpdir(), 'supply-audit-'));
  const path = join(folder, 'test.sqlite');
  let db = openDatabase(path);
  t.after(() => { if (db.isOpen) db.close(); rmSync(folder, { recursive: true }); });
  db.exec('DROP TABLE audit_events; PRAGMA user_version = 1');
  db.close();
  db = openDatabase(path);
  const buyer = actors[0];
  const engine = makeProcurement(db);
  assert.equal(engine.workspace(buyer).rfqs[0].quotes.length, 2);
  assert.deepEqual(engine.history(buyer, 1), []);
  engine.transition(buyer, 1, 'close');
  engine.transition(buyer, 1, 'award', { supplier_id: 'summit', reason: 'Earlier arrival' });
  db.close();
  db = openDatabase(path);
  const events = makeProcurement(db).history(buyer, 1);
  assert.equal(events.length, 2);
  assert.equal(events[0].details.reason, 'Earlier arrival');
  assert.throws(() => db.exec('DELETE FROM audit_events'), /append-only/);
  assert.throws(() => db.exec("UPDATE audit_events SET actor='other'"), /append-only/);
});

test('failed audit append rolls back the award', t => {
  const db = openDatabase(':memory:');
  t.after(() => db.close());
  const engine = makeProcurement(db);
  engine.transition(actors[0], 1, 'close');
  db.exec("CREATE TRIGGER fail BEFORE INSERT ON audit_events BEGIN SELECT RAISE(ABORT,'full'); END");
  assert.throws(() => engine.transition(actors[0], 1, 'award', { supplier_id: 'harbor' }), /full/);
  assert.equal(engine.workspace(actors[0]).rfqs[0].status, 'closed');
});
