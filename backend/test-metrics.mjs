import test from 'node:test';
import assert from 'node:assert/strict';
import { summarize } from '../tongji/metrics.mjs';
import parts from '../lab/parts.js';

const start = Date.parse('2026-12-21T00:00:00+08:00');
const hour = 3_600_000;
const day = 24 * hour;
const summary = rows => summarize(rows, start, start + day);

function event(row, name = 'page_view', target = 'top', extra = {}) {
  return Object.freeze({
    row_id: row, id: String(row), at_ms: start + row, seq: row,
    visitor: 'A', session: 's1', view: 'v1', name, target, placement: 'page',
    source: 'direct', device: 'mobile', seconds: 0, ...extra
  });
}

test('空范围数据不会产生 NaN，按自然日补齐趋势和作品', () => {
  const result = summarize([], start, start + day * 7);
  assert.equal(result.avgSeconds, 0);
  assert.equal(result.contactRate, 0);
  assert.deepEqual(result.funnel, [0, 0, 0, 0]);
  assert.deepEqual(result.trend, Array.from({ length: 7 }, (_, i) => ({
    at_ms: start + i * day, pv: 0, uv: 0, contacts: 0
  })));
  assert.deepEqual(result.works.map(r => r.key), ['portfolio', 'escape', 'solar', 'horse']);
  assert.ok([...result.works, ...result.previews, ...result.notes].every(r => !r.count && !r.visitors));
});

test('按北京时间自然日计 24 个小时，点击归属实际时段，跨时段 UV 在汇总去重', () => {
  const result = summary([
    event(-1, 'page_view', 'top', { view: 'old' }),
    event(0),
    event(1, 'email_click', 'email', { at_ms: start + hour }),
    event(2, 'email_click', 'email', { at_ms: start + hour + 20 }),
    event(3, 'page_view', 'top', { at_ms: start + day - 1, view: 'v2' }),
    event(4, 'email_click', 'email', { at_ms: start + day - 1, view: 'v2' }),
    event(5, 'page_view', 'top', { at_ms: start + day, view: 'next' })
  ]);
  assert.equal(result.trend.length, 24);
  assert.deepEqual(result.trend[0], { at_ms: start, pv: 1, uv: 1, contacts: 0 });
  assert.deepEqual(result.trend[1], { at_ms: start + hour, pv: 0, uv: 0, contacts: 1 });
  assert.deepEqual(result.trend[23], { at_ms: start + 23 * hour, pv: 1, uv: 1, contacts: 1 });
  assert.equal(result.pv, 2);
  assert.equal(result.uv, 1);
  assert.equal(result.contacts, 1);
});

test('去重 PV、UV 和会话，以各页面累计可见时长最大值取平均，滚动各阈值每页最多一次', () => {
  const other = { visitor: 'B', session: 's2', view: 'v3', source: 'search', device: 'desktop' };
  const rows = Object.freeze([
    event(1), event(2), event(3, 'engagement', 'top', { seconds: 20 }),
    event(4, 'scroll_depth', '25', { seconds: 25 }),
    event(5, 'scroll_depth', '75', { seconds: 45 }),
    event(6, 'scroll_depth', '75', { seconds: 30 }),
    event(7, 'page_view', 'top', { view: 'v2' }),
    event(8, 'page_view', 'top', other),
    event(9, 'scroll_depth', '100', { ...other, seconds: 5 })
  ]);
  const result = summary(rows);
  assert.deepEqual([result.pv, result.uv, result.sessions, result.avgSeconds], [3, 2, 2, 50 / 3]);
  assert.deepEqual(result.depths.map(r => r.count), [2, 2, 2, 1]);
  assert.deepEqual(result.sources, [{ key: 'direct', count: 2 }, { key: 'search', count: 1 }]);
  assert.deepEqual(result.devices, [{ key: 'mobile', count: 2 }, { key: 'desktop', count: 1 }]);
  assert.deepEqual(summary([...rows].reverse()), result);
});

test('按页内序号修正乱序，直接预览算进入作品区，同一会话刷新后仍能完成漏斗', () => {
  const result = summary([
    event(8, 'page_view', 'top', { seq: 0 }),
    event(3, 'preview_view', 'survey', { seq: 1 }),
    event(6, 'email_click', 'email', { view: 'v2', seq: 1 }),
    event(5, 'page_view', 'top', { view: 'v2', seq: 0 }),
    event(2, 'section_view', 'works', { view: 'v3', visitor: 'B', session: 's2' }),
    event(1, 'page_view', 'top', { view: 'v3', visitor: 'B', session: 's2' })
  ]);
  assert.deepEqual(result.funnel, [2, 2, 1, 1]);
  assert.equal(result.contacts, 1);
  assert.equal(result.contactRate, 0.5);
});

test('邮箱意向独立统计，倒序、跨会话、非作品曝光不推高漏斗', () => {
  const next = { view: 'v2', session: 's2' };
  const orphan = { view: 'v3', visitor: 'B', session: 's3' };
  const result = summary([
    event(1),
    event(2, 'work_click', 'horse', { seq: 3 }),
    event(3, 'email_click', 'email', { seq: 2 }),
    event(4, 'page_view', 'top', next),
    event(5, 'section_view', 'about', next),
    event(6, 'email_click', 'email', next),
    event(7, 'email_click', 'email', orphan),
    event(8, 'scroll_depth', '100', orphan)
  ]);
  assert.deepEqual(result.funnel, [2, 1, 1, 0]);
  assert.equal(result.contacts, 1);
  assert.equal(result.contactRate, 1);
  assert.equal(result.depths[0].count, 0);
});

test('重复事件 ID 不重计，内容排行区分次数和独立访客', () => {
  const other = { view: 'v2', visitor: 'B', session: 's2' };
  const click = event(2, 'work_click', 'escape');
  const result = summary([
    event(1), click, click, event(3, 'work_click', 'escape'), event(4, 'note_click', 'note2'),
    event(5, 'page_view', 'top', other), event(6, 'work_click', 'escape', other),
    event(7, 'preview_view', 'screens', other), event(8, 'preview_view', 'screens', other)
  ]);
  assert.deepEqual(result.works[0], { key: 'escape', count: 3, visitors: 2 });
  assert.deepEqual(result.previews[0], { key: 'screens', count: 2, visitors: 1 });
  assert.deepEqual(result.notes[0], { key: 'note2', count: 1, visitors: 1 });
});

test('跨页不重复算访客，子页直达不推高首页漏斗，读到末页与阅读页数分别计算', () => {
  const book = { view:'v2', placement:'book' };
  const lab = { view:'v3', placement:'lab' };
  const ideas = { view:'v5', placement:'ideas' };
  const result = summary([
    event(0), event(1,'scroll_depth','100'), event(2,'nav_click','book',{placement:'hero'}),
    event(3,'page_view','book',{view:'v2'}), event(4,'book_page','p01',book),
    event(5,'book_page','p55',book), event(6,'book_page','p01',book),
    event(7,'engagement','book',{view:'v2',seconds:23}),
    event(8,'nav_click','lab',{placement:'footer'}),
    event(9,'page_view','lab',{view:'v3'}), event(10,'lab_action','ready',lab),
    event(11,'lab_action','heat',lab), event(12,'lab_remove','top',lab),
    event(13,'lab_install','top',lab), event(14,'lab_preset','front',lab),
    event(15,'page_view','lab',{view:'v4',session:'s2',visitor:'B'}),
    event(16,'nav_click','ideas',{placement:'footer'}),
    event(17,'page_view','ideas',{view:'v5'}),
    event(18,'ideas_action','idea_spin',ideas),
    event(19,'ideas_action','idea_ai_start',ideas),
    event(20,'ideas_action','idea_ai_success',ideas)
  ]);
  assert.deepEqual([result.pv,result.uv,result.sessions,result.homePV], [5,2,2,1]);
  assert.deepEqual(result.funnel,[1,0,0,0]);
  assert.deepEqual(result.depths.map(row=>row.count),[1,1,1,1]);
  assert.deepEqual(result.pages.find(row=>row.key==='lab'),{key:'lab',pv:2,uv:2,avgSeconds:0,actions:4});
  assert.equal(result.pages.find(row=>row.key==='book').avgSeconds,23);
  assert.deepEqual(result.reading,{readers:1,avgPages:2,reachedLast:1});
  assert.equal(result.bookPages.length,55);
  assert.equal(result.labInstalls.length,Object.keys(parts).length);
  assert.deepEqual(result.bookPages[0],{key:'p01',count:2,visitors:1});
  assert.deepEqual(result.entries.map(r=>r.count),[1,1,1]);
  assert.deepEqual(result.pages.find(row=>row.key==='ideas'),{key:'ideas',pv:1,uv:1,avgSeconds:0,actions:3});
  assert.deepEqual(result.ideaActions.find(row=>row.key==='idea_ai_success'),{key:'idea_ai_success',count:1,visitors:1});
  assert.equal(result.labInstalls[0].key,'top');
  assert.equal(result.labRemoves[0].key,'top');
  assert.equal(result.labPresets[0].key,'front');
});
