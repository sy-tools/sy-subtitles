const { describe, it } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

// What js/app.js itself puts on screen: the toast, the confirm dialog, the
// avatar tooltip, the freshness label, the preferences menu. Each is sliced
// out of the shipped file and run against the real message layer in strict
// mode, where a message used as a string throws. Then the language is switched
// and the page repainted, as SPA.toggleLang() does: the text has to follow
// with nothing drawn again.

const I18nMsg = require('../site/js/i18n_msg');
const { I18N, PLURALS } = require('../site/js/i18n_strings');
const { visibleText } = require('./visible_text');

const APP = fs.readFileSync(path.join(__dirname, '..', 'site', 'js', 'app.js'), 'utf8');

function sliceOf(from, to) {
  const s = APP.indexOf(from);
  const e = APP.indexOf(to, s + from.length);
  assert.ok(s > -1 && e > s, from + ' not found in app.js');
  return APP.slice(s, e + to.length);
}
const fn = (name) => sliceOf('function ' + name + '(', '\n}\n');

class El {
  constructor(tag) {
    this.tagName = tag || 'div';
    this.attrs = {};
    this.children = [];
    this.style = {};
    this.listeners = {};
    this.text = '';
    this.html = null;
    this.classList = { add() {}, remove() {}, toggle() {}, contains() { return false; } };
  }
  get textContent() { return this.text; }
  set textContent(v) { this.text = String(v); this.html = null; this.children = []; }
  get innerHTML() { return this.html === null ? this.text : this.html; }
  set innerHTML(v) { this.html = String(v); this.text = visibleText(this.html); this.children = []; }
  getAttribute(n) { return Object.prototype.hasOwnProperty.call(this.attrs, n) ? this.attrs[n] : null; }
  setAttribute(n, v) { this.attrs[n] = String(v); }
  removeAttribute(n) { delete this.attrs[n]; }
  hasAttribute(n) { return Object.prototype.hasOwnProperty.call(this.attrs, n); }
  appendChild(c) { this.children.push(c); c.parentNode = this; return c; }
  get shown() { return this.children.length ? this.children.map((c) => c.shown).join('') : this.text; }
  addEventListener(name, f) { this.listeners[name] = f; }
  focus() {}
  all() { return this.children.reduce((out, c) => out.concat(c, c.all()), []); }
  querySelectorAll(sel) {
    const name = sel.replace(/^\[|\]$/g, '');
    return this.all().filter((el) => el.hasAttribute(name));
  }
}

function page(lang, ids) {
  const body = new El('body');
  const byId = {};
  (ids || []).forEach((id) => { byId[id] = body.appendChild(new El('div')); });
  const document = {
    body,
    title: '',
    activeElement: null,
    createElement: (tag) => new El(tag),
    createTextNode: (text) => Object.assign(new El('#text'), { text }),
    getElementById: (id) => byId[id] || null,
    querySelectorAll: (sel) => body.querySelectorAll(sel),
    addEventListener() {},
    removeEventListener() {},
  };
  const i18n = I18nMsg.create({ dict: I18N, plurals: PLURALS, lang, strict: true, document });
  return { document, body, byId, i18n, t: i18n.t, plural: i18n.plural,
    switchTo(next) { i18n.setLang(next); i18n.repaint(body); } };
}

function run(code, scope, returns) {
  const names = Object.keys(scope);
  return new Function(names.join(','), code + '\nreturn ' + returns + ';')
    .apply(null, names.map((n) => scope[n]));
}

const PAINTERS = fn('paintText');

describe('a node that shows a message at one time and plain text at another', () => {
  it('keeps the key of the message, and drops it for plain text', () => {
    const p = page('en');
    const paintText = run(PAINTERS, { I18nMsg }, 'paintText');
    const el = p.body.appendChild(new El());
    paintText(el, p.t('share.loading'));
    assert.strictEqual(el.getAttribute('data-i18n'), 'share.loading');
    paintText(el, 'HTTP 502');
    assert.strictEqual(el.textContent, 'HTTP 502');
    p.switchTo('uk');
    assert.strictEqual(el.textContent, 'HTTP 502', 'a switch must not bring the earlier message back');
  });
});

describe('an operator card button', () => {
  it('takes a message, or a package file name as it is', () => {
    const p = page('en');
    const opButton = run(PAINTERS + '\n' + fn('opButton'), { I18nMsg, document: p.document }, 'opButton');
    const file = opButton('op-file-btn', 'btn--ghost', 'transcript_uk.txt');
    assert.strictEqual(file.textContent, 'transcript_uk.txt');
    assert.strictEqual(file.getAttribute('data-i18n'), null);
    const close = p.body.appendChild(opButton('op-close-btn', 'btn--issue', p.t('op.sent_close')));
    p.switchTo('uk');
    assert.strictEqual(close.textContent, I18N.uk['op.sent_close']);
  });
});

describe('the toast', () => {
  function toast(p) {
    return run(PAINTERS + fn('showToast'),
      { I18nMsg, document: p.document, setTimeout() {} }, 'showToast');
  }

  it('follows a language switch while it is up', () => {
    const p = page('en', ['toast']);
    toast(p)(p.t('toast.copied_markers', { n: 3 }));
    assert.strictEqual(p.byId.toast.textContent, I18N.en['toast.copied_markers'].replace('{n}', '3'));
    p.switchTo('uk');
    assert.strictEqual(p.byId.toast.textContent, I18N.uk['toast.copied_markers'].replace('{n}', '3'));
  });

  it("shows an API's own words as they came", () => {
    const p = page('en', ['toast']);
    const showToast = toast(p);
    showToast(p.t('share.copied'));
    showToast('Validation Failed');
    p.switchTo('uk');
    assert.strictEqual(p.byId.toast.textContent, 'Validation Failed');
  });
});

describe('the confirm dialog', () => {
  function open(p, opts) {
    const SPA = {};
    run(PAINTERS + sliceOf('SPA.confirm = function(opts) {', '\n};\n'),
      { I18nMsg, SPA, document: p.document, window: {}, t: p.t, setTimeout() {} }, 'null');
    SPA.confirm(opts);
    const modal = p.body.children[0].children[0];
    const part = (cls) => modal.all().concat(modal).find((el) => (el.className || '').split(' ').includes(cls));
    const buttons = modal.all().filter((el) => (el.className || '').startsWith('sy-modal-btn'));
    return { title: part('sy-modal-title'), body: part('sy-modal-body'), close: part('sy-modal-close'), buttons };
  }

  it('redraws its title, body and buttons in the new language, plural and all', () => {
    const p = page('en');
    const d = open(p, {
      title: p.t('confirm.revert_all', { n: 3, word: p.plural(3, 'edits') }),
      body: p.t('modal.clear_edits_body'),
      confirmLabel: p.t('modal.revert'),
    });
    assert.strictEqual(d.title.textContent, 'Revert 3 edits?');
    p.switchTo('uk');
    assert.strictEqual(d.title.textContent, 'Скасувати 3 редагування?');
    assert.strictEqual(d.body.textContent, I18N.uk['modal.clear_edits_body']);
    assert.deepStrictEqual(d.buttons.map((b) => b.textContent), [I18N.uk['modal.cancel'], I18N.uk['modal.revert']]);
    assert.strictEqual(d.close.getAttribute('aria-label'), I18N.uk['modal.close']);
  });

  it('names its buttons itself when the caller does not', () => {
    const p = page('en');
    const d = open(p, { title: 'x' });
    assert.deepStrictEqual(d.buttons.map((b) => b.getAttribute('data-i18n')), ['modal.cancel', 'modal.confirm']);
  });

  it("keeps a message body's own markup and escapes what the caller put in it", () => {
    const p = page('en');
    const d = open(p, { title: p.t('modal.copied_title_srt'), body: p.t('modal.copied_body_srt'), singleButton: true });
    assert.match(d.body.innerHTML, /<strong>Open GitHub<\/strong>/);
    const named = open(page('en'), { title: 'x', body: p.t('op.close_body', { title: '<img src=x>' }) });
    assert.ok(named.body.textContent.includes('<img src=x>'), 'a talk title is text, never markup');
    assert.strictEqual(named.body.html, null, 'a body with no markup of its own is written as text');
  });

  it('still takes a body the caller built as HTML, and plain-text labels', () => {
    const p = page('en');
    const d = open(p, { title: 'Sign out?', body: 'me<br><br>' + p.t('gh.no_repo_access').html(), confirmLabel: 'OK' });
    assert.match(d.body.innerHTML, /^me<br><br><span data-i18n="gh\.no_repo_access">/);
    assert.strictEqual(d.title.textContent, 'Sign out?');
    assert.strictEqual(d.buttons[1].textContent, 'OK');
    assert.strictEqual(d.buttons[1].hasAttribute('data-i18n'), false);
  });
});

describe('the avatar tooltip', () => {
  function signedIn(p, write) {
    const user = { login: 'tester', avatar_url: 'a' };
    const noop = function() {};
    return run(fn('updateAuthUI'), {
      document: p.document, t: p.t, getAuthUser: () => user, ghWriteUser: () => (write ? user : null),
      ghClientId: () => 'cid', updatePreviewSubmitButtons: noop, ensureEditSync: noop, ensureMarkerSync: noop,
      updateExportUi: noop, applyOperatorMode: noop, refreshAddAccess: noop, manifest: null,
    }, 'updateAuthUI');
  }

  it('keeps the login and changes the words around it on a switch', () => {
    const p = page('en', ['gh-login-btn', 'gh-avatar']);
    signedIn(p, true)();
    assert.strictEqual(p.byId['gh-avatar'].getAttribute('title'), 'Signed in as tester');
    p.switchTo('uk');
    assert.strictEqual(p.byId['gh-avatar'].getAttribute('title'), 'Ви увійшли як tester');
  });

  it('says a read-only session is one, in either language', () => {
    const p = page('en', ['gh-login-btn', 'gh-avatar']);
    signedIn(p, false)();
    assert.strictEqual(p.byId['gh-avatar'].getAttribute('title'), 'Signed in as tester (no write access)');
    p.switchTo('uk');
    assert.strictEqual(p.byId['gh-avatar'].getAttribute('title'), 'Ви увійшли як tester (без доступу на запис)');
  });
});

describe('the freshness label', () => {
  function freshness(p, commitDate) {
    return run(PAINTERS + fn('updateLastModifiedUI'), {
      I18nMsg, document: p.document, t: p.t, i18n: p.i18n, manifest: { commitDate }, updateStaleIndicator() {},
    }, 'updateLastModifiedUI');
  }

  it('counts minutes in the language of the page, after a switch too', () => {
    const p = page('en', ['last-updated', 'refresh-btn']);
    freshness(p, new Date(Date.now() - 5 * 60000 - 500).toISOString())();
    assert.strictEqual(p.byId['last-updated'].textContent, 'Updated: 5 min ago');
    p.switchTo('uk');
    assert.strictEqual(p.byId['last-updated'].textContent, 'Оновлено: 5 хв тому');
  });

  it('writes an older date, and the full time in the tooltip, in the locale of the language', () => {
    const p = page('en', ['last-updated', 'refresh-btn']);
    const at = new Date(Date.now() - 3 * 86400000);
    freshness(p, at.toISOString())();
    const day = { day: 'numeric', month: 'short' };
    assert.strictEqual(p.byId['last-updated'].textContent, 'Updated: ' + at.toLocaleDateString('en-US', day));
    assert.strictEqual(p.byId['last-updated'].getAttribute('title'), at.toLocaleString('en-US'));
    p.switchTo('uk');
    assert.strictEqual(p.byId['last-updated'].textContent, 'Оновлено: ' + at.toLocaleDateString('uk-UA', day));
    assert.strictEqual(p.byId['last-updated'].getAttribute('title'), at.toLocaleString('uk-UA'));
  });
});

describe('the preferences menu', () => {
  it('labels its options with their keys, so a switch relabels them where they stand', () => {
    const p = page('en', ['prefs-theme']);
    const PREFS = { theme: { values: ['auto', 'light', 'dark'] } };
    const renderPrefsSeg = run(fn('renderPrefsSeg'), { document: p.document, t: p.t, PREFS }, 'renderPrefsSeg');
    renderPrefsSeg('prefs-theme', 'theme', 'auto', 'prefs.theme.', function() {});
    const host = p.byId['prefs-theme'];
    assert.deepStrictEqual(host.children.map((b) => b.textContent), ['auto', 'light', 'dark'].map((v) => I18N.en['prefs.theme.' + v]));
    const first = host.children[0];
    p.switchTo('uk');
    assert.strictEqual(host.children[0], first, 'the buttons are relabelled, not rebuilt');
    assert.deepStrictEqual(host.children.map((b) => b.textContent), ['auto', 'light', 'dark'].map((v) => I18N.uk['prefs.theme.' + v]));
  });
});

describe('text the screens compose from a message and a value', () => {
  const visible = visibleText;

  it('a review mode option names the talk and its mode, and keeps what marks it', () => {
    const p = page('en');
    const option = run(fn('findingsOptionHtml'), { t: p.t }, 'findingsOptionHtml');
    const markup = option({ id: 'x', title: 'Talk <1>' }, true);
    assert.strictEqual(visible(markup), 'Talk <1> [EN source check]');
    assert.match(markup, />Talk &lt;1&gt; \[EN source check\]</);
    assert.match(markup, /^<option data-i18n="review\.mode_option"[^>]* value="findings" data-repeats-name selected>/);
    p.i18n.setLang('uk');
    assert.strictEqual(visible(option({ id: 'x', title: 'Talk' }, false)), 'Talk [звірка EN]');
  });

  it("an operator's stage badge links its issue and carries the stage's key", () => {
    const p = page('en');
    const badge = run(fn('renderOperatorBadge'), {
      t: p.t, OPERATOR_STAGE_CHIPS: [{ key: 'qa', label: 'op.chip_qa' }, { key: 'ready', label: 'op.chip_ready' }],
      OPERATOR_BADGE_CLASS: { ready: 'ready-for-review' },
      operatorIssueUrl: (st) => (st ? 'https://github.com/o/r/issues/' + st.operator_issue : ''),
    }, 'renderOperatorBadge');
    assert.strictEqual(badge('ready', { operator_issue: 7 }),
      '<a data-i18n="op.chip_ready" href="https://github.com/o/r/issues/7" target="_blank" rel="noopener"'
      + ' class="review-badge ready-for-review">To send</a>');
    assert.strictEqual(badge('ready', null), '<span data-i18n="op.chip_ready" class="review-badge ready-for-review">To send</span>');
    assert.strictEqual(badge('unknown', null), '<span class="review-badge in-progress"></span>');
  });

  it('the revert-all button counts the edits and still follows a switch', () => {
    const p = page('en', ['btn-revert-all']);
    const reviewState = { edits: { 1: 'a', 4: 'b' } };
    run(fn('updateRevertBtn'), { document: p.document, t: p.t, reviewState }, 'updateRevertBtn')();
    assert.strictEqual(p.byId['btn-revert-all'].textContent, 'Revert all (2)');
    p.switchTo('uk');
    assert.strictEqual(p.byId['btn-revert-all'].textContent, 'Скасувати все (2)');
  });

  it('the watch note keeps its sentence, its link and the space between them', () => {
    const p = page('en', ['watch-note']);
    p.byId['watch-note'].dataset = {};
    const setWatchNote = run(fn('setWatchNote'), {
      document: p.document, t: p.t, youtubeWatchUrl: (id) => 'https://www.youtube.com/watch?v=' + id,
      YtWatch: { trackLabel: () => 'EN → UK' },
    }, 'setWatchNote');
    setWatchNote('track', 'abc', { lang: 'en', tlang: 'uk' });
    assert.strictEqual(p.byId['watch-note'].shown, 'YouTube subtitles: EN → UK. Change the language on YouTube');
    p.switchTo('uk');
    assert.strictEqual(p.byId['watch-note'].shown, 'Субтитри YouTube: EN → UK. Змінити мову на YouTube');
    setWatchNote('');
    assert.strictEqual(p.byId['watch-note'].shown, '');
  });

  it('a signed-out visitor of an add-progress address is told to sign in and given the PR', () => {
    const p = page('en', ['add-progress']);
    run(fn('showAddProgressSignedOut'),
      { t: p.t, REPO: 'o/r', addProgressEl: () => p.byId['add-progress'] }, 'showAddProgressSignedOut')({ pr: 9 });
    const markup = p.byId['add-progress'].innerHTML;
    assert.strictEqual(visible(markup), 'Sign in to follow the talk being added.PR #9 on GitHub');
    assert.match(markup, /<a data-i18n="add_progress\.btn\.pr"[^>]* class="btn btn--ghost" href="https:\/\/github\.com\/o\/r\/pull\/9"/);
  });
});

describe('the tab title', () => {
  it('follows a switch, the index, review and preview titles included', () => {
    const p = page('uk');
    p.i18n.setTitle(p.t('page.title_app', { title: p.t('add.title') }));
    assert.strictEqual(p.document.title, I18N.uk['add.title'] + ' — SY Subtitles');
    p.switchTo('en');
    assert.strictEqual(p.document.title, I18N.en['add.title'] + ' — SY Subtitles');
    const uk = page('uk');
    uk.i18n.setTitle(uk.t('page.title_review', { title: 'Talk' }));
    assert.strictEqual(uk.document.title, 'Перевірка: Talk');
    uk.switchTo('en');
    assert.strictEqual(uk.document.title, 'Review: Talk');
    assert.strictEqual(page('uk').t('page.title_index').plainText(), 'SY Subtitles — Головна');
    assert.strictEqual(page('en').t('page.title_preview', { title: 'Video' }).plainText(), 'Video – Preview');
  });

  it('is set only through the layer', () => {
    assert.doesNotMatch(APP, /document\.title\s*=/);
    for (const key of ['page.title_index', 'page.title_review', 'page.title_preview', 'page.title_watch', 'page.title_app']) {
      assert.ok(APP.includes("i18n.setTitle(t('" + key + "'") || APP.includes("t('" + key + "'"), key + ' is not used');
    }
  });
});
