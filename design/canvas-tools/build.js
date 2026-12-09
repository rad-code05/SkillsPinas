// Builds Dusk start-screen artboards from src/*.src.html.
// usage: node build.js <ThemeDusk.dc.html> <logo.js> <srcDir> <outProjectDir>
const fs = require('fs');
const path = require('path');
const [themeFile, logoFile, srcDir, outDir] = process.argv.slice(2);
const L = require(path.resolve(logoFile));

const theme = fs.readFileSync(themeFile, 'utf8');
let skyline = theme.match(/<svg viewBox="(?:0 0 1440 260|0 50 1440 210)"[\s\S]*?<\/svg>/)[0];
skyline = skyline.replace('height: 30vh', 'height: 30cqh');

// SVG from logo.js uses self-closing tags; the canvas format wants explicit closes.
const closeTags = (s) => s.replace(/<(\w+)([^<>]*?)\/>/g, '<$1$2></$1>');
const icon = closeTags(L.icon({ size: 40 }))
  .replace(' role="img" aria-label="SkillsPinas"', ' aria-hidden="true" style="flex: none; display: block"')
  .replace(/(<rect x="16" y="1" width="48" height="42" rx="10" fill="#0B2B36")/, '$1 stroke="rgba(255,255,255,.35)" stroke-width="1"');
const mark = closeTags(L.mark({ theme: 'dark', size: 104, title: false }))
  .replace(' role="img" aria-label="SkillsPinas"', ' aria-hidden="true" style="display: block"');

const HEAD = (title) => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>${title}</title>
<script src="./support.js"></script>
</head>
<body>
<x-dc>
<helmet>
<link href="https://fonts.googleapis.com/css2?family=Poppins:wght@500;600;700&amp;family=Inter:wght@400;500;600&amp;display=swap" rel="stylesheet">
<style>
body{margin:0;background:#0B2B36}
a{color:#0B2B36}a:hover{color:#C4492B}
input,button,select,textarea{font:inherit}
input:focus-visible,button:focus-visible,a:focus-visible,select:focus-visible{outline:2px solid #FF7A59;outline-offset:2px}
</style>
</helmet>
<div style="position: relative; min-height: 100cqh; overflow: hidden; display: flex; flex-direction: column; background: linear-gradient(180deg, #0B2B36 0%, #11495A 38%, #1E6D79 58%, #D98C72 82%, #F3B489 100%); color: #fff; font-family: Inter, system-ui, sans-serif; font-size: 15px; line-height: 1.5">

${skyline}

<header style="position: relative; display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 12px 16px; padding: clamp(16px, 3cqi, 40px) clamp(18px, 4cqi, 56px)">
<a href="Main.dc.html" style="display: inline-flex; align-items: center; gap: 12px; min-height: 44px; color: #fff; text-decoration: none; font-family: Poppins, sans-serif; font-weight: 600; font-size: 24px; letter-spacing: -0.01em">${icon}<span>skillspinas<span style="color: #FF7A59">.</span></span></a>
<div role="group" aria-label="Language" style="display: flex; align-items: center; gap: 10px">
<sc-for list="{{langs}}" as="l" hint-placeholder-count="3">
<button type="button" aria-pressed="{{l.on}}" onClick="{{l.pick}}" style="min-width: 44px; height: 44px; padding: 0 4px; border: 0; background: none; color: {{l.col}}; font: 500 12px Poppins, sans-serif; letter-spacing: .24em; cursor: pointer; border-bottom: {{l.line}}">{{l.t}}</button>
</sc-for>
<span data-hero-extra aria-hidden="true" style="width: 36px; height: 1px; background: #fff"></span>
</div>
</header>

<main style="position: relative; flex: 1; display: flex; flex-wrap: wrap; align-items: flex-start; justify-content: space-between; gap: 32px 40px; padding: clamp(4px, 1.6cqi, 24px) clamp(18px, 4cqi, 56px) clamp(150px, 26cqh, 290px)">`;

const FOOT = `</main>

<div data-hero-extra aria-hidden="true" style="position: absolute; right: clamp(14px, 2cqi, 28px); bottom: clamp(24px, 4cqh, 48px); display: flex; flex-direction: column; align-items: center; gap: 14px; font-family: Poppins, sans-serif; font-weight: 500; font-size: 11px; letter-spacing: .3em; color: #fff">
<span style="writing-mode: vertical-rl">EST. 2026 · PILIPINAS</span>
<span style="width: 1px; height: 36px; background: #fff"></span>
</div>
</div>
</x-dc>`;

const MARK = `<span data-hero-extra style="display: block">${mark}</span>`;

fs.mkdirSync(outDir, { recursive: true });
for (const f of fs.readdirSync(srcDir).filter((f) => f.endsWith('.src.html'))) {
  let s = fs.readFileSync(path.join(srcDir, f), 'utf8');
  s = s.replace(/@@HEAD:([^@]+)@@/, (_, t) => HEAD(t)).replace('@@FOOT@@', FOOT).replace('@@MARK@@', MARK);
  if (/@@/.test(s)) throw new Error('unreplaced token in ' + f);
  if (/\d(vw|vh)\b/.test(s.replace(skyline, ''))) console.warn('warning: vw/vh left in', f);
  const out = path.join(outDir, f.replace('.src.html', '.dc.html'));
  fs.writeFileSync(out, s);
  console.log('built', out, s.length);
}
