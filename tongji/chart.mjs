import { dateText, timeText, fmt } from './data.mjs';

const colors = { pv:'#fa5f20', uv:'#22847a' };
const keys = ['pv','uv'];
const content = document.querySelector('#plot');
const tip = document.querySelector('#tooltip');
const chart = document.querySelector('#chart');
const legend = [...document.querySelectorAll('[data-line]')];
const enabled = new Set(keys);
let points = [];
let xPos, yPos;
let current;
let hourly;

function label(point, long = false) {
  const date = dateText(point.at_ms).slice(5).replace('-', '/');
  const hour = timeText(point.at_ms).slice(0,5);
  return hourly ? (long ? date + ' ' : '') + hour : date;
}
function draw() {
  hide();
  const width = content.clientWidth;
  const height = content.clientHeight;
  if (!width || !height || !points.length) return;
  const small = width < 480;
  const max = points.reduce((value,p) => Math.max(value, ...Array.from(enabled, k => p[k])), 0);
  const tickCount = max <= 4 || small ? 4 : 5;
  const raw = Math.max(max / tickCount, 1);
  const power = 10 ** Math.floor(Math.log10(raw));
  const tick = Math.ceil([1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find(n => n * power >= raw) * power);
  const left = Math.max(26, 12 + fmt(tick * tickCount).length * 7);
  const right = width - 20;
  const bottom = height - 31;
  const top = 14;
  xPos = i => left + (right - left) * i / Math.max(1, points.length - 1);
  yPos = n => bottom - n / (tickCount * tick) * (bottom - top);
  const svg = ['<defs>'];
  for (const key of keys) {
    svg.push(`<linearGradient id="a-${key}" x2="0" y2="1"><stop offset="0%" stop-color="${colors[key]}" stop-opacity=".16"/>
      <stop offset="100%" stop-color="${colors[key]}" stop-opacity=".015"/></linearGradient>`);
  }
  svg.push('</defs>');
  for (let i=0;i<=tickCount;i++) {
    const y = yPos(tick*i);
    svg.push(`<path d="M${left},${y} H${right}" stroke="#e7e8e4" stroke-dasharray="${i?'4 4':'none'}"/>
      <text x="${left-10}" y="${y+4}" text-anchor="end">${fmt(i*tick)}</text>`);
  }
  const steps = Math.max(1, Math.min(points.length-1, Math.floor((right-left)/54)));
  for (let i=0;i<=steps;i++) {
    const index = Math.round(i*(points.length-1)/steps);
    svg.push(`<text x="${xPos(index)}" y="${height-5}" text-anchor="middle">${label(points[index])}</text>`);
  }
  for (const key of enabled) {
    const line = points.map((p,i) => xPos(i) + ',' + yPos(p[key])).join(' L');
    const color = colors[key];
    const equal = key === 'uv' && enabled.has('pv') && points.every(p => p.uv === p.pv);
    svg.push(`<path d="M${line} V${bottom} H${left} Z" fill="url(#a-${key})"/>
      <path d="M${line}" stroke="${color}" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"
      fill="none" ${equal?'stroke-dasharray="5 6"':''}/>`);
    if (points.length < 12) points.forEach((p,i) => {
      if (!equal) svg.push(`<circle cx="${xPos(i)}" cy="${yPos(p[key])}" r="3.5" fill="white" stroke="${color}" stroke-width="2"/>`);
    });
  }
  svg.push('<g id="marker"></g>');
  content.innerHTML = `<svg width="${width}" height="${height}" aria-hidden="true">${svg.join('')}</svg>`;
}

function show(i) {
  const marker = document.getElementById('marker');
  if (!marker || !points[i]) return;
  current = i;
  const p = points[i];
  const x = xPos(i);
  marker.innerHTML = `<path d="M${x},4 V${yPos(0)}" stroke="#85877d" stroke-dasharray="4 3"/>` +
    Array.from(enabled,k => `<circle cx="${x}" cy="${yPos(p[k])}" r="4" fill="${colors[k]}" stroke="white" stroke-width="2"/>`).join('');
  tip.hidden = false;
  tip.style.left = Math.max(0, x + 154 > content.clientWidth ? x - 151 : x + 12) + 'px';
  tip.innerHTML = `<strong>${label(p,true)}</strong><span>浏览量 <b>${fmt(p.pv)}</b></span>
    <span>访客数 <b>${fmt(p.uv)}</b></span><span>联系意向 <b>${fmt(p.contacts)}</b></span>`;
}
function hide() {
  current = undefined;
  tip.hidden = true;
  document.getElementById('marker')?.replaceChildren();
}
function point(event) {
  if (!points.length || !xPos) return;
  const mouseX = event.clientX - chart.getBoundingClientRect().left;
  show(Math.max(0, Math.min(points.length - 1, Math.round((mouseX - xPos(0)) / (xPos(1) - xPos(0))))));
}
chart.addEventListener('pointermove',point);
chart.addEventListener('pointerdown',point);
chart.addEventListener('pointerleave',hide);
chart.addEventListener('blur',hide);
chart.addEventListener('keydown',e => {
  if (e.key === 'Escape') hide();
  if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
    e.preventDefault();
    show(current == null ? 0 : Math.max(0, Math.min(points.length-1,current + (e.key === 'ArrowRight'?1:-1))));
  }
});
legend.forEach(button => button.addEventListener('click', () => {
  const key = button.dataset.line;
  if (!enabled.has(key)) enabled.add(key);
  else if (enabled.size > 1) enabled.delete(key);
  else { enabled.clear(); keys.forEach(k => enabled.add(k)); }
  legend.forEach(el => el.setAttribute('aria-pressed', enabled.has(el.dataset.line)));
  draw();
}));
new ResizeObserver(draw).observe(content);
export function renderTrend(trend) {
  points = trend;
  hourly = points.length === 24 && points[1].at_ms - points[0].at_ms === 3600000;
  if (!points.length) { hide(); content.replaceChildren(); tip.replaceChildren(); }
  else draw();
}
