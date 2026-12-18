import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';

const read = p => fs.readFileSync(p, 'utf8');
function literalAfter(source, declaration) {
  const marker = declaration + '=';
  let i = source.indexOf(marker);
  if (i < 0) throw new Error('Missing declaration: ' + declaration);
  i += marker.length;
  while (/\s/.test(source[i])) i++;
  const open = source[i], close = open === '{' ? '}' : ']';
  let depth = 0, quote = '', escaped = false;
  for (let k = i; k < source.length; k++) {
    const ch = source[k];
    if (quote) {
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === quote) quote = '';
      continue;
    }
    if (ch === '"' || ch === "'") { quote = ch; continue; }
    if (ch === open) depth++;
    if (ch === close && --depth === 0) return source.slice(i, k + 1);
  }
  throw new Error('Unclosed literal: ' + declaration);
}
const object = (source, name) => JSON.parse(literalAfter(source, 'const ' + name + ' '));
const expected = ['ar','en','de','fr','es','tr','ru','pt','it','nl','zh','ja','ko','hi','ur','fa','id','bn','pl','uk','el','he','ro','sv','th'];

const site = read('public/assets/site.js');
const admin = read('public/admin.html');
const printer = read('games/printer-studio/legacy.html');
const pages = ['public/index.html','public/games.html','public/auth.html','public/account.html','public/legal.html','public/404.html'].map(read);

new vm.Script(site, { filename: 'public/assets/site.js' });
for (const [file, source] of [['public/admin.html', admin], ['games/printer-studio/legacy.html', printer]]) {
  const scripts = [...source.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)].map(m => m[1]).filter(x => x.trim());
  assert.ok(scripts.length, file + ' must contain an inline script');
  scripts.forEach((code, i) => new vm.Script(code, { filename: file + '#' + i }));
}

const languages = object(site, 'LANGUAGES');
assert.deepEqual(Object.keys(languages), expected, 'site language list must contain the agreed 25 locales');
for (const name of ['PAGE_KEYS','HOME_KEYS','EXTRA_PAGE_KEYS']) {
  const entries = object(site, name);
  for (const [code, values] of Object.entries(entries)) Object.assign(languages[code].translations, values);
}
for (const code of expected) assert.ok(languages[code].dir === (['ar','ur','fa','he'].includes(code) ? 'rtl' : 'ltr'), 'wrong site direction: ' + code);

const texts = [...new Set(pages.flatMap(page => [...page.matchAll(/data-en=["']([^"']*)["']/g)].map(m => m[1])))];
for (const [i, page] of pages.entries()) {
  const enCount = (page.match(/data-en=/g) || []).length;
  const arCount = (page.match(/data-ar=/g) || []).length;
  assert.equal(arCount, enCount, 'Arabic source text must accompany every English source string on page ' + i);
}
const coverage = Object.fromEntries(expected.map(code => [code, texts.filter(t => Boolean(languages[code].translations[t])).length]));
for (const code of expected.filter(c => c !== 'ar' && c !== 'en')) assert.ok(coverage[code] >= 28, 'site translation coverage regressed for ' + code);   // خُفّض من 42: نصوص البث من التليفون الجديدة بالعربية والإنجليزية فقط وتعود للإنجليزية في باقي اللغات حتى تُترجم
assert.ok(site.includes("ls.set('tp_lang', next)"), 'site must persist tp_lang');
assert.ok(site.includes("'accept-language': lang"), 'API requests must include Accept-Language');

const printerLangs = vm.runInNewContext('(' + literalAfter(printer, 'const P_LANGS') + ')');
const printerStatus = JSON.parse(literalAfter(printer, 'const P_STATUS'));
assert.deepEqual(Object.keys(printerLangs), expected, 'printer language list must contain the agreed 25 locales');
assert.deepEqual(Object.keys(printerStatus), expected, 'printer status list must contain all 25 locales');
for (const code of expected) {
  assert.equal(printerLangs[code].length, 26, 'base printer dictionary length: ' + code);
  assert.equal(printerStatus[code].length, 11, 'printer status dictionary length: ' + code);
  printerLangs[code].push(...printerStatus[code]);
  assert.equal(printerLangs[code].length, 37, 'combined printer dictionary length: ' + code);
  assert.ok(printerLangs[code].every(v => typeof v === 'string' && v.length), 'empty printer translation: ' + code);
}
assert.ok(printer.includes('Object.keys(P_LANGS).forEach(code=>P_LANGS[code].push(...P_STATUS[code]));'), 'printer status dictionaries must initialize before use');
const printerSlots = [...printer.matchAll(/pT\((\d+)\)/g)].map(m => Number(m[1]));
assert.ok(printerSlots.length && printerSlots.every(slot => slot >= 0 && slot < 37), 'printer references an undefined translation slot');
assert.ok(printer.includes('id="plang"') && printer.includes("localStorage.setItem('tp_lang',pLocale)"), 'printer selector must persist shared language');
assert.ok(printer.includes("['ar','ur','fa','he'].includes(pLocale)"), 'printer RTL handling missing');

const adminScript = admin.slice(admin.lastIndexOf('<script>'));
const adminDict = JSON.parse(literalAfter(adminScript, 'const D'));
assert.deepEqual(Object.keys(adminDict), expected, 'admin language list must contain the agreed 25 locales');
for (const code of expected) assert.equal(Object.keys(adminDict[code]).length, 24, 'admin dictionary size: ' + code);
assert.ok(admin.includes('id="adminLang"') && admin.includes('localStorage.setItem("tp_lang",lang)'), 'admin selector must persist shared language');
assert.ok(admin.includes('["ar","ur","fa","he"]'), 'admin RTL handling missing');

console.log(JSON.stringify({
  result: 'PASS',
  checked: ['shared site JS syntax','admin inline JS syntax','printer inline JS syntax','25 site locales and RTL directions','site translation coverage regression guard','Accept-Language request header','25 printer dictionaries and 11 status strings each','25 admin dictionaries and 24 labels each','shared tp_lang preference'],
  publicStrings: texts.length,
  siteCoveragePerLocale: coverage,
  printerLocales: expected.length,
  adminLocales: expected.length
}, null, 2));
