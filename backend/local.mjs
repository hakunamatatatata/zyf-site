// Offline counterpart of the two Supabase RPCs. All local data lives outside the site.
import { PGlite } from '@electric-sql/pglite';
import { randomBytes, createHash } from 'node:crypto';
import { readFile, mkdir } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join } from 'node:path';
import { homedir } from 'node:os';
import { fileURLToPath } from 'node:url';

const site = fileURLToPath(new URL('../', import.meta.url));
const data = join(process.env.LOCALAPPDATA || homedir(), 'ZYF-Site', 'preview-db');
await mkdir(data, { recursive: true });
const db = new PGlite(data);
for (const role of ['anon', 'authenticated']) {
  if (!(await db.query('select 1 from pg_roles where rolname=$1', [role])).rows.length) {
    await db.exec('create role ' + role);
  }
}
await db.exec(await readFile(join(site,'backend','schema.sql'), 'utf8'));
const ephemeral = randomBytes(32).toString('hex');
await db.query(`insert into private.site_settings(key_hash) values (decode($1,'hex'))
  on conflict (singleton) do update set key_hash=excluded.key_hash`,
  [createHash('sha256').update(ephemeral).digest('hex')]);

const origins = new Set(['http://127.0.0.1:8010', 'http://localhost:8010',
  'http://127.0.0.1:8000', 'http://localhost:8000']);
const types = { '.css':'text/css', '.html':'text/html', '.mjs':'text/javascript',
  '.js':'text/javascript', '.jpg':'image/jpeg', '.png':'image/png', '.webp':'image/webp',
  '.json':'application/json', '.txt':'text/plain', '.bin':'application/octet-stream',
  '.webmanifest':'application/manifest+json', '.svg':'image/svg+xml' };

async function serve(req,res) {
  const { host, origin } = req.headers;
  if (!['127.0.0.1:8010','localhost:8010'].includes(host)) return res.writeHead(403).end();
  res.setHeader('Cache-Control','no-store');
  res.setHeader('X-Content-Type-Options','nosniff');
  const path = new URL(req.url, 'http://127.0.0.1:8010').pathname;
  if (path.startsWith('/rest/')) {
    if (!origins.has(origin)) return res.writeHead(403).end();
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Methods','POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers','apikey, content-type');
    if (req.method === 'OPTIONS') return res.writeHead(204).end();
    if (req.method !== 'POST' || req.headers.apikey !== 'local-preview') return res.writeHead(403).end();
    let body = '';
    for await (const chunk of req) {
      body += chunk;
      if (body.length > 4096) return res.writeHead(413).end();
    }
    const input = JSON.parse(body);
    const result = await db.transaction(async tx => {
      await tx.exec('set local role anon');
      if (path === '/rest/v1/rpc/track_site_event') {
        await tx.query('select public.track_site_event($1::jsonb)',[JSON.stringify(input.payload)]);
        return null;
      }
      if (path === '/rest/v1/rpc/read_site_events') {
        const args = [ephemeral, input.since_ms, input.until_ms, input.before_id ?? null];
        return (await tx.query('select * from public.read_site_events($1,$2,$3,$4)',args)).rows;
      }
      throw new Error('Unknown endpoint');
    });
    res.writeHead(result === null ? 204 : 200, {'Content-Type':'application/json'});
    return res.end(result === null ? undefined : JSON.stringify(result));
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') return res.writeHead(405).end();
  if (/^\/(book|lab|tongji|ideas)$/.test(path)) return res.writeHead(301, { Location: path + '/' }).end();
  // Serve only the public application files. Never expose the repository or local database.
  const publicAsset = /^\/assets\/(?:img|js|css)\/[a-z0-9_-]+\.(?:m?js|css|jpe?g|png|webp|svg)$/i;
  const appFile = /^\/(?:book|lab|tongji|ideas)\/(?:index\.html|[a-z0-9_-]+\.(?:m?js|css|svg))?$/i;
  const appData = /^\/(?:book\/(?:folio-[0-7]\.json|scene-[0-2]\.txt)|lab\/model\.bin|ideas\/data\/(?:life|design|game)\.mjs)$/;
  if (!['/', '/index.html', '/sw.js', '/site.webmanifest'].includes(path) &&
      !publicAsset.test(path) && !appFile.test(path) && !appData.test(path)) {
    return res.writeHead(404).end();
  }
  const file = join(site, path.endsWith('/') ? path + 'index.html' : path);
  const type = types[extname(file)];
  if (!type) return res.writeHead(404).end();
  const bytes = await readFile(file);
  res.writeHead(200, {'Content-Type':type, 'Content-Length':bytes.length});
  res.end(bytes);
}

const server = createServer((req,res) => {
  serve(req,res).catch(err => {
    const code = err.code === 'ENOENT' ? 404 : err.code === '42501' ? 403 : 400;
    if (code !== 404) console.warn('Local request rejected', err.code || code);
    if (!res.headersSent) res.writeHead(code);
    res.end();
  });
});
server.listen(8010,'127.0.0.1', () => console.log('Preview http://127.0.0.1:8010/tongji/'));
for (const signal of ['SIGINT','SIGTERM']) process.once(signal, () => server.close(() => db.close()));
