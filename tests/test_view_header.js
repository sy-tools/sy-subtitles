const { describe, it } = require('node:test');
const assert = require('node:assert');
const { pageWithOwnCode, sourcesMentioning } = require('./spa_sources');

// A view header's pick (js/view_header.js): the select in its title, shown
// only while there is something to pick. Some of its options spell the name
// out themselves ("Talk [transcript]") and some name something else ("Video
// [subtitles]"). While one of the first kind is chosen the title is marked
// .named-by-pick, and a phone then drops the name; with the mark left behind
// on another option — or on a hidden pick — the header names nothing at all.
// While the pick shows at all the title is .has-pick, and a phone drops the
// part of the name that only says what is picked (.view-header__picked).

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

const marks = (classes) => [...classes].sort();

describe('view header pick', () => {
  it('shows the pick, and marks the title while the chosen option repeats the name', () => {
    const { select, classes } = fakePick([option(true), option(false)]);
    setHeaderPick(select, true);
    assert.strictEqual(select.style.display, '');
    assert.deepStrictEqual(marks(classes), ['has-pick', 'named-by-pick']);
  });

  it('does not call the name repeated while the chosen option names something else', () => {
    const { select, classes } = fakePick([option(true), option(false)], 1);
    setHeaderPick(select, true);
    assert.strictEqual(select.style.display, '');
    assert.deepStrictEqual(marks(classes), ['has-pick']);
  });

  it('follows the choice as it changes', () => {
    const { select, classes } = fakePick([option(true), option(false)]);
    setHeaderPick(select, true);
    select.selectedIndex = 1;
    markHeaderPick(select);
    assert.deepStrictEqual(marks(classes), ['has-pick']);
    select.selectedIndex = 0;
    markHeaderPick(select);
    assert.deepStrictEqual(marks(classes), ['has-pick', 'named-by-pick']);
  });

  it('hides the pick and gives the name back', () => {
    const { select, classes } = fakePick([option(true)]);
    setHeaderPick(select, true);
    setHeaderPick(select, false);
    assert.strictEqual(select.style.display, 'none');
    assert.deepStrictEqual(marks(classes), []);
  });

  it('says only that it shows while nothing is chosen', () => {
    const { select, classes } = fakePick([], -1);
    setHeaderPick(select, true);
    assert.deepStrictEqual(marks(classes), ['has-pick']);
  });
});

describe('the preview pick', () => {
  it('is shown and hidden only through setHeaderPick', () => {
    assert.deepStrictEqual(sourcesMentioning(/videoSel\.style\.display/), []);
    assert.deepStrictEqual(sourcesMentioning(/setHeaderPick\(videoSel,/), ['js/app.js']);
  });
});

describe('the review pick', () => {
  it('is shown and hidden only through setHeaderPick', () => {
    assert.deepStrictEqual(sourcesMentioning(/modeSel\.style\.display/), []);
    assert.deepStrictEqual(sourcesMentioning(/setHeaderPick\(modeSel,/), ['js/app.js']);
  });

  it('says which of its options spell the talk title out', () => {
    const html = pageWithOwnCode();
    assert.match(html,
      /name: talk\.title \|\| talkId, mode: t\('review\.mode_transcript'\) \}\)\s*\.html\('option', \{ value: 'transcript', 'data-repeats-name': true \}\)/);
    assert.match(html,
      /name: talk\.title \|\| talk\.id, mode: t\('review\.mode_findings'\) \}\)\s*\.html\('option', \{ value: 'findings', 'data-repeats-name': true[,\s]/);
    assert.doesNotMatch(html, /value: 'srt'[^}]*data-repeats-name/);
  });

  it('marks its title again wherever the chosen option is set', () => {
    const html = pageWithOwnCode();
    const body = html.slice(html.indexOf('function selectReviewModeOption('));
    assert.match(body.slice(0, body.indexOf('\n}\n')), /markHeaderPick\(sel\)/);
  });
});
