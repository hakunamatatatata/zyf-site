// Generate a random read key once, outside the public site. Only print the hash.
import { createHash, randomBytes } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join, resolve, relative, isAbsolute } from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = resolve(process.env.LOCALAPPDATA || homedir(), 'ZYF-Site');
const candidate = relative(fileURLToPath(new URL('../',import.meta.url)), dir);
if (!(candidate.startsWith('..') || isAbsolute(candidate))) throw new Error('Choose a directory outside the public site.');
await mkdir(dir, {recursive:true,mode:0o700});
const file = join(dir,'tongji-' + Date.now() + '.key');
const key = randomBytes(32).toString('hex');
await writeFile(file,key,{flag:'wx',mode:0o600});
const hash = createHash('sha256').update(key).digest('hex');
console.log('Private key file (keep local):',file);
console.log(`insert into private.site_settings(key_hash) values (decode('${hash}','hex'))
on conflict (singleton) do update set key_hash = excluded.key_hash;`);
