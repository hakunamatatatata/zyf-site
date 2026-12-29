export const roles = {
  people:'人群', place:'场景', pain:'困扰', tool:'工具', action:'行为', object:'物品',
  event:'生活事件', need:'需求', tech:'技术', product:'产品类型', industry:'行业', gesture:'交互方式',
  mood:'情绪', data:'数据', subject:'内容主题', motion:'动效', response:'反馈', service:'服务方式',
  revenue:'盈利模式', resource:'闲置资源', channel:'渠道', world:'世界背景', character:'角色',
  mechanic:'玩法机制', goal:'胜利目标', power:'特殊能力', limit:'限制条件', genre:'游戏类型',
  style:'美术风格', rule:'特殊规则'
};
export const topics = {
  home:'居家生活', food:'饮食烹饪', travel:'交通出行', work:'工作职场', study:'学习教育',
  shop:'购物消费', sport:'运动健身', social:'社交关系', fun:'休闲娱乐', pet:'宠物动物',
  outdoor:'旅行自然', tech:'数码科技', health:'医疗健康', family:'育儿照护', fantasy:'奇幻想象', general:'通用词语'
};
export const kinds = ['APP 创意','游戏创意','网页创意','创业创意'];
export const recipes = [
  [['解决问题','people place pain tool'],['生活创新','action object tech need'],['跨界碰撞','product industry gesture mood']],
  [['核心玩法','world character mechanic goal'],['规则创新','event power limit goal'],['风格碰撞','genre style mood rule']],
  [['实用工具','people need data gesture'],['视觉创意','subject style motion gesture'],['趣味网站','object action response mood']],
  [['市场需求','people pain service revenue'],['资源重组','resource place service channel'],['行业创新','industry tech people revenue']]
];
export const levels = ['务实','平衡','脑洞','完全随机'];
export const extra = [['tech','mood'],['limit','style'],['style','motion'],['channel','place']];
export const defaultColumnCount = 2;

export function presetColumns(kind, recipe, count = defaultColumnCount) {
  const fields = recipes[kind][recipe][1].split(' ');
  const available = new Set([...fields, ...extra[kind], 'action', 'object']);
  return [...available].slice(0, count).map(role => [role]);
}

export function normalizeColumns(saved) {
  if (!Array.isArray(saved) || saved.length < 2 || saved.length > 6) return null;
  const columns = saved.map(selection => Array.isArray(selection) ? selection : [selection]);
  if (columns.some(column => !column.length ||
      column.some(role => typeof role !== 'string' || !Object.hasOwn(roles, role)))) return null;
  return columns.map(column => Object.keys(roles).filter(role => column.includes(role)));
}

export const initial = () => ({
  kind:0, recipe:0, cols:presetColumns(0, 0), level:1, enabled:Object.keys(topics),
  added:[], blocked:[], mute:false, reduce:false
});

export function catalog(groups) {
  const index = new Map(Object.keys(roles).map(k => [k, []]));
  for (const [role,topic,list] of groups) {
    for (const word of list.trim().split(/\s+/)) index.get(role).push({word, topic});
  }
  return index;
}

export function makePools(index, {enabled, added, blocked}) {
  const allowed = new Set(enabled), ban = new Set(blocked);
  const pools = {};
  for (const [role, list] of index) {
    const unique = new Map();
    for (const item of [...added.filter(a => a.role===role), ...list]) {
      if (allowed.has(item.topic) && !ban.has(item.word) && !unique.has(item.word)) {
        unique.set(item.word, { ...item, role });
      }
    }
    pools[role] = [...unique.values()];
  }
  return pools;
}

export function makeColumnPools(columns, rolePools) {
  return columns.map(selected => {
    if (selected.length === 1) return rolePools[selected[0]];
    const words = new Map();
    for (const role of selected) {
      for (const item of rolePools[role]) {
        if (!words.has(item.word)) words.set(item.word, item);
      }
    }
    return [...words.values()];
  });
}

// Rejection sampling avoids modulo bias even when the pool doesn't divide 2^32.
const entropy = new Uint32Array(128);
let left = 0;
export function int(n) {
  if (!Number.isSafeInteger(n) || n <= 0 || n > 2**32) throw new RangeError('无效的候选数量');
  const max = Math.floor(2**32 / n) * n;
  let x;
  do {
    if (!left) { crypto.getRandomValues(entropy); left = entropy.length; }
    x = entropy[--left];
  } while (x >= max);
  return x % n;
}
export const pick = items => items[int(items.length)];
export const keyOf = items => JSON.stringify(items.map(i => i.word));

function nextItem(pool, level, previous, anchor) {
  if (level === 3) return pick(pool);
  // Sample a different thematic direction on each spin. Narrow pools stay usable.
  let group = pool;
  if (level === 0 || level === 1) {
    if (anchor && anchor !== 'general') {
      const related = pool.filter(i => i.topic === anchor);
      if (related.length && (level===0 || int(100)<72)) group = related;
    } else if (level === 0) {
      const everyday = pool.filter(i=>i.topic!=='fantasy');
      if (everyday.length) group = everyday;
    }
  } else if (level === 2) {
    const unusual = pool.filter(i=>!previous.some(p=>p.topic===i.topic));
    if (unusual.length) group = unusual;
  }
  return pick(group);
}

// Frozen entries represent both locked reels and all neighbours of a single re-spin.
export function draw(pools, frozen, prior, level, used) {
  const lists = pools.map((pool,i) => frozen[i] ? [frozen[i]] : pool);
  if (lists.some(pool=>!pool.length)) throw new Error('有滚筒没有可选词语');
  let reserve;
  for (let attempt=0; attempt<36; attempt++) {
    const result = [];
    let anchor = frozen.find(Boolean)?.topic;
    for (let i=0; i<lists.length; i++) {
      const item = frozen[i] || nextItem(lists[i],level,result,anchor);
      result.push(item);
      if (!anchor || anchor==='general') anchor = item.topic;
    }
    if (used.has(keyOf(result))) continue;
    if (level===3 || result.every((it,i) => frozen[i] ||
      ((lists[i].length===1 || it.word!==prior[i]?.word) &&
        !result.some((other,j)=>j!==i && it.word===other.word)))) return result;
    reserve ||= result;
  }
  if (reserve) return reserve;
  // Mixed-radix traversal with random per-column offsets. Each tuple appears once.
  // Even a six-column space exceeding MAX_SAFE_INTEGER needs at most seen+1 tries.
  const offsets = lists.map(pool=>int(pool.length));
  const limit = lists.reduce((n,p)=>Math.min(used.size+1,n*p.length),1);
  for (let k=0; k<limit; k++) {
    let n=k;
    const candidate = lists.map((pool,i)=>{
      const v=pool[(offsets[i]+n%pool.length)%pool.length];
      n=Math.floor(n/pool.length);
      return v;
    });
    if (!used.has(keyOf(candidate))) return candidate;
  }
  return null;
}
