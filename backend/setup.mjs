import { createInterface } from 'node:readline/promises';
import { Writable } from 'node:stream';
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';

// Generate a salted bcrypt verifier locally. Never commit the generated SQL.
const silent = new Writable({ write(_chunk, _encoding, done) { done(); } });
const terminal = Boolean(process.stdin.isTTY);
const rl = createInterface({ input: process.stdin, output: silent, terminal });
if (terminal) process.stderr.write('请输入 4 位数字站长密码（不回显）并按回车。');
let password;
try { password = await rl.question(''); } finally { rl.close(); }
if (terminal) process.stderr.write('\n');
if (!/^[0-9]{4}$/.test(password)) throw new Error('密码须为 4 位数字。');

const db = new PGlite({ extensions: { pgcrypto } });
try {
  await db.exec('create extension pgcrypto;');
  const { rows: [{ hash }] } = await db.query(
    "select crypt($1, gen_salt('bf',12)) as hash", [password]);
  if (!/^\$2a\$12\$[./A-Za-z0-9]{53}$/.test(hash)) throw new Error('未生成有效的 bcrypt 摘要。');
  console.log(`insert into private.site_settings(key_hash,password_hash)
values (extensions.gen_random_bytes(32),'${hash}')
on conflict (singleton) do update set key_hash=excluded.key_hash, password_hash=excluded.password_hash,
  failed_attempts=0, last_failure=null, blocked_until=null;`);
} finally { await db.close(); }
