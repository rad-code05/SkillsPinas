// Dusk theme skyline (v4):
//   Mayon behind the city, low hills, 7 buildings in the centre with 2 bahay kubo
//   set between them (each flanked by 2 coconut palms), palm groves on the left
//   and right edges, water with reflections.
// v4: palms shorter than the tallest buildings and Mayon lower, so the whole scene
//   fits a short viewBox (0 50 1440 210). The SVG height follows the width
//   (max(150px, 14.6cqi)), so wide screens never slice the tops off; narrow
//   screens only trim the sides.
// usage: node scene.js <src.dc.html> <dst.dc.html> <preview.html>
//   (as a module: require('./scene.js') gives { inner, VIEWBOX } for react.js)
const fs = require('fs');

let seed = 23;
const rnd = () => { seed = (seed * 9301 + 49297) % 233280; return seed / 233280; };
const f1 = (n) => n.toFixed(1);
const GROUND = 230;
const DARK = '#081C24';
const PALM = '#05141A';
const GLOW = '#FFC978';

const mayon =
  `<path d="M420 ${GROUND} C 560 216, 670 140, 712 82 Q 720 77 728 82 C 770 140, 880 216, 1020 ${GROUND} Z" fill="#17505D"></path>` +
  `<path d="M721 74 C 732 66, 756 68, 770 62 S 806 56, 828 59" fill="none" stroke="#F3D7C6" stroke-width="7" stroke-linecap="round" opacity=".28"></path>`;

const hills = `<path d="M0 214 C 120 196, 220 206, 320 212 C 420 218, 520 204, 620 214 C 760 226, 900 206, 1040 210 C 1180 214, 1300 200, 1440 208 L 1440 ${GROUND} L 0 ${GROUND} Z" fill="#0F3843"></path>`;

function building(x, w, h) {
  const y = GROUND - h;
  let o = `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${DARK}"></rect>`;
  for (let wy = y + 10; wy < GROUND - 8; wy += 14)
    for (let wx = x + 6; wx < x + w - 6; wx += 11)
      if (rnd() < 0.3) o += `<rect x="${wx}" y="${wy}" width="4" height="6" fill="${GLOW}" opacity="${(0.55 + rnd() * 0.45).toFixed(2)}"></rect>`;
  return o;
}

function kubo(x, w, s) {
  const stilt = 12 * s, bodyH = 22 * s, bodyTop = GROUND - stilt - bodyH;
  const apex = bodyTop - 30 * s, ov = 7 * s;
  let o = '';
  for (const sx of [x + 3 * s, x + w / 2 - 1.5 * s, x + w - 6 * s]) o += `<rect x="${f1(sx)}" y="${f1(GROUND - stilt)}" width="${f1(3 * s)}" height="${f1(stilt)}" fill="${DARK}"></rect>`;
  o += `<rect x="${f1(x)}" y="${f1(bodyTop)}" width="${f1(w)}" height="${f1(bodyH)}" fill="${DARK}"></rect>`;
  o += `<path d="M${f1(x - ov)} ${f1(bodyTop + 4 * s)} L ${f1(x + w / 2)} ${f1(apex)} L ${f1(x + w + ov)} ${f1(bodyTop + 4 * s)} Z" fill="${DARK}"></path>`;
  o += `<rect x="${f1(x + w * 0.22)}" y="${f1(bodyTop + 6 * s)}" width="${f1(w * 0.26)}" height="${f1(9 * s)}" fill="${GLOW}" opacity=".9"></rect>`;
  o += `<rect x="${f1(x + w * 0.62)}" y="${f1(GROUND - stilt - 2 * s)}" width="${f1(10 * s)}" height="${f1(2 * s)}" fill="${DARK}"></rect>`;
  o += `<path d="M${f1(x + w * 0.64)} ${f1(GROUND - stilt)} L ${f1(x + w * 0.74)} ${GROUND}" stroke="${DARK}" stroke-width="${f1(2 * s)}"></path>`;
  return o;
}

function palm(x, h, lean, s) {
  const T = [x + lean, GROUND - h];
  let o = `<path d="M${x} ${GROUND} Q ${f1(x + lean * 0.1)} ${f1(GROUND - h * 0.5)} ${f1(T[0])} ${f1(T[1])}" fill="none" stroke="${PALM}" stroke-width="${f1(5.5 * s)}" stroke-linecap="round"></path>`;
  const fr = [[180, 46, 26], [150, 40, 10], [118, 30, -4], [90, 22, -10], [62, 30, -4], [30, 40, 10], [0, 46, 26], [205, 34, 30], [-25, 34, 30]];
  for (const [ad, l, d] of fr) {
    const a = ad * Math.PI / 180, L = l * s, w = 5.5 * s;
    const tx = T[0] + Math.cos(a) * L, ty = T[1] - Math.sin(a) * L * 0.6 + d * s;
    const mx = T[0] + Math.cos(a) * L * 0.55, my = T[1] - Math.sin(a) * L * 0.6 - 10 * s;
    o += `<path d="M${f1(T[0])} ${f1(T[1] - w * 0.3)} Q ${f1(mx)} ${f1(my - w)} ${f1(tx)} ${f1(ty)} Q ${f1(mx)} ${f1(my + w * 1.2)} ${f1(T[0])} ${f1(T[1] + w * 0.5)}Z" fill="${PALM}"></path>`;
  }
  o += [[-3.5, 4], [3.5, 4], [0, 7]].map(([dx, dy]) => `<circle cx="${f1(T[0] + dx * s)}" cy="${f1(T[1] + dy * s)}" r="${f1(3 * s)}" fill="${PALM}"></circle>`).join('');
  return o;
}

// ---- centre: B B | palm kubo palm | B B B | palm kubo palm | B B  (7 buildings, 2 huts)
const parts = [
  ['b', 58, 70], ['b', 66, 92],
  ['hut', 56],
  ['b', 62, 104], ['b', 72, 114], ['b', 60, 108],
  ['hut', 52],
  ['b', 66, 96], ['b', 56, 74],
];
const HUT_SLOT = 150;   // room for palm + hut + palm
const GAP = 4;
const total = parts.reduce((t, p) => t + (p[0] === 'b' ? p[1] : HUT_SLOT) + GAP, -GAP);
let x = Math.round(720 - total / 2);
let centreB = '', centreHut = '', centrePalm = '';
for (const p of parts) {
  if (p[0] === 'b') { centreB += building(x, p[1], p[2]); x += p[1] + GAP; continue; }
  const w = p[1], hx = x + (HUT_SLOT - w) / 2;
  centreHut += kubo(hx, w, 1);
  centrePalm += palm(x + 16, 88, -6, 0.75) + palm(x + HUT_SLOT - 16, 96, 7, 0.8);
  x += HUT_SLOT + GAP;
}

// ---- edges: palm groves
const edgePalms = [[24, 116, 8, 0.85], [92, 90, -8, 0.72], [164, 106, 9, 0.8], [236, 80, -6, 0.68],
  [1204, 82, 6, 0.68], [1276, 108, -9, 0.8], [1348, 92, 8, 0.72], [1418, 118, -8, 0.85]]
  .map((p) => palm(...p)).join('');

const water = `<rect x="0" y="${GROUND}" width="1440" height="30" fill="#0A2530"></rect><rect x="0" y="236" width="1440" height="1" fill="${GLOW}" opacity=".25"></rect><rect x="300" y="244" width="220" height="1" fill="${GLOW}" opacity=".18"></rect><rect x="860" y="250" width="300" height="1" fill="${GLOW}" opacity=".18"></rect>`;

// ---- sides: 3 shorter buildings each side, behind the edge palms
const sideB = [[150, 52, 54], [206, 60, 76], [270, 50, 60], [1112, 50, 62], [1166, 62, 78], [1232, 52, 52]].map((b) => building(...b)).join('');

const inner = mayon + hills + sideB + centreB + centreHut + centrePalm + edgePalms + water;

const VIEWBOX = '0 50 1440 210';
module.exports = { inner, VIEWBOX };

if (require.main === module) {
  const [src, dst, prev] = process.argv.slice(2);
  let h = fs.readFileSync(src, 'utf8');
  const HEIGHT = 'height: max(150px, 14.6cqi)';   // 14.6 = 210 / 1440: full scene, never sliced at the top
  const re = /(<svg viewBox="(?:0 0 1440 260|0 50 1440 210)"[^>]*>)[\s\S]*?(<\/svg>)/;
  if (!re.test(h)) throw new Error('skyline svg not found');
  h = h.replace(re, (_, open, close) => open
    .replace(/viewBox="[^"]*"/, `viewBox="${VIEWBOX}"`)
    .replace(/height: [^;]*;( min-height: [^;]*;)?( max-height: [^;]*;)?/, HEIGHT + ';') + inner + close);
  fs.writeFileSync(dst, h);
  fs.writeFileSync(prev, `<html><body style="margin:0;background:linear-gradient(180deg,#11495A,#1E6D79 40%,#D98C72 80%,#F3B489)"><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 50 1440 210" width="1440" height="210">${inner}</svg></body></html>`);
  console.log('ok', h.length, 'centre width', total);
}
