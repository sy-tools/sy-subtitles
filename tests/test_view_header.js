const { describe, it } = require('node:test');
const assert = require('node:assert');
const { indexHtml, sourcesMentioning } = require('./spa_sources');

// A view header's pick (js/view_header.js): the select in its title, shown
// only while there is something to pick. Some of its options spell the name
// out themselves ("Talk [transcript]") and some name something else ("Video
// [subtitles]"). While one of the first kind is chosen the title is marked
// .named-by-pick, and a phone then drops the name; with the mark left behind
// on another option — or on a hidden pick — the header names nothing at all.

const MODULE = 'js/view_header.js';
const { setHeaderPick, markHeaderPick } = require('../site/' + MODULE);

function option(repeatsName) {
  return { hasAttribute: (name) => repeatsName && name === 'data-repeats-name' };
}

function fakePick(options, selectedIndex = 0) {
  const classes = new Set();
  const title = { classList: { toggle: (name, on) => { if (on) classes.add(name); else classes.delete(name); } } };
  return { select: { style: { display: 'none' }, parentNode: title, options, selectedIndex }, classes };
}

describe('view header pick', () => {
  it('shows the pick, and marks the title while the chosen option repeats the name', () => {
    const { select, classes } = fakePick([option(true), option(false)]);
    setHeaderPick(select, true);
    assert.strictEqual(select.style.display, '');
    assert.deepStrictEqual([...classes], ['named-by-pick']);
  });

  it('leaves the title unmarked while the chosen option names something else', () => {
    const { select, classes } = fakePick([option(true), option(false)], 1);
    setHeaderPick(select, true);
    assert.strictEqual(select.style.display, '');
    assert.deepStrictEqual([...classes], []);
  });

  it('follows the choice as it changes', () => {
    const { select, classes } = fakePick([option(true), option(false)]);
    setHeaderPick(select, true);
    select.selectedIndex = 1;
    markHeaderPick(select);
    assert.deepStrictEqual([...classes], []);
    select.selectedIndex = 0;
    markHeaderPick(select);
    assert.deepStrictEqual([...classes], ['named-by-pick']);
  });

  it('hides the pick and gives the name back', () => {
    const { select, classes } = fakePick([option(true)]);
    setHeaderPick(select, true);
    setHeaderPick(select, false);
    assert.strictEqual(select.style.display, 'none');
    assert.deepStrictEqual([...classes], []);
  });

  it('leaves the title unmarked for a pick with nothing chosen', () => {
    const { select, classes } = fakePick([], -1);
    setHeaderPick(select, true);
    assert.deepStrictEqual([...classes], []);
  });
});

describe('the review pick', () => {
  it('is shown and hidden only through setHeaderPick', () => {
    assert.deepStrictEqual(sourcesMentioning(/modeSel\.style\.display/), []);
    assert.deepStrictEqual(sourcesMentioning(/setHeaderPick\(modeSel,/), ['index.html']);
  });

  it('says which of its options spell the talk title out', () => {
    const html = indexHtml();
    assert.match(html, /'<option value="transcript" data-repeats-name>' \+ esc\(talk\.title/);
    assert.match(html, /'<option value="findings" data-repeats-name'[^\n]*\n[^\n]*esc\(talk\.title/);
    assert.doesNotMatch(html, /<option value="srt"[^>]*data-repeats-name/);
  });

  it('marks its title again wherever the chosen option is set', () => {
    const html = indexHtml();
    const body = html.slice(html.indexOf('function selectReviewModeOption('));
    assert.match(body.slice(0, body.indexOf('\n}\n')), /markHeaderPick\(sel\)/);
  });
});
