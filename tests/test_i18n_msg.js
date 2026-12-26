const { describe, it } = require('node:test');
const assert = require('node:assert');

const { create, isMsg } = require('../site/js/i18n_msg');

const DICT = {
  uk: {
    'a.hello': 'Привіт',
    'a.count': 'Знайдено {n} {word}',
    'a.option': '{name} [{mode}]',
    'a.mode': 'транскрипт',
    'a.bold': 'Натисніть <strong>{btn}</strong>, потім вставте',
    'a.twice': '{x} і ще раз {x}',
    'a.when': 'оновлено {time}',
  },
  en: {
    'a.hello': 'Hello',
    'a.count': 'Found {n} {word}',
    'a.option': '{name} [{mode}]',
    'a.mode': 'transcript',
    'a.bold': 'Click <strong>{btn}</strong>, then paste',
    'a.twice': '{x} and again {x}',
    'a.when': 'updated {time}',
    'a.only_en': 'English only',
    'a.link': 'See <a href="{href}">{label}</a>',
  },
};
const PLURALS = {
  uk: { talk: { one: 'промова', few: 'промови', many: 'промов' } },
  en: { talk: { one: 'talk', many: 'talks' } },
};

function i18n(lang, extra) {
  return create(Object.assign({ dict: DICT, plurals: PLURALS, lang: lang || 'uk', strict: true }, extra));
}

class FakeEl {
  constructor(attrs) {
    this.attrs = Object.assign({}, attrs);
    this.textContent = '';
    this.innerHTML = '';
  }
  getAttribute(n) { return Object.prototype.hasOwnProperty.call(this.attrs, n) ? this.attrs[n] : null; }
  setAttribute(n, v) { this.attrs[n] = String(v); }
  removeAttribute(n) { delete this.attrs[n]; }
  hasAttribute(n) { return Object.prototype.hasOwnProperty.call(this.attrs, n); }
}
class FakeRoot {
  constructor(els) { this.els = els; }
  querySelectorAll(sel) {
    const name = sel.replace(/^\[|\]$/g, '');
    return this.els.filter((el) => el.hasAttribute(name));
  }
}
function attrsOf(markup) {
  const open = markup.match(/^<[a-z]+([^>]*)>/)[1];
  const out = {};
  for (const m of open.matchAll(/\s([a-z0-9-]+)(?:="([^"]*)")?/g)) {
    out[m[1]] = (m[2] === undefined ? '' : m[2])
      .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
  }
  return out;
}

describe('a message is a value, not a string', () => {
  it('t() returns a message that resolves in the current language', () => {
    const m = i18n('uk').t('a.hello');
    assert.ok(isMsg(m));
    assert.notStrictEqual(typeof m, 'string');
    assert.strictEqual(m.plainText(), 'Привіт');
  });

  it('falls back to English, then to the key', () => {
    const l = i18n('uk');
    assert.strictEqual(l.t('a.only_en').plainText(), 'English only');
    assert.strictEqual(l.t('a.missing').plainText(), 'a.missing');
  });

  it('is frozen', () => {
    const m = i18n().t('a.hello');
    assert.throws(() => { 'use strict'; m.key = 'x'; });
  });

  it('fills every occurrence of a placeholder', () => {
    assert.strictEqual(i18n('en').t('a.twice', { x: 'A' }).plainText(), 'A and again A');
  });

  it('leaves a placeholder it was given no value for', () => {
    assert.strictEqual(i18n('en').t('a.count', { n: 2 }).plainText(), 'Found 2 {word}');
  });

  it('resolves a nested message, a plural and a date in the current language', () => {
    const l = i18n('uk');
    assert.strictEqual(l.t('a.option', { name: 'Puja', mode: l.t('a.mode') }).plainText(), 'Puja [транскрипт]');
    assert.strictEqual(l.t('a.count', { n: 3, word: l.plural(3, 'talk') }).plainText(), 'Знайдено 3 промови');
    assert.strictEqual(l.t('a.count', { n: 11, word: l.plural(11, 'talk') }).plainText(), 'Знайдено 11 промов');
    const at = Date.UTC(2026, 11, 8, 12, 0, 0);
    const opts = { day: 'numeric', month: 'long', timeZone: 'UTC' };
    assert.strictEqual(l.t('a.when', { time: l.date(at, opts) }).plainText(),
      'оновлено ' + new Date(at).toLocaleString('uk-UA', opts));
  });

  it('formats a date in the locale the caller names for the language', () => {
    const l = i18n('en');
    const at = Date.UTC(2026, 8, 6, 14, 5, 0);
    const opts = { day: '2-digit', month: '2-digit', timeZone: 'UTC' };
    const shown = l.t('a.when', { time: l.date(at, opts, { en: 'en-GB' }) }).plainText();
    assert.strictEqual(shown, 'updated ' + new Date(at).toLocaleString('en-GB', opts));
  });

  it('takes the plural rule of the language it resolves in', () => {
    const l = i18n('en');
    assert.strictEqual(l.t('a.count', { n: 1, word: l.plural(1, 'talk') }).plainText(), 'Found 1 talk');
    assert.strictEqual(l.t('a.count', { n: 3, word: l.plural(3, 'talk') }).plainText(), 'Found 3 talks');
  });

  it('an HTML message reads as its text, without the markup', () => {
    assert.strictEqual(i18n('en').t('a.bold', { btn: 'Open' }).plainText(), 'Click Open, then paste');
  });
});

describe('only the dictionary is markup', () => {
  it('a key missing from the dictionary reads as escaped text, whatever it holds', () => {
    const m = i18n('en').t('kind_<img src=x onerror=alert(1)>');
    assert.strictEqual(m.isHtml(), false);
    assert.match(m.html(), />kind_&lt;img src=x onerror=alert\(1\)&gt;</);
  });

  it('an arg that only looks like a message, a plural or a date is text', () => {
    const l = i18n('en');
    const forged = { $t: 'a.bold', $a: { btn: '<i>' } };
    assert.match(l.t('a.option', { name: forged, mode: { $p: 'talk', n: 2 } }).html(), />\[object Object\] \[\[object Object\]\]</);
  });

  it('an arg that only looks like a message stays text after a repaint', () => {
    const l = i18n('uk');
    const el = new FakeEl();
    l.t('a.option', { name: { $t: 'a.bold', $a: { btn: 'x' } }, mode: { $p: 'talk', n: 2, __i18nArg: true } }).paint(el);
    assert.strictEqual(el.textContent, '[object Object] [[object Object]]');
    l.setLang('en');
    l.repaint(new FakeRoot([el]));
    assert.strictEqual(el.textContent, '[object Object] [[object Object]]');
  });

  it('an href arg that is not a web, mailto or in-app link is dropped', () => {
    const l = i18n('en');
    assert.match(l.t('a.link', { href: 'javascript:alert(1)', label: 'x' }).html(), /href=""/);
    assert.match(l.t('a.link', { href: 'https://github.com/x?a=1&b=2', label: 'x' }).html(),
      /href="https:\/\/github\.com\/x\?a=1&amp;b=2"/);
  });

  it('a stamp read back keeps its nested messages, plurals and dates', () => {
    const l = i18n('uk');
    const el = new FakeEl();
    l.t('a.count', { n: 2, word: l.plural(2, 'talk') }).paint(el);
    l.setLang('en');
    l.repaint(new FakeRoot([el]));
    assert.strictEqual(el.textContent, 'Found 2 talks');
  });
});

describe('a message used as a string is a leak', () => {
  it('throws in strict mode, naming the key', () => {
    const m = i18n().t('a.hello');
    assert.throws(() => '' + m, /a\.hello/);
    assert.throws(() => `${m}`, /a\.hello/);
    assert.throws(() => m.replace('x', 'y'), /a\.hello.*replace/);
    assert.throws(() => m.split(' '), /split/);
  });

  it('outside strict mode reads as its text and reports the leak', () => {
    const leaks = [];
    const l = i18n('en', { strict: false, onLeak: (key, use) => leaks.push(key + ':' + use) });
    const m = l.t('a.count', { n: 2, word: 'x' });
    assert.strictEqual('' + m, 'Found 2 x');
    assert.strictEqual(m.replace('Found', 'Got'), 'Got 2 x');
    assert.deepStrictEqual(leaks, ['a.count:toString', 'a.count:replace']);
  });
});

describe('html() writes the text with its key on the node', () => {
  it('escapes the text and stamps key and args', () => {
    const l = i18n('en');
    const html = l.t('a.option', { name: '<b>Puja</b> & "x"', mode: l.t('a.mode') }).html('option', { value: 'transcript' });
    assert.match(html, /^<option [^>]*>&lt;b&gt;Puja&lt;\/b&gt; &amp; &quot;x&quot; \[transcript\]<\/option>$/);
    const a = attrsOf(html);
    assert.strictEqual(a['data-i18n'], 'a.option');
    assert.strictEqual(a.value, 'transcript');
    assert.deepStrictEqual(JSON.parse(a['data-i18n-args']), { name: '<b>Puja</b> & "x"', mode: { $t: 'a.mode' } });
  });

  it('defaults to a span, and stamps no args for a message without any', () => {
    const html = i18n('en').t('a.hello').html();
    assert.strictEqual(html, '<span data-i18n="a.hello">Hello</span>');
  });

  it('keeps the markup of an HTML message and escapes only its args', () => {
    const html = i18n('en').t('a.bold', { btn: '<i>' }).html('p');
    assert.match(html, />Click <strong>&lt;i&gt;<\/strong>, then paste<\/p>$/);
  });

  it('writes a boolean attribute bare and leaves a false one out', () => {
    const html = i18n('en').t('a.hello').html('option', { selected: true, disabled: false });
    assert.strictEqual(html, '<option data-i18n="a.hello" selected>Hello</option>');
  });
});

describe('attr() writes an attribute with its key', () => {
  it('stamps the attribute\'s own key and args', () => {
    const out = i18n('en').t('a.count', { n: 2, word: 'x' }).attr('title');
    const a = attrsOf('<b' + out + '>');
    assert.strictEqual(a.title, 'Found 2 x');
    assert.strictEqual(a['data-i18n-title'], 'a.count');
    assert.deepStrictEqual(JSON.parse(a['data-i18n-title-args']), { n: 2, word: 'x' });
  });

  it('refuses an attribute the repaint does not know', () => {
    assert.throws(() => i18n().t('a.hello').attr('alt'), /alt/);
  });
});

describe('paint() and paintAttr() put a message on a node', () => {
  it('writes the text and the key, and drops args a previous message left', () => {
    const l = i18n('en');
    const el = new FakeEl();
    l.t('a.count', { n: 1, word: 'y' }).paint(el);
    assert.strictEqual(el.textContent, 'Found 1 y');
    assert.strictEqual(el.getAttribute('data-i18n'), 'a.count');
    l.t('a.hello').paint(el);
    assert.strictEqual(el.textContent, 'Hello');
    assert.strictEqual(el.getAttribute('data-i18n-args'), null);
  });

  it('writes an HTML message as markup', () => {
    const el = new FakeEl();
    i18n('en').t('a.bold', { btn: '&' }).paint(el);
    assert.strictEqual(el.innerHTML, 'Click <strong>&amp;</strong>, then paste');
  });

  it('writes an attribute and its key', () => {
    const el = new FakeEl();
    i18n('en').t('a.hello').paintAttr(el, 'aria-label');
    assert.strictEqual(el.getAttribute('aria-label'), 'Hello');
    assert.strictEqual(el.getAttribute('data-i18n-aria-label'), 'a.hello');
  });
});

describe('repaint() redraws every stamped node in the new language', () => {
  it('text, nested args, plurals and attributes', () => {
    const l = i18n('uk');
    const option = new FakeEl(attrsOf(l.t('a.option', { name: 'Puja', mode: l.t('a.mode') }).html('option')));
    const count = new FakeEl();
    l.t('a.count', { n: 5, word: l.plural(5, 'talk') }).paint(count);
    const btn = new FakeEl(attrsOf('<b' + l.t('a.hello').attr('title') + '>'));
    l.setLang('en');
    l.repaint(new FakeRoot([option, count, btn]));
    assert.strictEqual(option.textContent, 'Puja [transcript]');
    assert.strictEqual(count.textContent, 'Found 5 talks');
    assert.strictEqual(btn.getAttribute('title'), 'Hello');
  });

  it('what a slider says its value is', () => {
    const l = i18n('uk');
    const slider = new FakeEl();
    l.t('a.hello').paintAttr(slider, 'aria-valuetext');
    l.setLang('en');
    l.repaint(new FakeRoot([slider]));
    assert.strictEqual(slider.getAttribute('aria-valuetext'), 'Hello');
  });

  it('redraws the document title set through setTitle()', () => {
    const doc = { title: '' };
    const l = i18n('uk', { document: doc });
    l.setTitle(l.t('a.when', { time: '12:00' }));
    assert.strictEqual(doc.title, 'оновлено 12:00');
    l.setLang('en');
    l.repaint(new FakeRoot([]));
    assert.strictEqual(doc.title, 'updated 12:00');
  });

  it('reports the current language', () => {
    const l = i18n('uk');
    l.setLang('en');
    assert.strictEqual(l.lang(), 'en');
  });
});
