// node --test backend/test-db.mjs  (dev dependency @electric-sql/pglite)
// All rows, roles and keys used below live only in an in-memory PostgreSQL instance.
import { readFile } from 'node:fs/promises';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { PGlite } from '@electric-sql/pglite';

const db = new PGlite();
const schema = await readFile(new URL('./schema.sql', import.meta.url), 'utf8');
const owner = randomBytes(32).toString('hex');
const generate = (overrides = {}) => ({
  id: randomUUID(), visitor: randomUUID(), session: randomUUID(), view: randomUUID(),
  name: 'page_view', target: 'top', placement: 'page', source: 'direct',
  device: 'desktop', seconds: 0, seq: 0, ...overrides
});
const configure = key => db.query(
  "insert into private.site_settings(key_hash) values (decode($1,'hex')) " +
  'on conflict (singleton) do update set key_hash = excluded.key_hash',
  [createHash('sha256').update(key).digest('hex')]
);
const write = event => db.query('select public.track_site_event($1)', [event]);
const read = async (key, from = 0, to = Date.now() + 60000, beforeId = null) =>
  (await db.query('select * from public.read_site_events($1,$2,$3,$4)', [key, from, to, beforeId])).rows;

before(async () => {
  await db.exec(`
    create role anon;
    create role authenticated;
    create schema private;
    grant usage on schema private to anon, authenticated;
    alter default privileges grant all on tables to anon, authenticated;
    alter default privileges grant all on sequences to anon, authenticated;
    alter default privileges grant execute on functions to anon, authenticated;
    create table private.site_events (other_project text);
  `);
  await assert.rejects(db.exec(schema), /conflicting table/);
  await db.exec('rollback; alter table private.site_events rename to other_data;');
  await db.exec(schema);
  await db.exec('set role anon');
  await assert.rejects(read(owner), { code: '42501' }); // Not configured
  await db.exec('reset role');
  await configure(owner);
  await db.exec(schema);
  await db.exec('set role anon');
});
after(async () => { await db.close(); });

test('direct reads, writes, sequence access, purge and authenticated RPCs are denied', async () => {
  for (const sql of [
    'select * from private.site_events', 'select * from private.site_settings',
    'insert into private.site_events default values', 'delete from private.site_events',
    'update private.site_settings set key_hash = null', 'select private.purge_zyf_events()',
    "select nextval('private.site_events_row_id_seq')"
  ]) await assert.rejects(db.query(sql), { code: '42501' });
  await db.exec('set role authenticated');
  await assert.rejects(read(owner), { code: '42501' });
  await assert.rejects(write(generate()), { code: '42501' });
  await db.exec('set role anon');
});

test('viewer secret, validity of date range, and migration preserving data', async () => {
  const event = generate();
  await write(event);
  for (const key of [null, '', 'x', randomBytes(32).toString('hex')]) {
    await assert.rejects(read(key), { code: '42501' });
  }
  for (const args of [[null, 1], [1, null], [1, 1], [2, 1], [0, 10, 0]]) {
    await assert.rejects(read(owner, ...args), { code: '22023' });
  }
  await db.exec('reset role');
  await db.exec(schema);
  await db.exec('set role anon');
  const [{ row_id, at_ms, ...fields }] = await read(owner);
  assert.deepEqual(fields, event);
  assert.ok(row_id > 0 && Math.abs(at_ms - Date.now()) < 60_000);
  assert.equal((await read(owner, at_ms, at_ms + 1)).length, 1);
  assert.equal((await read(owner, at_ms - 1, at_ms)).length, 0);
  assert.equal((await read(owner, 0, at_ms + 1, row_id)).length, 0);
});

test('reject unknown fields, private data, invalid UUIDs, bad types and arbitrary labels', async () => {
  const invalid = [
    { id: 'bad' }, { visitor: null }, { session: undefined }, { view: '0'.repeat(36) },
    { name: 'other' }, { name: 'section_view', target: 'horse', seq: 1 },
    { source: 'https://external.test/' }, { device: 'unknown' }, { placement: null },
    { seconds: 86401 }, { seconds: -1 }, { seconds: 0.5 }, { seq: '0' }, { seq: 5 },
    { name: 'engagement', seq: 0 }, { target: 'x'.repeat(1024) }, { at_ms: 0 }, { ip: '127.0.0.1' }
  ];
  const start = (await read(owner)).length;
  for (const e of [null, [], ...invalid.map(generate)]) {
    await assert.rejects(write(e), { code: '22023' });
  }
  assert.equal((await read(owner)).length, start);
});

test('accept out-of-order actions, deduplicate id and view/seq, count repeat clicks', async () => {
  const page = generate({ device: 'tablet', source: 'zcool' });
  const actions = [
    ['work_click','horse'], ['work_click','horse'], ['section_view','works'], ['scroll_depth','25'],
    ['preview_view','outcome'], ['note_click','note4'], ['email_click','email'], ['profile_click','zcool'],
    ['nav_click','top'], ['theme_change','dark'], ['engagement','top']
  ].map(([name, target], i) => ({
    ...page, id: randomUUID(), seq: i + 1, name, target, seconds: i + 1
  }));
  for (const action of actions) await write(action);
  await write(page);
  await write({ ...actions[0], seq: 20 });              // Existing ID
  await write({ ...actions[0], id: randomUUID() });     // Existing view + seq
  await write({ ...actions[2], seq: 21, id: randomUUID() }); // Same section
  await write({ ...actions[3], seq: 22, id: randomUUID() }); // Same scroll depth
  const rows = (await read(owner)).filter(r => r.view === page.view);
  assert.deepEqual(rows.map(r => r.id), [page.id, ...actions.reverse().map(r => r.id)]);
});

test('session and global rate limits, retention and cursor paging through concurrent inserts', async () => {
  await db.exec('reset role');
  const seed = (n, session, at) => db.query(`
    insert into private.site_events(at_ms,id,visitor,session,view,name,target,placement,device,source,seconds,seq)
    select $1,gen_random_uuid(),gen_random_uuid(),coalesce($2::uuid,gen_random_uuid()),gen_random_uuid(),
           'page_view','top','page','mobile','other',0,0 from generate_series(1,$3::int)
  `, [at, session, n]);
  const session = randomUUID();
  const now = Date.now();
  await seed(120, session, now);
  await db.exec('set role anon');
  await assert.rejects(write(generate({ session })), { code: 'PT429' });
  await db.exec('reset role');
  await seed(1080, null, now);
  await db.exec('set role anon');
  await assert.rejects(write(generate()), { code: 'PT429' });
  await db.exec('reset role');
  await db.exec('update private.site_events set at_ms=at_ms-70000');
  await seed(1, null, now - 91 * 86400000);
  await db.exec('set role anon');
  const first = await read(owner);
  assert.equal(first.length, 1000);
  await write(generate());
  const second = await read(owner, 0, now + 60000, first.at(-1).row_id);
  const rows = [...first, ...second];
  assert.ok(second.length > 0 && second.length < 1000);
  assert.ok(rows.every((row, i) => !i || row.row_id < rows[i - 1].row_id));
  assert.ok(rows.every(row => row.at_ms >= now - 90 * 86400000));
  await db.exec('reset role');
  assert.equal((await db.query('select count(*) from private.site_events')).rows[0].count, rows.length + 1);
  const replacement = randomBytes(32).toString('hex');
  await configure(replacement);
  await db.exec('set role anon');
  await assert.rejects(read(owner), { code: '42501' });
  assert.equal((await read(replacement)).length, 1000);
});
