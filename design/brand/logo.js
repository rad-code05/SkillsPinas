// SkillsPinas mark (v2): seven neighbours (2 women, 5 men) carry a bahay kubo on two
// bamboo poles — bayanihan — under the eight-rayed Philippine sun.
// 3D feel: hut in three-quarter view (front + shaded side), carriers in two rows
// (front row full tone, back row smaller and lighter).
// usage: node logo.js <preview.html>
const fs = require('fs');
const f = (n) => +n.toFixed(2);

const PALETTES = {
  dark: { ink: '#FFFFFF', shade: '#A9CDD4', sun: '#FFC14D', glow: '#FFC14D' },
  light: { ink: '#0B2B36', shade: '#4C7480', sun: '#E8A21A', glow: '#E8A21A' },
};

function sun(cx, cy, r, color) {
  let o = `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${color}"/>`;
  for (let i = 0; i < 8; i++) {
    const a = (i * 45 - 90) * Math.PI / 180, w = 0.17, r0 = r + 1.3, r1 = r + 6.8;
    const p = (ang, rr) => `${f(cx + Math.cos(ang) * rr)} ${f(cy + Math.sin(ang) * rr)}`;
    o += `<path d="M${p(a - w, r0)} L${p(a, r1)} L${p(a + w, r0)}Z" fill="${color}"/>`;
  }
  return o;
}

// One carrier. x = centre, top = head centre y, s = scale, pole = y of the pole they hold,
// girl = dress + ponytail.
function person(x, top, s, pole, color, girl) {
  const hr = 2.5 * s, sh = top + hr + 1 * s;               // shoulder line
  let o = `<circle cx="${f(x)}" cy="${f(top)}" r="${f(hr)}" fill="${color}"/>`;
  if (girl) o += `<circle cx="${f(x - 2.4 * s)}" cy="${f(top + 0.6 * s)}" r="${f(1.3 * s)}" fill="${color}"/>`; // ponytail
  if (girl) {
    // dress: narrow at shoulders, flared hem
    o += `<path d="M${f(x - 2.3 * s)} ${f(sh)} h${f(4.6 * s)} l${f(1.6 * s)} ${f(7.4 * s)} h${f(-7.8 * s)} Z" fill="${color}"/>`;
    const hip = sh + 7.4 * s;
    o += `<path d="M${f(x - 1.2 * s)} ${f(hip)} L${f(x - 1.8 * s)} ${f(hip + 4.2 * s)} M${f(x + 1.2 * s)} ${f(hip)} L${f(x + 1.8 * s)} ${f(hip + 4.2 * s)}" stroke="${color}" stroke-width="${f(1.7 * s)}" stroke-linecap="round"/>`;
  } else {
    // shirt + shorts silhouette: broad shoulders tapering to the waist
    o += `<path d="M${f(x - 3 * s)} ${f(sh)} h${f(6 * s)} l${f(-0.8 * s)} ${f(6.2 * s)} h${f(-4.4 * s)} Z" fill="${color}"/>`;
    const hip = sh + 6.2 * s;
    o += `<path d="M${f(x - 1.3 * s)} ${f(hip)} L${f(x - 2.8 * s)} ${f(hip + 5.4 * s)} M${f(x + 1.3 * s)} ${f(hip)} L${f(x + 2.8 * s)} ${f(hip + 5.4 * s)}" stroke="${color}" stroke-width="${f(2 * s)}" stroke-linecap="round"/>`;
  }
  // raised arm to the pole, beside the head
  o += `<path d="M${f(x + 2.4 * s)} ${f(sh + 0.6 * s)} L${f(x + 3.6 * s)} ${f(pole + 0.6)}" stroke="${color}" stroke-width="${f(1.8 * s)}" stroke-linecap="round"/>`;
  return o;
}

function hut(p) {
  // front face (gable + body) faces the viewer; the side recedes up-right in shade
  return (
    // side roof slope and side wall (shade)
    `<path d="M36 14 L47 10.5 L60 25.5 L49 29 Z" fill="${p.shade}"/>` +
    `<path d="M46.5 29 L57 25.8 L57 32.6 L46.5 36 Z" fill="${p.shade}"/>` +
    // front gable roof and front wall (ink)
    `<path d="M23 29.5 L36 14 L49 29.5 Z" fill="${p.ink}"/>` +
    `<rect x="26" y="29" width="20.5" height="7" fill="${p.ink}"/>` +
    // lit window + door on the front
    `<rect x="29" y="30.8" width="5" height="3.4" fill="${p.glow}"/>` +
    `<rect x="38.5" y="30.4" width="4" height="5.6" fill="${p.glow}" opacity=".85"/>` +
    // stilts down to the poles
    [27.5, 35.5, 43.5].map((x) => `<rect x="${x}" y="36" width="1.8" height="5.4" fill="${p.ink}"/>`).join('') +
    `<rect x="54.6" y="32" width="1.6" height="5.4" fill="${p.shade}"/>`
  );
}

function mark({ theme = 'dark', size = 80, title = true } = {}) {
  const p = PALETTES[theme];
  const backPole = `<rect x="14" y="37.2" width="58" height="2" rx="1" fill="${p.shade}"/>`;
  const frontPole = `<rect x="4" y="41" width="68" height="2.6" rx="1.3" fill="${p.ink}"/>`;
  // back row: 3 carriers (1 woman), smaller and lighter, standing between the front row
  const back = [[21, false], [39, true], [58, false]].map(([x, g]) => person(x, 44.2, 0.82, 37.2, p.shade, g)).join('');
  // front row: 4 carriers (1 woman)
  const front = [[11, false], [30, true], [49, false], [67, false]].map(([x, g]) => person(x, 47.2, 1, 41, p.ink, g)).join('');
  const t = title ? '<title>SkillsPinas</title>' : '';
  const h = size * 64 / 80;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 64" width="${size}" height="${f(h)}" role="img" aria-label="SkillsPinas">${t}${sun(41, 11.5, 5, p.sun)}${backPole}${back}${hut(p)}${frontPole}${front}</svg>`;
}

// Small sizes: sun + three-quarter hut only, on a rounded tile
function icon({ theme = 'dark', bg = '#0B2B36', size = 32 } = {}) {
  const p = PALETTES[theme];
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="16 1 48 42" width="${size}" height="${size}" role="img" aria-label="SkillsPinas"><rect x="16" y="1" width="48" height="42" rx="10" fill="${bg}"/>${sun(41, 11.5, 5, p.sun)}${hut(p)}</svg>`;
}

module.exports = { mark, icon };

if (require.main === module) {
  const out = process.argv[2];
  const row = (bg, theme, sizes) => `<div style="background:${bg};padding:24px;display:flex;gap:28px;align-items:flex-end">${sizes.map((s) => mark({ theme, size: s })).join('')}</div>`;
  fs.writeFileSync(out, `<html><body style="margin:0">` + row('#0B2B36', 'dark', [320, 120, 60, 40]) + row('#F6F8F7', 'light', [320, 120, 60, 40]) +
    `<div style="padding:24px;display:flex;gap:20px;align-items:flex-end;background:#ddd">${[64, 32, 16].map((s) => icon({ size: s })).join('')}</div></body></html>`);
  console.log('ok');
}
