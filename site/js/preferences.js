// The user's global preferences, one localStorage key each. The keys and
// stored values must keep matching what users already have saved, or a saved
// choice is silently lost on upgrade.
// `fallback: null` on language is deliberate: js/app.js detects from
// navigator.language when the user has never chosen, so the module must
// report "unset" rather than invent a language.
var PREFS = {
  lang: { key: 'sy_lang', values: ['uk', 'en'], fallback: null },
  theme: { key: 'sy_theme', values: ['auto', 'dark', 'light'], fallback: 'auto' },
  expert: { key: 'sy_expert_mode', bool: true, fallback: false },
  // js/app.js shows it only in expert mode, and it works only there.
  experiments: { key: 'sy_experiments', bool: true, fallback: false },
  // On by default, so turning either off has to be stored as an explicit "0".
  typoHints: { key: 'sy_typo_hints', bool: true, fallback: true },
  // js/app.js shows it only to operators.
  operator: { key: 'sy_operator_mode', bool: true, fallback: true },
};

// The stored value, or the preference's fallback when nothing valid is stored.
// Anything the preference does not declare reads as the fallback: a hand-edited
// or stale localStorage must not put the app in a state the menu cannot render.
function readPref(storage, name) {
  var spec = PREFS[name];
  var raw = storage.getItem(spec.key);
  // "1" is on, "0" is off (both are already in users' storage), anything else
  // is the fallback.
  if (spec.bool) return raw === '1' ? true : raw === '0' ? false : spec.fallback;
  return spec.values.indexOf(raw) === -1 ? spec.fallback : raw;
}

// Store a chosen value, or clear the key when the choice IS the fallback.
// Absence is how every one of these preferences spells "no explicit choice":
// js/app.js only follows prefers-color-scheme while no data-theme attribute is
// set, and it sets that attribute from the stored key.
function writePref(storage, name, value) {
  var spec = PREFS[name];
  if (spec.bool) value = !!value;
  // readPref rejects anything the preference does not declare, so storing such
  // a value would leave the menu showing the fallback while the page rendered
  // what was written.
  else if (value !== spec.fallback && spec.values.indexOf(value) === -1) {
    throw new Error('preferences: ' + name + ' cannot be ' + JSON.stringify(value));
  }
  if (value === spec.fallback) {
    storage.removeItem(spec.key);
    return;
  }
  // "1", not String(true): readPref compares against "1".
  storage.setItem(spec.key, spec.bool ? (value ? '1' : '0') : value);
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    PREFS: PREFS,
    readPref: readPref,
    writePref: writePref,
  };
}
