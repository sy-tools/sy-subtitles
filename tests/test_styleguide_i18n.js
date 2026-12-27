const { describe, it } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

// The catalog draws its live examples with the app's own modules, and those
// take i18n messages (js/i18n_msg.js): a translator that returns a string
// makes them throw or print "[object Object]". The page loads no app.js, so
// it has to build the layer itself, from the app's dictionary.

const guide = fs.readFileSync(path.join(__dirname, '..', 'site', 'styleguide.html'), 'utf8');
const at = (needle) => guide.indexOf(needle);

describe('the styleguide draws its live examples through the i18n layer', () => {
  it('loads the dictionary and the layer before the first module that takes messages', () => {
    const first = Math.min(...['typo_hints.js', 'help_admin_view.js', 'add_progress.js', 'source_check_findings.js',
      'video_player.js', 'export_menu.js'].map((name) => at('<script src="js/' + name + '"')));
    for (const name of ['i18n_strings.js', 'i18n_msg.js']) {
      const tag = '<script src="js/' + name + '"></script>';
      assert.ok(at(tag) > -1 && at(tag) < first, name + ' must load before the modules that use it');
      assert.strictEqual(guide.split(tag).length - 1, 1, name + ' is loaded once');
    }
  });

  it('builds its translators from the app dictionary', () => {
    assert.match(guide, /I18nMsg\.create\(\{ dict: I18N, plurals: PLURALS, lang: lang \}\)/);
  });

  it('hands the modules no translator of its own', () => {
    assert.doesNotMatch(guide, /\bt: function \(k\)/, 'a translator written in the page returns strings');
    assert.doesNotMatch(guide, /\bt: tr\b|function tr\(/, 'a translator written in the page returns strings');
    assert.doesNotMatch(guide, /\bvar labels = \{/, 'the texts come from the dictionary, not from a copy in the page');
  });

  it('writes a history row\'s time as the burn driver does', () => {
    assert.doesNotMatch(guide, /historyWhen\(/, 'export_menu.js no longer has historyWhen()');
    assert.match(guide, /\.date\(r\.when, historyWhenOptions\(\), HISTORY_WHEN_LOCALES\)/);
  });
});
