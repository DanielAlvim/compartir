#!/usr/bin/env node
/* Compartir – shows the name Compartir wherever the app used to show "pinn." (texts, not technical names).
   Run on a fresh pinn. version: node compartir/rebrand.js
   Untouched on purpose: comments, file names, routes (/api/pinn), PINN_* variables, storage keys (pinn.x),
   the version log of pinn. and the "Support pinn." card – that one belongs to the original author. */
'use strict';
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');
const ROOT = path.join(__dirname, '..');
const REPO = 'DanielAlvim/compartir';
const KEEP_KEYS = /^settings\.github\.support/;
const COLORS = [[/#00374A/gi, '#006F6E'], [/#A67B01/gi, '#BF5517']];

// "pinn." ends in a dot: decide whether the dot also closed the sentence
function brand(s) {
  if (inTexts) s = s.replace(/pinn\.(iss|ist)ä/g, 'Compartir$1a').replace(/pinn\.iin/g, 'Compartiriin');   // Finnish endings
  return s.replace(/(^|[^\w\/.@-])([Pp]inn)(\\?\.)?(?![\w\/])/g, (m, pre, name, dot, at) => {
    const rest = s.slice(at + m.length), before = s.slice(0, at + pre.length);
    // Without the dot it is only the name in language files; in code "pinn-chat", "pinn:" … are technical names
    if (!dot) return !inTexts || /^[-:.]\S/.test(rest) ? m : pre + 'Compartir';
    if (dot === '\\.') return pre + 'Compartir';
    const line = before.split('\n').pop();
    const words = (line.match(/[\p{L}\d]+/gu) || []).length;
    const closes = /^(\s*$|\n|<\/?(p|br|div|li)\b)/.test(rest) && words >= 4;
    const next = /^ (\p{Lu}\p{L}*)/u.exec(rest);
    const starts = !!next && words >= 3 && (!isGerman || /^(Bitte|Die|Der|Das|Wenn|Danach|Dann|Es|Ein|Eine|Du|Im|In|Am|Auf|Mit|Ohne|So|Sie|Alle|Nur|Für|Ist|Tippe|Deine|Dein|Jede|Jeder|Über|Bei|Dafür|Dazu|Oder|Kein|Keine)$/.test(next[1]));
    return pre + 'Compartir' + (closes || starts ? '.' : '');
  });
}
let isGerman = false, inTexts = false;

// Calls fn for the text of every string/template of a script; comments and regular expressions are left alone
function mapStrings(src, fn) {
  const run = f => {
    const n = src.length;
    let i = 0;
    const code = nested => {
      let out = '', last = '', depth = 0;
      while (i < n) {
        const c = src[i], d = src[i + 1], from = i;
        if (c === '/' && d === '/') { while (i < n && src[i] !== '\n') i++; out += src.slice(from, i); continue; }
        if (c === '/' && d === '*') { const e = src.indexOf('*/', i + 2); i = e < 0 ? n : e + 2; out += src.slice(from, i); continue; }
        if (c === '/' && (last === '' || /[=(,:;!&|?{}\[+>~]/.test(last) || /\b(return|typeof|case)\s*$/.test(out.slice(-12)))) {
          let cls = false; i++;
          while (i < n && src[i] !== '\n' && (cls || src[i] !== '/')) { if (src[i] === '\\') i++; else if (src[i] === '[') cls = true; else if (src[i] === ']') cls = false; i++; }
          i++; out += src.slice(from, i); last = ')'; continue;
        }
        if (c === '"' || c === "'") {
          i++; while (i < n && src[i] !== c && src[i] !== '\n') { if (src[i] === '\\') i++; i++; }
          out += c + f(src.slice(from + 1, i)) + (src[i] || ''); i++; last = ')'; continue;
        }
        if (c === '`') {
          let s0 = ++i; out += c;
          while (i < n && src[i] !== '`') {
            if (src[i] === '\\') { i += 2; continue; }
            if (src[i] === '$' && src[i + 1] === '{') { out += f(src.slice(s0, i)) + '${'; i += 2; out += code(true) + '}'; i++; s0 = i; continue; }
            i++;
          }
          out += f(src.slice(s0, i)) + '`'; i++; last = ')'; continue;
        }
        if (nested && c === '{') depth++;
        if (nested && c === '}' && depth-- === 0) return out;
        out += c; if (!/\s/.test(c)) last = c; i++;
      }
      return out;
    };
    return code(false);
  };
  if (run(x => x) !== src) throw new Error('script could not be read safely');
  return run(fn);
}
const mapHtml = src => src.split(/(<!--[\s\S]*?-->|<script\b(?![^>]*\bsrc=)[^>]*>[\s\S]*?<\/script>)/).map((p, i) => {
  if (p.startsWith('<!--')) return p;
  if (i % 2) return mapStrings(p, brand);
  inTexts = true; const r = p.replace(/[^<>"]+/g, brand); inTexts = false; return r;
}).join('');

// The test of the update notice expects the new name
const T = path.join(ROOT, '.github/scripts/check-hooks.js');
fs.writeFileSync(T, fs.readFileSync(T, 'utf8').replace('🆕 pinn. 1.119.0 is here', '🆕 Compartir 1.119.0 is here'));

const files = execSync('git ls-files', { cwd: ROOT, encoding: 'utf8', maxBuffer: 1e8 }).split('\n').filter(Boolean);
let changed = 0;
for (const f of files) {
  if (/^(compartir|\.github)\/|\/vendor\/|versionlog|README|\.md$|^migration/.test(f)) continue;
  const abs = path.join(ROOT, f);
  if (!/\.(js|json|html|css|sh|yaml)$|Dockerfile$/.test(f)) continue;
  const src = fs.readFileSync(abs, 'utf8');
  let s = src;
  isGerman = /[./]de[.]/.test(f);
  inTexts = /\/i18n\//.test(f);
  if (/\/i18n\//.test(f)) {
    s = s.replace(/^(\s*"([^"]+)": )(.+?)(,?)$/gm, (m, a, key, val, end) => {
      if (KEEP_KEYS.test(key)) return m;
      let v; try { v = JSON.parse(val); } catch (e) { return m; }
      const w = typeof v === 'string' ? brand(v) : Object.fromEntries(Object.entries(v).map(([k, x]) => [k, brand(x)]));
      return JSON.stringify(w) === JSON.stringify(v) ? m : a + JSON.stringify(w) + end;
    });
  } else if (/addon\.json$|catalog\.json$/.test(f)) {
    s = s.replace(/^(\s*"([a-z]{2})": )(".*")(,?)$/gm, (m, a, l, val, end) => { isGerman = l === 'de'; return a + JSON.stringify(brand(JSON.parse(val))) + end; });
  } else if (/\.js$/.test(f)) {
    s = mapStrings(s, brand);
    // Patterns that recognise messages understand both names (older entries still say pinn.)
    s = s.replace(/^(\s*(?:\[|\.replace\()\/.*)$/gm, l => l.replace(/pinn\\?\.(?=[ -])/, m => m[4] === '\\' ? '(?:pinn\\.|Compartir)' : m));
  } else if (/\.sh$/.test(f)) s = s.replace(/^(?!\s*#).*$/gm, l => l.replace(/(^|[^\w\/.@-])pinn\.(?=[ ,!?"'])/g, '$1Compartir'));
  else if (/\.html$/.test(f) && f !== 'pb_public/index.html') s = mapHtml(s);
  // The support card keeps its wording (see KEEP_KEYS)
  if (f === 'src/parts/pages/settings.html') {
    const o = src.split('\n'), l = s.split('\n');
    s = l.map((x, i) => /settings\.github\.support/.test(x) ? o[i] : x).join('\n');
  }
  // Updates, add-ons and the image come from the own repository, never from pinn.
  if (!/versionlog/.test(f)) s = s.replace(/ghcr\.io\/pinn-shost\/pinn/g, 'ghcr.io/' + REPO.toLowerCase()).replace(/pinn-shost\/pinn/g, REPO);
  if (/\.(js|css|html)$/.test(f)) for (const [a, b] of COLORS) s = s.replace(a, b);
  if (s !== src) { fs.writeFileSync(abs, s); changed++; }
}
console.log(changed + ' files changed');
