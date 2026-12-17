// Static preview of a .dc.html artboard for headless screenshots.
// usage: node dcpreview.js <in.dc.html> <out.html> [propsJSON] [stateJSON] [frameW]
// Renders {{holes}}, <sc-if>, <sc-for> from the component's renderVals() in the browser.
// <dc-import name="X" ...attrs> is rendered recursively from X.dc.html in the same folder
// (attrs become props). Event handlers are dropped. Not the real runtime: for looks only.
const fs = require('fs');
const path = require('path');
const [inp, out, propsJ = '{}', stateJ = '{}', frameW = ''] = process.argv.slice(2);

function parts(file) {
  const h = fs.readFileSync(file, 'utf8');
  const xdc = h.match(/<x-dc>([\s\S]*)<\/x-dc>/)[1];
  const helmet = (xdc.match(/<helmet>([\s\S]*?)<\/helmet>/) || [, ''])[1];
  const tpl = xdc.replace(/<helmet>[\s\S]*?<\/helmet>/, '').replace(/<(\/?)(table|thead|tbody|tr|td|th)\b/g, '<$1x-$2');
  const script = h.match(/<script type="text\/x-dc"[^>]*>([\s\S]*?)<\/script>/)[1];
  return { helmet, tpl, script };
}
const dir = path.dirname(inp);
const comps = {};
(function collect(file, name) {
  if (comps[name]) return;
  const p = parts(file);
  comps[name] = p;
  for (const m of p.tpl.matchAll(/<dc-import name="([^"]+)"/g)) {
    const f = path.join(dir, m[1] + '.dc.html');
    if (fs.existsSync(f)) collect(f, m[1]);
  }
})(inp, '__root');

const helmets = Object.values(comps).map((c) => c.helmet).join('\n');
const tpls = Object.entries(comps).map(([n, c]) => `<template id="tpl-${n}">${c.tpl}</template>`).join('\n');
const scripts = Object.entries(comps).map(([n, c]) =>
  `CLS[${JSON.stringify(n)}] = (function(){ ${c.script}\n return Component; })();`).join('\n');

const runtime = `
class DCLogic { constructor(p){ this.props = p || {}; this.state = {}; } setState(s){ Object.assign(this.state, typeof s === 'function' ? s(this.state) : s); } forceUpdate(){} }
const CLS = {};
${scripts}
function look(p, sc){ p = p.trim(); if (p === 'true') return true; if (p === 'false') return false; if (/^-?\\d+(\\.\\d+)?$/.test(p)) return +p; if (/^'.*'$/.test(p)) return p.slice(1, -1); return p.split('.').reduce((o, k) => o == null ? undefined : o[k], sc); }
function interp(s, sc){ const m = s.match(/^\\s*\\{\\{([^}]+)\\}\\}\\s*$/); if (m) return look(m[1], sc); return s.replace(/\\{\\{([^}]+)\\}\\}/g, (_, p) => { const v = look(p, sc); return v == null ? '' : String(v); }); }
const camel = (s) => s.replace(/-([a-z])/g, (_, c) => c.toUpperCase());
function mount(name, props, state, out){
  const C = CLS[name]; const c = new C(props); if (c.componentDidMount) {}
  if (state) Object.assign(c.state, state);
  const vals = c.renderVals ? c.renderVals() : {};
  render(document.getElementById('tpl-' + name).content, vals, out);
}
function render(node, sc, out){
  for (const ch of [...node.childNodes]) {
    if (ch.nodeType === 3) { const v = ch.textContent.replace(/\{\{([^}]+)\}\}/g, (_, p) => { const x = look(p, sc); return x == null ? '' : String(x); }); out.appendChild(document.createTextNode(v == null ? '' : String(v))); continue; }
    if (ch.nodeType !== 1) continue;
    const tag = ch.localName;
    if (tag === 'sc-if') { if (interp(ch.getAttribute('value'), sc)) render(ch, sc, out); continue; }
    if (tag === 'sc-for') { const list = interp(ch.getAttribute('list'), sc) || []; const as = ch.getAttribute('as'); list.forEach((it, i) => render(ch, Object.assign({}, sc, { [as]: it, $index: i }), out)); continue; }
    if (tag === 'dc-import') {
      const n = ch.getAttribute('name'); const pr = {};
      for (const a of ch.attributes) if (a.name !== 'name' && !a.name.startsWith('hint-')) pr[camel(a.name)] = interp(a.value, sc);
      const box = document.createElement('div'); box.style.cssText = 'display:contents';
      if (CLS[n]) mount(n, pr, (window.CHILD_STATE || {})[n], box); else box.textContent = '[' + n + ']';
      out.appendChild(box); continue;
    }
    const el = ch.namespaceURI === 'http://www.w3.org/2000/svg' ? document.createElementNS(ch.namespaceURI, ch.localName) : document.createElement(ch.localName);
    for (const a of ch.attributes) {
      if (/^on[a-z]/i.test(a.name)) continue;
      let v = interp(a.value, sc);
      if (v === false || v == null) { if (a.name.startsWith('aria-')) v = 'false'; else continue; }
      if (v === true) v = a.name.startsWith('aria-') ? 'true' : '';
      try { el.setAttribute(a.name, String(v)); } catch (e) {}
      if (a.name === 'value' && el.localName === 'input') el.value = String(v);
    }
    render(ch, sc, el); out.appendChild(el);
  }
}
window.CHILD_STATE = ${stateJ}.__child || {};
mount('__root', ${propsJ}, ${stateJ}, document.getElementById('root'));
const h = Math.max(document.documentElement.scrollHeight, document.body.scrollHeight);
document.getElementById('meta-h').setAttribute('content', String(h));
`;

fs.writeFileSync(out, `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta id="meta-h" name="h" content="0">${helmets}<style>x-table{display:table;border-collapse:collapse}x-thead{display:table-header-group}x-tbody{display:table-row-group}x-tr{display:table-row}x-td,x-th{display:table-cell;vertical-align:middle}x-th{font-weight:bold}</style><style>@container phone (max-width: 480px){[data-hero-extra]{display:none !important}}</style></head><body><div id="root"${frameW ? ` style="width:${frameW}px;container-type:inline-size;container-name:phone"` : ''}></div>${tpls}<script>${runtime}</script></body></html>`);
console.log('wrote', out);
