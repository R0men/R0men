// Draws the last year of contributions as a forest by a lake: every active day is a spruce.
// GITHUB_TOKEN=... node scripts/forest.mjs [login]
import { writeFileSync } from 'node:fs';

const login = process.argv[2] ?? process.env.GITHUB_REPOSITORY_OWNER ?? 'R0men';
const query = `query($login: String!) { user(login: $login) { contributionsCollection { contributionCalendar {
  totalContributions weeks { contributionDays { date contributionCount } } } } } }`;
const res = await fetch('https://api.github.com/graphql', {
  method: 'POST',
  headers: { authorization: `Bearer ${process.env.GITHUB_TOKEN}`, 'user-agent': 'profile-forest' },
  body: JSON.stringify({ query, variables: { login } }),
});
const body = await res.json();
const calendar = body.data?.user?.contributionsCollection?.contributionCalendar;
if (!calendar) throw new Error(`GitHub API ${res.status}: ${JSON.stringify(body.errors ?? body)}`);
const days = calendar.weeks.flatMap((w) => w.contributionDays);

const W = 1200, H = 440, SHORE = 318, PAD = 36;
const n = (v) => +v.toFixed(1);
const xOf = (i) => PAD + ((W - PAD * 2) * (i + 0.5)) / days.length;
const max = Math.max(1, ...days.map((d) => d.contributionCount));

// Same date, same tree: the picture only changes where the data does.
function random(seed) {
  let s = [...seed].reduce((h, ch) => Math.imul(h ^ ch.charCodeAt(0), 16777619), 2166136261) >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// The shore rises gently where the work was dense.
const density = days.map((_, i) => {
  let sum = 0, weight = 0;
  for (let j = Math.max(0, i - 30); j <= Math.min(days.length - 1, i + 30); j++) {
    const k = Math.exp(-(((i - j) / 13) ** 2));
    sum += k * Math.sqrt(days[j].contributionCount / max);
    weight += k;
  }
  return sum / weight;
});
const peak = Math.max(0.01, ...density);
const groundAt = (i) => SHORE - 8 - 26 * (density[i] / peak);

function spruce(x, y, h, rnd) {
  const tiers = Math.max(4, Math.round(h / 9));
  const half = h * (0.15 + rnd() * 0.05) + 2;
  const right = [], left = [];
  for (let k = 1; k <= tiers; k++) {
    const f = k / tiers;
    const level = y - h + h * 0.95 * f;
    const reach = half * f ** 0.85;
    right.push([x + reach * (0.8 + rnd() * 0.35), level], [x + reach * 0.42, level - h * 0.022]);
    left.push([x - reach * (0.8 + rnd() * 0.35), level], [x - reach * 0.42, level - h * 0.022]);
  }
  const points = [[x, y - h], ...right, [x + 1.2, y - h * 0.05], [x + 1.2, y + 4], [x - 1.2, y + 4], [x - 1.2, y - h * 0.05], ...left.reverse()];
  return `M${points.map(([a, b]) => `${n(a)} ${n(b)}`).join('L')}Z`;
}

function ridge(seed, base, height, rough) {
  const rnd = random(seed);
  const waves = [1, 2.3, 4.1, 9, 17].map((f, i) => [f, rnd() * 6.28, 1 / (1 + i * rough)]);
  const sum = waves.reduce((a, w) => a + w[2], 0);
  let d = `M0 ${SHORE}`;
  for (let x = 0; x <= W; x += 12) {
    const v = waves.reduce((a, [f, p, k]) => a + Math.sin((x / W) * 6.28 * f + p) * k, 0) / sum;
    d += `L${x} ${n(base - v * height)}`;
  }
  return `${d}L${W} ${SHORE}Z`;
}

const layers = [[], [], []];
days.forEach((day, i) => {
  if (!day.contributionCount) return;
  const rnd = random(day.date);
  const share = Math.sqrt(day.contributionCount / max);
  const h = 26 + share * 118 + rnd() * 10;
  const depth = share > 0.55 ? 2 : share > 0.3 ? 1 : 0;
  layers[depth].push(spruce(xOf(i), groundAt(i) + depth * 2, h, rnd));
});

const shore = `M0 ${SHORE}L0 ${n(groundAt(0))}${days.map((_, i) => (i % 5 ? '' : `L${n(xOf(i))} ${n(groundAt(i))}`)).join('')}L${W} ${n(groundAt(days.length - 1))}L${W} ${SHORE}Z`;

const active = days.filter((d) => d.contributionCount).length;
let streak = 0, run = 0;
for (const d of days) streak = Math.max(streak, (run = d.contributionCount ? run + 1 : 0));
const best = days.reduce((a, b) => (b.contributionCount > a.contributionCount ? b : a));
const bestDate = new Date(best.date).toLocaleDateString('en', { month: 'short', day: 'numeric', timeZone: 'UTC' });
const total = calendar.totalContributions.toLocaleString('en');
const stats = [[total, 'contributions'], [active, 'active days'], [streak, 'days in a row, best'], [best.contributionCount, `on ${bestDate}, top day`]];

let months = '', previous = days[0].date.slice(0, 7);
days.forEach((d, i) => {
  const month = d.date.slice(0, 7);
  if (month !== previous && xOf(i) < W - 60) {
    months += `<text x="${n(xOf(i))}" y="424">${new Date(d.date).toLocaleString('en', { month: 'short', timeZone: 'UTC' })}</text>`;
  }
  previous = month;
});

const themes = {
  dark: { sky: ['#0b1622', '#17303a', '#4d6a55', '#c9a767'], sun: '#f7e3a6', ridges: ['#36544f', '#25413b', '#182e29'],
    trees: ['#1d4030', '#143325', '#0b2419'], ground: '#0a1f16', lake: ['#4f6a58', '#0c1a1f'], text: '#f2f5ec', muted: '#b9c8bd', stars: 1, mist: '#d9d3a4' },
  light: { sky: ['#b9d9e6', '#d3e8e4', '#eef0d6', '#fbe6b4'], sun: '#fffbe6', ridges: ['#b3cfc6', '#8fb5a6', '#6b9984'],
    trees: ['#4c8564', '#33704e', '#1f5539'], ground: '#28603f', lake: ['#cfe2d2', '#7fb0ba'], text: '#12291d', muted: '#1f4034', stars: 0, mist: '#ffffff' },
};
const gradient = (id, colors) => `<linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1">${colors.map((c, i) => `<stop offset="${n(i / (colors.length - 1))}" stop-color="${c}"/>`).join('')}</linearGradient>`;

for (const [name, c] of Object.entries(themes)) {
  const rnd = random('sky');
  const stars = c.stars ? Array.from({ length: 46 }, () => `<circle cx="${n(rnd() * W)}" cy="${n(rnd() * 130)}" r="${n(0.5 + rnd() * 0.9)}" opacity="${n(0.2 + rnd() * 0.6)}"/>`).join('') : '';
  const ripples = Array.from({ length: 26 }, () => {
    const y = SHORE + 6 + rnd() ** 1.4 * 76, w = 30 + rnd() * 120;
    return `<path class="r" style="animation-delay:-${n(rnd() * 7)}s" d="M${n(rnd() * W - w / 2)} ${n(y)}h${n(w)}"/>`;
  }).join('');
  const label = `${total} contributions in the last year: ${active} active days, best streak ${streak} days, top day ${best.contributionCount}.`;
  writeFileSync(new URL(`../assets/forest-${name}.svg`, import.meta.url), `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 ${W} ${H}" role="img" aria-label="${label}">
<style>text{font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Helvetica,Arial,sans-serif}.r{animation:r 7s ease-in-out infinite}.m{animation:m 24s ease-in-out infinite alternate}@keyframes r{0%,100%{opacity:.08;transform:translateX(-10px)}50%{opacity:.5;transform:translateX(10px)}}@keyframes m{from{transform:translateX(-50px)}to{transform:translateX(50px)}}@media(prefers-reduced-motion:reduce){.r,.m{animation:none}.r{opacity:.3}}</style>
<defs>${gradient('sky', c.sky)}${gradient('lake', c.lake)}
<radialGradient id="sun"><stop offset="0" stop-color="${c.sun}" stop-opacity=".95"/><stop offset=".16" stop-color="${c.sun}" stop-opacity=".5"/><stop offset="1" stop-color="${c.sun}" stop-opacity="0"/></radialGradient>
<linearGradient id="fade" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".6"/><stop offset="1" stop-color="#fff" stop-opacity=".08"/></linearGradient>
<mask id="water"><rect y="${SHORE}" width="${W}" height="${H - SHORE}" fill="url(#fade)"/></mask>
<filter id="soft" x="-20%" y="-150%" width="140%" height="400%"><feGaussianBlur stdDeviation="22 7"/></filter>
<clipPath id="card"><rect width="${W}" height="${H}" rx="14"/></clipPath></defs>
<g clip-path="url(#card)">
<rect width="${W}" height="${SHORE}" fill="url(#sky)"/>
<g fill="#fff">${stars}</g>
<circle cx="415" cy="236" r="190" fill="url(#sun)"/>
<path d="${ridge('far', 212, 44, 0.9)}" fill="${c.ridges[0]}"/>
<path d="${ridge('middle', 246, 34, 0.7)}" fill="${c.ridges[1]}"/>
<ellipse class="m" cx="420" cy="268" rx="420" ry="12" fill="${c.mist}" opacity=".28" filter="url(#soft)"/>
<path d="${ridge('near', 280, 20, 0.5)}" fill="${c.ridges[2]}"/>
<ellipse class="m" cx="800" cy="296" rx="460" ry="9" fill="${c.mist}" opacity=".2" filter="url(#soft)"/>
<g id="shore">${layers.map((l, i) => `<path d="${l.join('')}" fill="${c.trees[i]}"/>`).join('')}<path d="${shore}" fill="${c.ground}"/></g>
<rect y="${SHORE}" width="${W}" height="${H - SHORE}" fill="url(#lake)"/>
<g mask="url(#water)"><use xlink:href="#shore" href="#shore" transform="matrix(1 0 0 -.8 0 ${n(SHORE * 1.8)})"/></g>
<g stroke="${c.sun}" stroke-width="1.4" stroke-linecap="round">${ripples}</g>
${stats.map(([value, text], i) => `<text x="${PAD + i * 205}" y="58" fill="${c.text}" font-size="32" font-weight="700">${value}</text><text x="${PAD + i * 205}" y="82" fill="${c.muted}" font-size="17">${text}</text>`).join('\n')}
<g fill="${c.text}" font-size="17">${months}</g>
</g>
</svg>
`);
}
console.log(label(), 'done');
function label() { return `${total} contributions, ${active} active days, streak ${streak}, top ${best.contributionCount}`; }
