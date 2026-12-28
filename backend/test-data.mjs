import test from 'node:test';
import assert from 'node:assert/strict';
import { windowFor, midnight, DAY, dateText, timeText, readEvents, csvText } from '../tongji/data.mjs';

test('北京时间跨年、昨日和含今天的对比截止时刻', () => {
  const now = Date.parse('2026-12-31T16:05:10Z');
  assert.equal(dateText(now), '2027-01-01');
  assert.equal(timeText(now), '00:05:10');
  const range = windowFor(7,now);
  assert.equal(range.start,midnight('2026-12-26'));
  assert.equal(range.end,midnight('2027-01-02'));
  assert.equal(range.previousEnd, now + 1 - 7*DAY);
  assert.equal(windowFor(-1,now).previousEnd, midnight('2026-12-31'));
  assert.equal(windowFor({start:now-89*DAY,end:now+DAY},now).comparable,false);
});

test('分页使用稳定的游标，短页之后继续读取，密钥只放在 POST 正文', async t => {
  const pages = [[{row_id:100},{row_id:75}],[{row_id:50}],[]];
  const cursors = [];
  t.mock.method(globalThis,'fetch', async (url, init) => {
    assert.equal(url,'https://test.invalid/rest/v1/rpc/read_site_events');
    assert.equal(init.method,'POST');
    assert.equal(init.cache,'no-store');
    assert.equal(init.redirect,'error');
    const body = JSON.parse(init.body);
    assert.equal(body.owner_key,'test-only');
    cursors.push(body.before_id);
    return Response.json(pages.shift());
  });
  const result = await readEvents({url:'https://test.invalid',key:'publishable'},'test-only',
    {from:5,end:10},undefined,()=>{});
  assert.deepEqual(cursors,[null,75,50]);
  assert.equal(result.length,3);
});

test('查看权限失效时拒绝加载，游标错误时不返回残缺统计', async t => {
  const reader = () => readEvents({url:'https://test.invalid'},'test-only',
    {from:5,end:10},undefined,()=>{});
  const mock = t.mock.method(globalThis, 'fetch',async () => Response.json({code:'42501'},{status:401}));
  await assert.rejects(reader(), /denied/);
  mock.mock.mockImplementation(async () => Response.json([{row_id:3}]));
  await assert.rejects(reader(), /cursor/);
});

test('CSV 包含原始字段和中文名称，防止单元格公式注入', () => {
  const csv = csvText([{at_ms:midnight('2026-12-27'), name:'page_view', target:'top', placement:'page',
    source:'direct', device:'mobile', id:'=1+1',visitor:'a"b'}]);
  assert.ok(csv.startsWith('\ufeff北京时间'));
  assert.match(csv, /"2026-12-27 00:00:00","浏览首页","首页","页面","手机","直接访问"/);
  assert.ok(csv.includes('"\'=1+1"'));
  assert.ok(csv.includes('"a""b"'));
  assert.match(csv, /row_id,at_ms,id,visitor,session,view,name,target,placement,device,source,seconds,seq/);
});

test('CSV 区分首页与顶盖、预设与前面板，也显示作品集的真实页码', () => {
  const rows = [
    ['page_view','top'], ['page_view','lab'], ['book_page','p55'],
    ['lab_remove','top'], ['lab_install','front'], ['lab_preset','front']
  ].map(([name,target]) => ({name,target,at_ms:0,placement:name.startsWith('lab_')?'lab':'page'}));
  const csv = csvText(rows);
  for (const text of ['浏览首页','浏览风道实验室','第 55 页','顶盖','前面板','视频 A']) {
    assert.ok(csv.includes(text),text);
  }
});
