// A tab opened with an opener can navigate the page that opened it (reverse
// tabnabbing). Browsers imply noopener for <a target="_blank">, but not for
// window.open(url), and an old browser implies nothing. noreferrer is not
// required: the Referer to GitHub, amruta.org and YouTube harms nothing.
//
// Read from the files on disk, not from what index.html loads: the bookmarklet
// scripts run on other sites and are never loaded by the page.
const { describe, it } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const SITE = path.join(__dirname, '..', 'site');

function siteSources() {
  const top = fs.readdirSync(SITE).filter((f) => /\.(html|js)$/.test(f));
  const js = fs.readdirSync(path.join(SITE, 'js')).filter((f) => f.endsWith('.js')).map((f) => 'js/' + f);
  return [...top, ...js].map((name) => ({ name, text: fs.readFileSync(path.join(SITE, name), 'utf8') }));
}

function lineOf(text, at) {
  return text.slice(0, at).split('\n').length;
}

// window.open sites that need the returned handle, which 'noopener' nulls.
const OPEN_ALLOWED = {
  // The tab is opened on the click, before any wait, or the popup blocker
  // takes it; the watch URL is only known later and is set through the handle.
  'js/yt_watch.js': ["g.open('about:blank'"],
};

function blankTargetsWithoutRel(name, text) {
  const out = [];
  for (const m of text.matchAll(/target=\\?["']_blank\\?["']/g)) {
    const start = text.lastIndexOf('<', m.index);
    const end = text.indexOf('>', m.index);
    const tag = text.slice(start, end === -1 ? undefined : end + 1);
    if (!/rel=\\?["'][^"']*\bnoopener\b/.test(tag)) out.push(name + ':' + lineOf(text, m.index));
  }
  return out;
}

function domTargetsWithoutRel(name, text) {
  const out = [];
  const lines = text.split('\n');
  lines.forEach((line, i) => {
    const m = line.match(/([\w$.]+)\.target\s*=\s*["']_blank["']|setAttribute\(\s*["']target["']\s*,\s*["']_blank["']/);
    if (!m) return;
    const near = lines.slice(Math.max(0, i - 5), i + 6).join('\n');
    const ok = m[1]
      ? new RegExp(m[1].replace(/[$.]/g, '\\$&') + '\\.rel\\s*=\\s*["\'][^"\']*\\bnoopener\\b').test(near)
      : /setAttribute\(\s*["']rel["']\s*,\s*["'][^"']*\bnoopener\b/.test(near);
    if (!ok) out.push(name + ':' + (i + 1));
  });
  return out;
}

function callText(text, openParen) {
  let depth = 0;
  for (let i = openParen; i < text.length; i++) {
    if (text[i] === '(') depth++;
    else if (text[i] === ')' && --depth === 0) return text.slice(openParen, i + 1);
  }
  return text.slice(openParen);
}

function windowOpensWithoutNoopener(name, text) {
  const out = [];
  const code = text.replace(/^\s*\/\/.*$/gm, (c) => ' '.repeat(c.length));
  for (const m of code.matchAll(/([\w$.]+)\.open\s*\(/g)) {
    if (/(^|\.)caches$/.test(m[1])) continue;
    const call = callText(code, m.index + m[0].length - 1);
    if (/^\(\s*["'](GET|POST|PUT|PATCH|DELETE|HEAD)["']/.test(call)) continue;
    if (/["']noopener["']/.test(call)) continue;
    const allowed = (OPEN_ALLOWED[name] || []).some((head) => (m[0] + call.slice(1)).startsWith(head));
    if (!allowed) out.push(name + ':' + lineOf(text, m.index) + ' ' + m[0] + call.slice(1));
  }
  return out;
}

describe('new tabs never get a handle back to the site', () => {
  it('reads the bookmarklet scripts and the other pages, not only index.html', () => {
    const names = siteSources().map((s) => s.name);
    for (const n of ['index.html', 'styleguide.html', 'js/bookmarklet.js', 'js/yt_watch.js']) {
      assert.ok(names.includes(n), n + ' is scanned');
    }
  });

  it('every target="_blank" tag carries rel="noopener"', () => {
    const bad = siteSources().flatMap((s) => blankTargetsWithoutRel(s.name, s.text));
    assert.deepStrictEqual(bad, [], 'target="_blank" without rel="noopener":\n' + bad.join('\n'));
  });

  it('every DOM-built target = "_blank" also sets rel = "noopener"', () => {
    const bad = siteSources().flatMap((s) => domTargetsWithoutRel(s.name, s.text));
    assert.deepStrictEqual(bad, [], '.target = "_blank" without .rel = "noopener":\n' + bad.join('\n'));
  });

  it("every window.open passes 'noopener', unless it needs the handle", () => {
    const bad = siteSources().flatMap((s) => windowOpensWithoutNoopener(s.name, s.text));
    assert.deepStrictEqual(bad, [], "window.open without 'noopener':\n" + bad.join('\n'));
  });

  it('the guard itself catches what it is for', () => {
    assert.deepStrictEqual(blankTargetsWithoutRel('x', '<a href="' + "' + h + '" + '" target="_blank">'), ['x:1']);
    assert.deepStrictEqual(blankTargetsWithoutRel('x', '<a target="_blank" rel="noopener" href="#">'), []);
    assert.deepStrictEqual(domTargetsWithoutRel('x', "a.target = '_blank';\na.href = u;"), ['x:1']);
    assert.deepStrictEqual(domTargetsWithoutRel('x', "a.target = '_blank';\na.rel = 'noopener';"), []);
    assert.strictEqual(windowOpensWithoutNoopener('x', 'window.open(f(a), b);').length, 1);
    assert.deepStrictEqual(windowOpensWithoutNoopener('x', "window.open(f(a), '_blank', 'noopener');"), []);
    assert.deepStrictEqual(windowOpensWithoutNoopener('x', "x.open('GET', url, true); caches.open(N);"), []);
  });
});
