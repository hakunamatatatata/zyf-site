// Run from the site root with Node.js 24: node --test tests/ideas.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import life from '../ideas/data/life.mjs';
import design from '../ideas/data/design.mjs';
import game from '../ideas/data/game.mjs';
import {
  roles, topics, recipes, kinds, levels, extra, initial, catalog, makePools, makeColumnPools,
  normalizeColumns, int, keyOf, draw
} from '../ideas/engine.mjs';
import { Ledger } from '../ideas/ledger.mjs';
import { suggest, promptFor } from '../ideas/references.mjs';

const groups = [...life, ...design, ...game];
const pools = makePools(catalog(groups), initial());
const list = (...words) => words.map(word => ({ word, topic: 'general' }));

test('按展示文本去重的内置词条至少一万个，分类、主题与长度符合约定', t => {
  const unique = new Set();
  for (const [role, topic, words] of groups) {
    assert.ok(Object.hasOwn(roles, role), role);
    assert.ok(Object.hasOwn(topics, topic), topic);
    for (const word of words.trim().split(/\s+/)) {
      assert.ok(word.length > 0 && [...word].length <= 10, role + ' / ' + word);
      unique.add(word);
    }
  }
  t.diagnostic('内置唯一词条 ' + unique.size);
  assert.ok(unique.size >= 10_000);
  for (const [role, pool] of Object.entries(pools)) {
    assert.equal(new Set(pool.map(i => i.word)).size, pool.length, role + ' 内重复加权');
  }
});

test('默认两列，四大类各三套配方，所有列和可添加词类都有候选', () => {
  assert.equal(initial().cols.length, 2);
  assert.equal(kinds.length, 4);
  assert.equal(recipes.length, kinds.length);
  assert.equal(levels.length, 4);
  for (const [kind, presets] of recipes.entries()) {
    assert.equal(new Set(presets.map(([name]) => name)).size, 3);
    assert.equal(presets.length, 3);
    for (const [name, fields] of presets) {
      const cols = fields.split(' ');
      assert.equal(cols.length, 4, name);
      assert.equal(extra[kind].length, 2);
      for (const role of [...cols, ...extra[kind]]) {
        assert.ok(pools[role]?.length, name + ' 缺少 ' + role);
      }
    }
  }
  for (const role of Object.keys(roles)) assert.ok(pools[role]?.length, role);
});

test('自定义词与内置词统一过滤，跨列屏蔽，排除主题，重复词只留一次', () => {
  const index = catalog([
    ['place', 'travel', '车站 码头'],
    ['place', 'home', '车库 车库 客厅'],
    ['subject', 'home', '客厅 装修'],
  ]);
  const cfg = { ...initial(), enabled: ['home'], blocked: ['客厅', '卧室'], added: [
    { role: 'place', topic: 'home', word: '天台' },
    { role: 'place', topic: 'home', word: '车库' },
    { role: 'place', topic: 'home', word: '卧室' },
    { role: 'place', topic: 'travel', word: '车厢' },
  ] };
  const result = makePools(index, cfg);
  assert.deepEqual(result.place.map(i => i.word).sort(), ['天台', '车库'].sort());
  assert.deepEqual(result.subject.map(i => i.word), ['装修']);
  const empty = makePools(index, { ...cfg, enabled: [] });
  assert.deepEqual(empty.place, []);
  assert.throws(() => draw([result.place, empty.subject], [], [], 3, new Set()), /没有可选词语/);
});

test('同列合并多个词类并去重，各列可以重复使用同一词类', () => {
  const original = normalizeColumns(['people', 'place']);
  assert.deepEqual(original, [['people'], ['place']]);
  assert.equal(normalizeColumns([['people'], []]), null);
  const columns = normalizeColumns([['object', 'place', 'object'], ['place'], ['place', 'people']]);
  assert.deepEqual(columns, [['place','object'], ['place'], ['people','place']]);
  const sample = catalog([
    ['place','home','花园 书房'], ['object','home','花园 笔筒'], ['object','shop','橱柜'],
    ['people','home','邻居']
  ]);
  const lists = makeColumnPools(columns, makePools(sample, {
    ...initial(), enabled:['home'], blocked:['书房']
  }));
  assert.deepEqual(lists.map(list => list.map(item => item.word)), [
    ['花园','笔筒'], ['花园'], ['邻居','花园']
  ]);
  assert.deepEqual(lists[0].map(item => item.role), ['place','object']);
  assert.equal(lists[1][0].role,'place');
  const first = draw(lists, [], [], 3, new Set());
  const frozen = [null,first[1],first[2]];
  const second = draw(lists, frozen, first, 3, new Set([keyOf(first)]));
  assert.equal(second[1],first[1]);
  assert.equal(second[2],first[2]);
  assert.notEqual(second[0].word,first[0].word);
});

test('有序展示词组作为防重键，忽略主题元数据，不因词内分隔符而冲突', () => {
  assert.notEqual(keyOf(list('苹果', '茶')), keyOf(list('茶', '苹果')));
  assert.notEqual(keyOf(list('甲,乙', '丙')), keyOf(list('甲', '乙,丙')));
  assert.equal(keyOf(list('苹果')), keyOf([{ word: '苹果', topic: 'food' }]));
});

test('等概率抽取的整数边界与拒绝采样，丢弃不能均分的尾部随机值', async t => {
  for (const n of [0, -1, 0.1, NaN, Infinity, 2 ** 32 + 1]) {
    assert.throws(() => int(n), RangeError);
  }
  assert.equal(int(1), 0);
  // Isolate the entropy buffer. The first batch is outside the usable range for three choices.
  const isolated = await import('../ideas/engine.mjs?rejection-test');
  let batches = 0;
  t.mock.method(crypto, 'getRandomValues', buf => buf.fill(++batches === 1 ? 0xffffffff : 2));
  assert.equal(isolated.int(3), 2);
  assert.equal(batches, 2);
});

test('完全随机下两列的 15 种组合均可独立出现，没有明显偏置', () => {
  const a = list('桌', '门', '窗'), b = list('青', '赤', '黄', '白', '黑');
  const bins = new Map(a.flatMap(x => b.map(y => [keyOf([x, y]), 0])));
  const used = new Set();
  const expected = 2000;
  for (let i = 0; i < expected * bins.size; i++) {
    const key = keyOf(draw([a, b], [], [], 3, used));
    bins.set(key, bins.get(key) + 1);
  }
  assert.equal(bins.size, 15);
  // A broad guard (> 9 standard deviations) catches severe bias without requiring exact frequencies.
  for (const [key, count] of bins) assert.ok(Math.abs(count - expected) < expected * .2, key + ' ' + count);
});

test('2～6 列、四种随机程度分别连续抽取 500 次，无重复或越界', () => {
  const bank = ['people', 'place', 'pain', 'tool', 'tech', 'mood'].map(role => pools[role].slice(0, 40));
  for (const level of levels.keys()) {
    for (let n = 2; n <= 6; n++) {
      const lists = bank.slice(0, n), used = new Set();
      let prior = [];
      for (let i = 0; i < 500; i++) {
        const picked = draw(lists, [], prior, level, used);
        assert.equal(picked.length, n);
        picked.forEach((item, j) => assert.ok(lists[j].includes(item)));
        used.add(keyOf(picked));
        assert.equal(used.size, i + 1);
        prior = picked;
      }
    }
  }
});

test('单列重摇只改目标，锁定小池用尽后，解锁能继续直到完整空间耗尽', async () => {
  const lists = [list('甲', '乙'), list('春', '夏', '冬'), list('猫', '犬')];
  for (const level of levels.keys()) {
    const ledger = new Ledger(assert.fail);
    const fixed = [lists[0][0], null, lists[2][1]];
    let prior = [];
    for (let i = 0; i < 3; i++) {
      prior = await ledger.spin(lists, fixed, prior, level);
      assert.equal(prior[0], fixed[0]);
      assert.equal(prior[2], fixed[2]);
      assert.equal(ledger.seen.size, i + 1);
    }
    assert.equal(await ledger.spin(lists, fixed, prior, level), null);
    for (let i = 3; i < 12; i++) {
      prior = await ledger.spin(lists, [], prior, level);
      assert.ok(prior);
      assert.equal(ledger.seen.size, i + 1);
    }
    assert.equal(await ledger.spin(lists, [], prior, level), null);
    await ledger.reset();
    assert.equal(ledger.seen.size, 0);
    assert.ok(await ledger.spin(lists, fixed, [], level));
  }
});

test('所有随机重试都碰撞时能找到唯一余项，六列超大空间也能继续', async t => {
  const isolated = await import('../ideas/engine.mjs?fallback-test');
  t.mock.method(crypto, 'getRandomValues', buf => buf.fill(0));
  const a = list('甲', '乙'), b = list('春', '夏', '冬');
  const used = new Set(a.flatMap(x => b.map(y => keyOf([x, y]))));
  const last = [a.at(-1), b.at(-1)];
  used.delete(keyOf(last));
  assert.deepEqual(isolated.draw([a, b], [], [], 3, used), last);
  const big = Array(6).fill(pools.people);
  assert.ok(pools.people.length ** 6 > Number.MAX_SAFE_INTEGER);
  const first = big.map(pool => pool[0]);
  const seen = new Set([keyOf(first)]);
  const next = isolated.draw(big, [], first, 3, seen);
  assert.ok(next && !seen.has(keyOf(next)));
});

test('十二套配方和自选 2～6 列均可生成三条，换一批改变正文和建议，每条保留全部条件', () => {
  for (const [kind, presets] of recipes.entries()) {
    const combos = presets.map(([, fields]) => [...fields.split(' '), ...extra[kind]]);
    combos.push(['mood', 'character', 'people', 'place', 'action', 'tech']);
    for (const full of combos) {
      for (let n = 2; n <= 6; n++) {
        const cols = full.slice(0, n);
        const items = cols.map((role, i) => ({ word: '词条' + i + roles[role] }));
        const round = { kind, cols, items };
        let prior = [];
        for (let turn = 0; turn < 6; turn++) {
          const next = suggest(round, prior);
          assert.equal(next.length, 3);
          assert.equal(new Set(next.map(x => x.body)).size, 3);
          for (const [i, idea] of next.entries()) {
            assert.ok(idea.label && idea.title && idea.body && idea.tip);
            assert.notEqual(idea.body, prior[i]?.body);
            assert.notEqual(idea.tip, prior[i]?.tip);
            const prompt = promptFor(round, idea);
            assert.ok(prompt.includes(idea.title));
            assert.doesNotMatch(idea.title + idea.body + prompt, /undefined|null/);
            for (const { word } of items) {
              assert.ok((idea.title + idea.body).includes(word), word + ' 缺失于 ' + idea.body);
              assert.ok(prompt.includes(word));
            }
          }
          prior = next;
        }
      }
    }
  }
});
