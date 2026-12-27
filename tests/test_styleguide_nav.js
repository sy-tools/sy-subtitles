// The styleguide's own navigation (site/js/styleguide_nav.js).
//
// The catalog lists itself: its contents column, its filter and its deep links
// are read off the sections on the page. What is decided without a browser is
// decided here — which sections a filter keeps, what is remembered of the
// reader's folding, which section a link opens.

const { describe, it } = require('node:test');
const assert = require('node:assert');

const N = require('../site/js/styleguide_nav');

function sectionEl(id) {
  const heading = { of: id };
  return { id: id, heading: heading, querySelector: (sel) => (sel === 'summary h2' ? heading : null) };
}

function groupEl(label, sections) {
  return {
    getAttribute: (name) => (name === 'aria-label' ? label : null),
    querySelectorAll: (sel) => (sel === '.sg-section' ? sections : []),
  };
}

describe('styleguide nav — the contents are the sections on the page', () => {
  it('lists every group with its sections, in page order', () => {
    const viewHeader = sectionEl('view-header');
    const contents = N.contentsOf([
      groupEl('Foundations', [sectionEl('palette'), sectionEl('spacing')]),
      groupEl('App bar', [viewHeader]),
    ]);
    assert.deepStrictEqual(contents.map((g) => [g.label, g.sections.map((s) => s.id)]), [
      ['Foundations', ['palette', 'spacing']],
      ['App bar', ['view-header']],
    ]);
    assert.strictEqual(contents[1].sections[0].heading, viewHeader.heading, 'an entry is drawn from its own heading');
  });

  it('reads an array-like, as querySelectorAll hands one over', () => {
    const groups = { 0: groupEl('Help', { 0: sectionEl('help-videos'), length: 1 }), length: 1 };
    assert.deepStrictEqual(N.contentsOf(groups).map((g) => [g.label, g.sections.map((s) => s.id)]), [['Help', ['help-videos']]]);
  });
});

describe('styleguide nav — the filter', () => {
  const buttons = N.haystack({
    id: 'buttons',
    text: 'Buttons\nWorking (.btn--busy)\nCreating the branch…',
    classes: ['btn btn--primary btn--busy', 'sg-row'],
  });

  it('keeps every section while the box is empty', () => {
    assert.strictEqual(N.matches(buttons, ''), true);
    assert.strictEqual(N.matches(buttons, '   '), true);
  });

  it('finds a section by its title, whatever the case', () => {
    assert.strictEqual(N.matches(buttons, 'BUTT'), true);
  });

  it('finds a section by a class only its examples carry', () => {
    assert.strictEqual(N.matches(N.haystack({ id: 'x', text: 'Rows', classes: ['export-item__meta'] }), 'export-item'), true);
  });

  it('finds a section by its address', () => {
    assert.strictEqual(N.matches(N.haystack({ id: 'fullscreen-exit', text: 'The way out', classes: [] }), 'fullscreen-exit'), true);
  });

  it('wants every word of the query, in any order', () => {
    assert.strictEqual(N.matches(buttons, 'busy primary'), true);
    assert.strictEqual(N.matches(buttons, 'busy poster'), false);
  });

  it('drops a section that has none of it', () => {
    assert.strictEqual(N.matches(buttons, 'progressbar'), false);
  });

  it('says how many sections are left, and nothing while the box is empty', () => {
    assert.strictEqual(N.filterCount(37, 37, ''), '');
    assert.strictEqual(N.filterCount(37, 37, '  '), '');
    assert.strictEqual(N.filterCount(3, 37, 'busy'), '3 of 37 sections');
    assert.strictEqual(N.filterCount(0, 37, 'zzz'), 'No section has that');
  });
});

describe('styleguide nav — what is remembered of the folding', () => {
  function storageOf(initial) {
    const data = Object.assign({}, initial);
    return {
      data: data,
      getItem: (k) => (k in data ? data[k] : null),
      setItem: (k, v) => { data[k] = String(v); },
    };
  }

  it('keeps the folded sections, by address', () => {
    const storage = storageOf();
    N.writeClosed(storage, [{ id: 'palette', open: false }, { id: 'buttons', open: true }, { id: 'help-admin', open: false }]);
    assert.deepStrictEqual(N.readClosed(storage), ['palette', 'help-admin']);
  });

  it('remembers nothing folded once all are open again', () => {
    const storage = storageOf({ [N.CLOSED_KEY]: '["palette"]' });
    N.writeClosed(storage, [{ id: 'palette', open: true }]);
    assert.deepStrictEqual(N.readClosed(storage), []);
  });

  it('starts with nothing folded on a first visit', () => {
    assert.deepStrictEqual(N.readClosed(storageOf()), []);
  });

  it('reads anything but a list of addresses as nothing folded', () => {
    for (const junk of ['{not json', '"palette"', '{"palette":true}', 'null', '[1,null,{"a":1}]']) {
      assert.deepStrictEqual(N.readClosed(storageOf({ [N.CLOSED_KEY]: junk })), [], junk);
    }
  });

  it('does without a storage that refuses, as a private window does', () => {
    const refusing = {
      getItem: () => { throw new Error('SecurityError'); },
      setItem: () => { throw new Error('QuotaExceededError'); },
    };
    assert.deepStrictEqual(N.readClosed(refusing), []);
    assert.doesNotThrow(() => N.writeClosed(refusing, [{ id: 'palette', open: false }]));
  });
});

describe('styleguide nav — the section a link opens', () => {
  function docOf(nodes) {
    return { getElementById: (id) => nodes[id] || null };
  }
  const section = { id: 'export-menu' };
  const doc = docOf({
    'export-menu': { closest: (sel) => (sel === '.sg-section' ? section : null) },
    'sg-burn-panels': { closest: (sel) => (sel === '.sg-section' ? section : null) },
    'sg-nav': { closest: () => null },
  });

  it('is the section the link names', () => {
    assert.strictEqual(N.sectionFor(doc, '#export-menu').section, section);
  });

  it('is the section around an example the link names', () => {
    const found = N.sectionFor(doc, '#sg-burn-panels');
    assert.strictEqual(found.section, section);
    assert.strictEqual(found.target, doc.getElementById('sg-burn-panels'));
  });

  it('is none for a link to the page chrome, to nothing, or to no address', () => {
    assert.strictEqual(N.sectionFor(doc, '#sg-nav'), null);
    assert.strictEqual(N.sectionFor(doc, '#gone'), null);
    assert.strictEqual(N.sectionFor(doc, ''), null);
    assert.strictEqual(N.sectionFor(doc, '#'), null);
  });

  it('reads an escaped address, and survives a broken escape', () => {
    assert.strictEqual(N.hashId('#export%2Dmenu'), 'export-menu');
    assert.strictEqual(N.hashId('#%E0%A4%A'), '');
    assert.strictEqual(N.sectionFor(doc, '#%E0%A4%A'), null);
  });
});

describe('styleguide nav — the section being read', () => {
  it('is the last one whose heading has reached the reading line', () => {
    assert.strictEqual(N.currentIndex([-900, -40, 60, 800], 69), 2);
    assert.strictEqual(N.currentIndex([-900, -40, 70, 800], 69), 1);
  });

  it('is none above the first heading', () => {
    assert.strictEqual(N.currentIndex([200, 900], 69), -1);
  });

  it('passes over a section the filter has hidden', () => {
    assert.strictEqual(N.currentIndex([-900, null, 60, null, 800], 69), 2);
    assert.strictEqual(N.currentIndex([null, null], 69), -1);
  });
});
