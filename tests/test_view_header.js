const { describe, it } = require('node:test');
const assert = require('node:assert');
const { sourcesMentioning } = require('./spa_sources');

// A view header's pick (js/view_header.js): the select in its title, shown
// only while there is something to pick. The phone layout reads .has-pick off
// the title, so the two must move together — a pick shown without the class
// stands beside a name it repeats, and one hidden with the class left behind
// takes the name away with nothing in its place.

const MODULE = 'js/view_header.js';
const { setHeaderPick } = require('../site/' + MODULE);

function fakePick() {
  const classes = new Set();
  const title = { classList: { toggle: (name, on) => { if (on) classes.add(name); else classes.delete(name); } } };
  return { select: { style: { display: 'none' }, parentNode: title }, classes };
}

describe('view header pick', () => {
  it('shows the pick and tells its title', () => {
    const { select, classes } = fakePick();
    setHeaderPick(select, true);
    assert.strictEqual(select.style.display, '');
    assert.deepStrictEqual([...classes], ['has-pick']);
  });

  it('hides the pick and tells its title', () => {
    const { select, classes } = fakePick();
    setHeaderPick(select, true);
    setHeaderPick(select, false);
    assert.strictEqual(select.style.display, 'none');
    assert.deepStrictEqual([...classes], []);
  });

  it('is the only way the review pick is shown or hidden', () => {
    assert.deepStrictEqual(sourcesMentioning(/modeSel\.style\.display/), []);
    assert.deepStrictEqual(sourcesMentioning(/setHeaderPick\(modeSel,/), ['index.html']);
  });
});
