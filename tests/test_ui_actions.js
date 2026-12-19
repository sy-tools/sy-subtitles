const { describe, it } = require('node:test');
const assert = require('node:assert');
const { spaSources, indexHtml, loadedScriptPaths } = require('./spa_sources');
const UiActions = require('../site/js/ui_actions');

function element(attrs, parent) {
  return {
    attrs: Object.assign({}, attrs),
    parentNode: parent || null,
    getAttribute(name) { return Object.prototype.hasOwnProperty.call(this.attrs, name) ? this.attrs[name] : null; },
    hasAttribute(name) { return Object.prototype.hasOwnProperty.call(this.attrs, name); }
  };
}

function eventOn(type, target, extra) {
  const path = [];
  for (let el = target; el; el = el.parentNode) path.push(el);
  return Object.assign({
    type,
    target,
    cancelBubble: false,
    defaultPrevented: false,
    immediateStopped: false,
    composedPath() { return path; },
    stopPropagation() { this.cancelBubble = true; },
    stopImmediatePropagation() { this.immediateStopped = true; },
    preventDefault() { this.defaultPrevented = true; }
  }, extra || {});
}

function recorder() {
  const calls = [];
  const missing = [];
  const actions = new Proxy({}, {
    getOwnPropertyDescriptor: () => ({ configurable: true, enumerable: true, value: true }),
    get: (_, name) => (el, e) => calls.push([name, el, e])
  });
  return { calls, missing, actions, onMissing: (name, type) => missing.push([name, type]) };
}

function dispatch(actions, event, onMissing) {
  UiActions.dispatcher(actions, onMissing || (() => {}))(event);
}

describe('ui_actions dispatcher', () => {
  it('runs the action of the nearest element that names one, with that element and the event', () => {
    const button = element({ 'data-action': 'toggleExportMenu' });
    const icon = element({}, button);
    const calls = [];
    const e = eventOn('click', icon);
    dispatch({ toggleExportMenu: (el, ev) => calls.push([el, ev]) }, e);
    assert.deepStrictEqual(calls, [[button, e]]);
  });

  it('reads data-action-<type> for every event but a click', () => {
    const select = element({ 'data-action': 'onClick', 'data-action-change': 'onChange' });
    const r = recorder();
    dispatch(r.actions, eventOn('change', select));
    assert.deepStrictEqual(r.calls.map((c) => c[0]), ['onChange']);
  });

  it('runs every action on the way up, innermost first, as nested handlers would', () => {
    const outer = element({ 'data-action': 'outer' });
    const inner = element({ 'data-action': 'inner' }, outer);
    const r = recorder();
    dispatch(r.actions, eventOn('click', inner));
    assert.deepStrictEqual(r.calls.map((c) => c[0]), ['inner', 'outer']);
  });

  it('an action that stops propagation keeps the event from the actions and document listeners above', () => {
    const outer = element({ 'data-action': 'outer' });
    const inner = element({ 'data-action': 'inner' }, outer);
    const seen = [];
    const e = eventOn('click', inner);
    dispatch({ inner: (el, ev) => { seen.push('inner'); ev.stopPropagation(); }, outer: () => seen.push('outer') }, e);
    assert.deepStrictEqual(seen, ['inner']);
    assert.strictEqual(e.immediateStopped, true);
  });

  it('hears an event that does not bubble only on the element it is about', () => {
    const anchor = element({ 'data-action-pointerenter': 'hover' });
    const child = element({}, anchor);
    const r = recorder();
    dispatch(r.actions, eventOn('pointerenter', child));
    assert.deepStrictEqual(r.calls, []);
    dispatch(r.actions, eventOn('pointerenter', anchor));
    assert.deepStrictEqual(r.calls.map((c) => [c[0], c[1]]), [['hover', anchor]]);
  });

  it('reports an action nobody registered instead of throwing', () => {
    const missing = [];
    dispatch({}, eventOn('click', element({ 'data-action': 'nope' })), (name, type) => missing.push([name, type]));
    assert.deepStrictEqual(missing, [['nope', 'click']]);
  });

  it('never runs an inherited property as an action', () => {
    const missing = [];
    dispatch({}, eventOn('click', element({ 'data-action': 'toString' })), (name) => missing.push(name));
    assert.deepStrictEqual(missing, ['toString']);
  });

  it('listens on the document: bubbling events as they bubble, the rest on their way down', () => {
    const added = [];
    UiActions.install({ addEventListener: (type, fn, capture) => added.push([type, !!capture]) }, {}, () => {});
    assert.deepStrictEqual(added, [
      ...UiActions.BUBBLING.map((t) => [t, false]),
      ...UiActions.TARGET_ONLY.map((t) => [t, true])
    ]);
    for (const t of ['click', 'change', 'input', 'keydown', 'submit', 'pointerdown', 'pointerenter', 'pointerleave']) {
      assert.ok(added.some((a) => a[0] === t), t + ' is a type the markup uses');
    }
  });
});

function spy() {
  const calls = [];
  const state = { returns: undefined };
  const api = new Proxy({}, {
    get: (_, name) => function () { calls.push([name, ...arguments]); return state.returns; }
  });
  return { calls, state, spa: () => api };
}

function run(actions, name, el, e) {
  actions[name](el, e || eventOn('click', el));
}

describe('ui_actions: what each action of the app calls', () => {
  it('a plain SPA call takes the element\'s data-arg, and no argument at all without one', () => {
    const s = spy();
    const actions = UiActions.appActions(s.spa);
    run(actions, 'toggleFullscreen', element({ 'data-arg': 'below' }));
    run(actions, 'toggleFullscreen', element({}));
    assert.deepStrictEqual(s.calls, [['toggleFullscreen', 'below'], ['toggleFullscreen']]);
  });

  it('closeFramePreview: data-arg "true" is done, anything else is cancel', () => {
    const s = spy();
    const actions = UiActions.appActions(s.spa);
    run(actions, 'closeFramePreview', element({ 'data-arg': 'true' }));
    run(actions, 'closeFramePreview', element({ 'data-arg': 'false' }));
    assert.deepStrictEqual(s.calls, [['closeFramePreview', true], ['closeFramePreview', false]]);
  });

  it('switchScreen gets the event first, then the screen', () => {
    const s = spy();
    const el = element({ 'data-arg': 'review' });
    const e = eventOn('click', el);
    UiActions.appActions(s.spa).switchScreen(el, e);
    assert.deepStrictEqual(s.calls, [['switchScreen', e, 'review']]);
  });

  it('the selects and the checkbox pass their own value', () => {
    const s = spy();
    const actions = UiActions.appActions(s.spa);
    run(actions, 'switchPreviewVideo', Object.assign(element({}), { value: 'tape-2' }));
    run(actions, 'setBurnBelow', Object.assign(element({}), { checked: true }));
    run(actions, 'switchReviewMode', Object.assign(element({}), {
      value: 'srt', selectedIndex: 1, options: [{ dataset: {} }, { dataset: { video: 'tape-2' } }]
    }));
    assert.deepStrictEqual(s.calls, [
      ['switchPreviewVideo', 'tape-2'], ['setBurnBelow', true], ['switchReviewMode', 'srt', 'tape-2']
    ]);
  });

  it('burnMakeHover is entering on pointerenter, leaving on pointerleave', () => {
    const s = spy();
    const actions = UiActions.appActions(s.spa);
    const el = element({});
    const enter = eventOn('pointerenter', el);
    const leave = eventOn('pointerleave', el);
    actions.burnMakeHover(el, enter);
    actions.burnMakeHover(el, leave);
    assert.deepStrictEqual(s.calls, [['burnMakeHover', enter, true], ['burnMakeHover', leave, false]]);
  });

  it('the fragment panel\'s drag is handed the head it began on, not the document', () => {
    const s = spy();
    const head = element({});
    const e = eventOn('pointerdown', head);
    UiActions.appActions(s.spa).clipPanelDragStart(head, e);
    assert.deepStrictEqual(s.calls, [['clipPanelDragStart', e, head]]);
  });

  it('a transcript header opens on a click, on Enter and on Space, and swallows only those keys', () => {
    const s = spy();
    const actions = UiActions.appActions(s.spa);
    const header = element({ 'data-arg': 'left' });
    const enter = eventOn('keydown', header, { key: 'Enter' });
    const space = eventOn('keydown', header, { key: ' ' });
    const tab = eventOn('keydown', header, { key: 'Tab' });
    actions.toggleTranscriptDropdown(header, eventOn('click', header));
    actions.toggleTranscriptDropdown(header, enter);
    actions.toggleTranscriptDropdown(header, space);
    actions.toggleTranscriptDropdown(header, tab);
    assert.deepStrictEqual(s.calls.map((c) => c.slice(0, 2)), [
      ['toggleTranscriptDropdown', 'left'], ['toggleTranscriptDropdown', 'left'], ['toggleTranscriptDropdown', 'left']
    ]);
    assert.deepStrictEqual([enter, space, tab].map((e) => e.defaultPrevented), [true, true, false]);
  });

  it('the add-talk form is kept from submitting whenever its handler says false', () => {
    const s = spy();
    const form = element({});
    const refused = eventOn('submit', form);
    s.state.returns = false;
    UiActions.appActions(s.spa).submitAddTalk(form, refused);
    assert.strictEqual(refused.defaultPrevented, true);
    const letThrough = eventOn('submit', form);
    s.state.returns = undefined;
    UiActions.appActions(s.spa).submitAddTalk(form, letThrough);
    assert.strictEqual(letThrough.defaultPrevented, false);
  });

  it('a bookmarklet pressed on the app\'s own page explains itself instead of following its javascript: href', () => {
    const s = spy();
    const link = element({ 'data-arg': 'add.bookmarklet_on_page' });
    const click = eventOn('click', link);
    UiActions.appActions(s.spa).bookmarkletOnPage(link, click);
    assert.strictEqual(click.defaultPrevented, true);
    assert.deepStrictEqual(s.calls, [['bookmarkletOnPage', 'add.bookmarklet_on_page']]);
  });

  it('the help sheet folds beside the page only for a press on its backdrop', () => {
    const s = spy();
    const actions = UiActions.appActions(s.spa);
    const sheet = element({});
    const card = element({}, sheet);
    actions.helpBesideSheet(sheet, eventOn('click', card));
    assert.deepStrictEqual(s.calls, []);
    actions.helpBesideSheet(sheet, eventOn('click', sheet));
    assert.deepStrictEqual(s.calls, [['helpBesideSheet']]);
  });
});

// The dispatcher's own file spells the scheme out in prose.
function markupSources() {
  return spaSources().filter((s) => s.name !== 'js/ui_actions.js');
}

function namesInMarkup() {
  const names = new Set();
  for (const source of markupSources()) {
    for (const m of source.text.matchAll(/data-action(?:-([a-z]+))?="([^"]*)"/g)) {
      names.add(m[2]);
    }
  }
  return names;
}

describe('ui_actions: the markup and the registry agree', () => {
  const registered = new Set(Object.keys(UiActions.appActions(() => ({}))));

  it('every action the markup names is registered', () => {
    const missing = [...namesInMarkup()].filter((n) => !registered.has(n));
    assert.deepStrictEqual(missing, []);
  });

  it('every registered action is named somewhere in the markup', () => {
    const used = namesInMarkup();
    const unused = [...registered].filter((n) => !used.has(n));
    assert.deepStrictEqual(unused, []);
  });

  it('every SPA method an action calls is defined', () => {
    const app = spaSources().map((s) => s.text).join('\n');
    const called = new Set();
    const actions = UiActions.appActions(() => new Proxy({}, {
      get: (_, name) => { called.add(name); return () => {}; }
    }));
    const el = Object.assign(element({}), { options: [{ dataset: {} }], selectedIndex: 0 });
    for (const name of registered) {
      actions[name](el, eventOn('click', el));
    }
    const undefinedMethods = [...called].filter((n) => !new RegExp('^\\s*SPA\\.' + n + '\\s*=', 'm').test(app));
    assert.deepStrictEqual(undefinedMethods, []);
  });

  it('only the events the dispatcher hears are named in the markup', () => {
    const heard = new Set([...UiActions.BUBBLING, ...UiActions.TARGET_ONLY]);
    const named = new Set();
    for (const source of markupSources()) {
      for (const m of source.text.matchAll(/data-action-([a-z]+)=/g)) named.add(m[1]);
    }
    assert.deepStrictEqual([...named].filter((t) => !heard.has(t)), []);
  });

  it('loads before every other script of the app, so its listeners run before theirs', () => {
    assert.strictEqual(loadedScriptPaths(indexHtml())[0], 'js/ui_actions.js');
  });
});
