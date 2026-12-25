const { describe, it } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const vm = require('node:vm');
const { findUnknownWords, isKnownWith } = require('../site/js/typo_hints');
const { openDictionary } = require('../site/js/typo_dictionary');
const { buildDictionary } = require('../tools/build_typo_dictionary');

// The real composition, over a wordlist standing in for the shipped one and a
// dictionary that knows nothing. Built this way rather than as a bare set so
// these tests exercise the same path the browser does — the words below are
// judged exactly as the worker would judge them.
const knows = (...words) => isKnownWith(new Set(words), () => false);

describe('the worker', () => {
  const WORDS = '../dict/words_uk.txt';
  const PAGE = () => new Response('<!doctype html>Sign in', { headers: { 'content-type': 'text/html; charset=utf-8' } });

  // Run over what a browser gives it. `disk` is what it keeps from one start to
  // the next, null where the browser keeps nothing.
  async function start(disk, answers) {
    const asked = {};
    const open = async (name) => {
      const files = disk.get(name) || disk.set(name, new Map()).get(name);
      return {
        match: async (url) => files.get(url) && files.get(url).clone(),
        put: async (url, answer) => { files.set(url, answer); },
      };
    };
    const said = await new Promise((resolve) => {
      vm.runInNewContext(fs.readFileSync('site/js/typo_worker.js', 'utf8'), {
        self: { postMessage: (message) => resolve({ ...message }) },
        importScripts() {},
        ...(disk && { caches: { open, delete: async (name) => disk.delete(name) } }),
        fetch(url, init) {
          const name = url.split('?')[0];
          asked[name] = init && init.cache;
          return Promise.resolve(answers[name]());
        },
        Response, Promise, Set, openDictionary, isKnownWith, findUnknownWords,
      });
    });
    // What it keeps, it keeps after saying it is ready.
    await new Promise((resolve) => setTimeout(resolve, 0));
    return { asked: Object.keys(asked).sort(), said, cacheOf: asked };
  }

  const DICTIONARY = '../dict/uk_UA.dawg';
  const dictionary = () => new Response(buildDictionary(['мова']));
  const good = { [DICTIONARY]: dictionary, [WORDS]: () => new Response('ґрантхі\n') };
  const keptIn = (disk) => [...disk.values()].flatMap((files) => [...files.keys()]);

  it('fetches the dictionary once, and the wordlist of every deploy', async () => {
    const disk = new Map();
    const first = await start(disk, good);
    const second = await start(disk, good);

    assert.deepStrictEqual([first.said, second.said], [{ ready: true }, { ready: true }]);
    assert.deepStrictEqual([first.asked, second.asked], [[DICTIONARY, WORDS], [WORDS]]);
    assert.strictEqual(second.cacheOf[WORDS], 'no-cache', 'not a copy the browser holds from the last one');
  });

  it('drops the dictionary it kept once another is asked for', async () => {
    const disk = new Map([['sy-typo-dictionary', new Map([[DICTIONARY + '?v=of-another', dictionary()]])]]);
    const { asked, said } = await start(disk, good);

    assert.deepStrictEqual([said, asked], [{ ready: true }, [DICTIONARY, WORDS]]);
    assert.strictEqual(keptIn(disk).length, 1);
    assert.doesNotMatch(keptIn(disk)[0], /of-another/);
  });

  it('starts where the browser keeps nothing, and where what it kept is no dictionary', async () => {
    assert.deepStrictEqual((await start(null, good)).said, { ready: true });

    const disk = new Map();
    await start(disk, good);
    for (const files of disk.values()) for (const url of files.keys()) files.set(url, new Response('of a format before'));
    const { asked, said } = await start(disk, good);

    assert.deepStrictEqual([said, asked], [{ ready: true }, [DICTIONARY, WORDS]]);
  });

  it('keeps nothing but a dictionary', async () => {
    const disk = new Map();
    const { said, cacheOf } = await start(disk, { ...good, [DICTIONARY]: PAGE });

    assert.match(said.failed, /dawg|not a dictionary/);
    assert.deepStrictEqual(keptIn(disk), []);
    assert.strictEqual(cacheOf[DICTIONARY], 'no-cache', 'the browser may hold that page, and would give it again');
  });

  it('gives up over a page that answers for the wordlist', async () => {
    // Read as a list it knows nothing, and the project's own words are
    // underlined all over the talk.
    const { said } = await start(new Map(), { ...good, [WORDS]: PAGE });

    assert.match(said.failed, /words_uk/);
  });
});

describe('findUnknownWords', () => {
  it('reports the span of a word the oracle does not know', () => {
    const text = 'ваші відрації слабшають';

    assert.deepStrictEqual(findUnknownWords(text, knows('ваші', 'слабшають')), [
      { start: 5, end: 13, word: 'відрації' },
    ]);
  });

  it('leaves a sentence-initial capital to the oracle to forgive', () => {
    // The wordlist is folded to lowercase and the oracle folds a word before
    // looking it up there, so a capital at the start of a sentence is not a
    // mistake. This module hands the word over as written — see isKnownWith.
    const hits = findUnknownWords('Вібрації течуть', knows('вібрації', 'течуть'));

    assert.deepStrictEqual(hits, []);
  });

  it('keeps an apostrophe inside the word', () => {
    // `п'ять` is one word. Split, the halves are not words at all, and the hint
    // would sit under a fragment the writer cannot act on.
    const hits = findUnknownWords("вони пʼять разів", knows('вони', 'п’ять', 'разів'));

    assert.deepStrictEqual(hits, []);
  });

  it('does not judge Latin words', () => {
    // A Ukrainian talk carries names and codes in Latin. The oracle only knows
    // Ukrainian, so judging these would underline every one of them.
    const hits = findUnknownWords('дивіться Sahaja Yoga', knows('дивіться'));

    assert.deepStrictEqual(hits, []);
  });

  it('hints on a word wearing a Latin lookalike', () => {
    // `Mати` with a Latin M — 32 of these sit in the corpus (Mати, Toм, Aле,
    // iндивідуально), and they are the one typo a proofreader cannot see at
    // all. Reading only the Cyrillic run left `ати`, which is not a word: the
    // oracle was asked the wrong question and the reader was told nothing.
    // Note the oracle here KNOWS `ати` — a mixed-script word is wrong however
    // its pieces are judged, so it is never put to the oracle.
    const hits = findUnknownWords('«Mати, ми вирішили»', knows('ати', 'ми', 'вирішили'));

    assert.deepStrictEqual(hits, [
      { start: 1, end: 5, word: 'Mати', latin: [{ char: 'M', at: 0, cyrillic: 'М' }] },
    ]);
  });

  it('names the offending letter, because the word looks perfect', () => {
    // The whole difficulty of this typo is that there is nothing to see. An
    // underline alone leaves the writer staring at a word that reads correctly;
    // what they need is which letter, and what it should have been.
    const [hit] = findUnknownWords('це iндивідуально', knows('це'));

    assert.deepStrictEqual(hit.latin, [{ char: 'i', at: 0, cyrillic: 'і' }]);
  });

  it('names every offending letter, not just the first', () => {
    // `Toм` carries two: a Latin T and a Latin o. Naming one would send the
    // writer to fix half a word and leave the hint standing.
    const [hit] = findUnknownWords('його звали Toм', knows('його', 'звали'));

    assert.deepStrictEqual(hit.latin, [
      { char: 'T', at: 0, cyrillic: 'Т' },
      { char: 'o', at: 1, cyrillic: 'о' },
    ]);
  });

  it('admits when a Latin letter has no Cyrillic twin', () => {
    // Only some Latin letters have a lookalike. `q` is simply out of place, and
    // saying "should be X" when there is no X would be an invention.
    const [hit] = findUnknownWords('слово qости', knows('слово'));

    assert.deepStrictEqual(hit.latin, [{ char: 'q', at: 0, cyrillic: null }]);
  });

  it('says nothing about letters for a word that is merely unknown', () => {
    // An unknown word carries no diagnosis: the module knows it is not in
    // either source, and nothing more. Only a mixed-script hit can name a cause.
    const [hit] = findUnknownWords('ваші відрації', knows('ваші'));

    assert.equal('latin' in hit, false);
  });

  it('underlines the whole broken word, not the part that survived', () => {
    // The hint has to sit under something the writer can act on. Under `ндиві…`
    // it points at the wreckage and hides the cause, which is the first letter.
    const hits = findUnknownWords('це iндивідуально', knows('це'));

    assert.deepStrictEqual(
      hits.map((h) => h.word),
      ['iндивідуально']
    );
  });

  it('reports each occurrence, so every one can be underlined', () => {
    const hits = findUnknownWords('відрації і відрації', knows('і'));

    assert.deepStrictEqual(
      hits.map((h) => h.start),
      [0, 11]
    );
  });

  it('hints on the word, not on the quotes around it', () => {
    // An apostrophe belongs to a word only BETWEEN letters. Taken greedily, the
    // hint stretched over the quote marks — and `туру ’89` produced a "word"
    // that was a lone apostrophe.
    const hits = findUnknownWords('він сказав ’відрації’', knows('він', 'сказав'));

    assert.deepStrictEqual(hits, [{ start: 12, end: 20, word: 'відрації' }]);
  });

  it('says nothing about a single letter', () => {
    // `Ч. П. Шрівастава` — initials, and the only thing the whole corpus still
    // tripped on. A lone Cyrillic letter is never a correction anyone can act on, and
    // the real one-letter Ukrainian words (я, у, в, і, з) are in the dictionary
    // anyway, so there is nothing to lose by staying quiet.
    assert.deepStrictEqual(findUnknownWords('пані Ч. П. Шрівастава', knows('пані', 'шрівастава')), []);
  });

  it('finds no word in a bare apostrophe', () => {
    assert.deepStrictEqual(findUnknownWords('туру ’89', knows('туру')), []);
  });

  it('keeps a word whole across a stray combining accent', () => {
    // `потрі́бно` carries U+0301 between its halves — real wreckage from a real
    // reviewer's edit. Splitting there would underline `потрі` and `бно`, two
    // fragments the writer cannot act on, instead of the one broken word.
    const hits = findUnknownWords('цей вузол потрі́бно', knows('цей', 'вузол', 'потрібно'));

    assert.deepStrictEqual(
      hits.map((h) => h.word),
      ['потрі́бно']
    );
  });

  it('starts clean on every call', () => {
    // The word pattern is a module-level /g regex: a leftover lastIndex would
    // make the second call skip the start of the text, so hints would vanish
    // from the beginning of a cell as the user typed.
    const text = 'відрації';
    const first = findUnknownWords(text, knows());

    assert.deepStrictEqual(findUnknownWords(text, knows()), first);
  });
});

// A Latin letter standing as a word --------------------------------------------
//
// `дочки, a також` with a Latin a: not a mixed-script word, since the whole
// word is one letter, and exactly as invisible. But the talks also carry lone
// Latin letters that are meant — a formula, an axis, a grade, initials — so the
// letter alone decides nothing. What decides is whether it stands where a
// Ukrainian one-letter word stands.
describe('findUnknownWords — a Latin letter where a one-letter word belongs', () => {
  const knowsEverything = () => true;
  const flagged = (text) => findUnknownWords(text, knowsEverything).map((h) => h.word);

  it('reports the letter, and the word that was meant', () => {
    const text = 'взаємини дочки, a також материнські';

    assert.deepStrictEqual(findUnknownWords(text, knowsEverything), [
      { start: 16, end: 17, word: 'a', lone: true, latin: [{ char: 'a', at: 0, cyrillic: 'а' }] },
    ]);
  });

  const SLIPS = [
    { why: 'a subtitle block may begin mid-sentence', text: 'a потім ви кажете: «Нехай»', word: 'a', meant: 'а' },
    { why: 'the conjunction і', text: 'Шива i Шакті', word: 'i', meant: 'і' },
    { why: 'the preposition о', text: 'прийшли o п’ятій годині', word: 'o', meant: 'о' },
    { why: 'a capital opening a sentence', text: 'не можете бути чистим. A чистота – це', word: 'A', meant: 'А' },
    { why: 'a capital opening a block', text: 'I тоді ви побачите', word: 'I', meant: 'І' },
    { why: 'a capital opening direct speech', text: 'є звичка: «O, я куплю будинок»', word: 'O', meant: 'О' },
    { why: 'a sentence after a quoted question', text: '«Що це?» A потім він пішов', word: 'A', meant: 'А' },
    { why: 'the preposition У, whose lowercase twin names an axis', text: 'Так. Y нас є', word: 'Y', meant: 'У' },
    { why: 'the preposition В, whose lowercase has no Latin twin', text: 'B Індії кажуть', word: 'B', meant: 'В' },
    { why: 'the next word may open a quotation', text: 'сказав, a «Нехай» додав', word: 'a', meant: 'а' },
  ];
  for (const c of SLIPS) {
    it(`flags ${c.word} in "${c.text}" — ${c.why}`, () => {
      const hits = findUnknownWords(c.text, knowsEverything);

      assert.deepStrictEqual(hits.map((h) => [h.word, h.latin[0].cyrillic]), [[c.word, c.meant]]);
    });
  }

  const MEANT = [
    { why: 'an axis is named with y in the very place a word takes', text: 'вздовж осі y всередину піраміди' },
    { why: 'formula letters are not the twin of any word', text: 'діаметр D кола й довжина кола C дорівнюють' },
    { why: 'a multiplication sign', text: 'тобто 50 x 10 x 4 мільйонів миль' },
    { why: 'a capital inside a sentence is a label, never a word', text: 'вітамін A корисний, а група B рідкісна' },
    { why: 'a Roman numeral after a name', text: 'король Карл I правив недовго' },
    { why: 'a grade in quotes', text: 'щонайменше чотири «A» й одну «B+»' },
    { why: 'a list marker', text: 'Додаток (a)) їхав на мотоциклі' },
    { why: 'a list marker opening a line', text: 'a) перший пункт' },
    { why: 'a house number', text: '4A Кастлтаун Роуд, Лондон' },
    { why: 'initials', text: 'є й «магістри божевілля» (M.A.D.), то нехай' },
    { why: 'spaced initials', text: 'A. I. Іваненко сказав' },
    { why: 'an English phrase keeps its article', text: 'казку «Once upon a time» читали' },
    { why: 'and its pronoun', text: 'Вона сказала: «I am the Spirit»' },
    { why: 'a placeholder before a full stop', text: 'сповідує релігію Y. Він' },
    { why: 'a letter that is being talked about', text: 'літера a – перша в абетці' },
  ];
  for (const c of MEANT) {
    it(`leaves "${c.text}" alone — ${c.why}`, () => {
      assert.deepStrictEqual(flagged(c.text), []);
    });
  }

  it('still says nothing about a Cyrillic letter standing alone', () => {
    assert.deepStrictEqual(findUnknownWords('дочки, а також Ч. П. Шрівастава', () => false).map((h) => h.word), [
      'дочки', 'також', 'Шрівастава',
    ]);
  });
});

// Twin parity ---------------------------------------------------------------
//
// tools/build_wordlist.py folds the shipped list; this module folds what the
// user types before looking it up. Both read this fixture, so the two cannot
// drift apart into a list keyed one way and queried another.
const path = require('path');
const { normalizeWord } = require('../site/js/typo_hints');

const CASES = JSON.parse(
  fs.readFileSync(path.join(__dirname, 'fixtures', 'wordlist_normalization_cases.json'), 'utf8')
).cases;

describe('normalizeWord — twin of tools/build_wordlist.py', () => {
  for (const c of CASES) {
    it(`${c.input} -> ${c.word} (${c.why})`, () => {
      assert.equal(normalizeWord(c.input), c.word);
    });
  }
});

// The sentence the reader is shown -------------------------------------------
//
// Composed here rather than in index.html so the joining and the two shapes of
// clause can be tested. The wording itself arrives as arguments, because it is
// translated and belongs to the SPA's i18n table.
describe('mixedScriptMessage', () => {
  const { mixedScriptMessage } = require('../site/js/typo_hints');
  const { create: createI18n } = require('../site/js/i18n_msg');
  const { I18N, PLURALS } = require('../site/js/i18n_strings');
  const i18n = createI18n({ dict: I18N, plurals: PLURALS, lang: 'uk', strict: true });

  it('names the letter and what belonged in its place', () => {
    const msg = mixedScriptMessage([{ char: 'M', at: 0, cyrillic: 'М' }], i18n.t);

    assert.equal(msg.plainText(), 'Різні розкладки в одному слові: латинська «M» замість «М»');
  });

  it('lists every offending letter in the order they appear', () => {
    const msg = mixedScriptMessage(
      [
        { char: 'T', at: 0, cyrillic: 'Т' },
        { char: 'o', at: 1, cyrillic: 'о' },
      ],
      i18n.t
    );

    assert.equal(msg.plainText(), 'Різні розкладки в одному слові: латинська «T» замість «Т», латинська «o» замість «о»');
  });

  it('does not invent a replacement for a letter that has none', () => {
    const msg = mixedScriptMessage([{ char: 'q', at: 0, cyrillic: null }], i18n.t);

    assert.equal(msg.plainText(), 'Різні розкладки в одному слові: латинська «q»');
  });

  it('is one message, so the tip it is painted on follows a language switch', () => {
    const latin = [{ char: 'T', at: 0, cyrillic: 'Т' }, { char: 'q', at: 1, cyrillic: null }, { char: 'o', at: 2, cyrillic: 'о' }];
    const l = createI18n({ dict: I18N, plurals: PLURALS, lang: 'uk', strict: true });
    const attrs = {};
    const tip = { setAttribute: (k, v) => { attrs[k] = String(v); }, removeAttribute: (k) => { delete attrs[k]; }, textContent: '' };
    mixedScriptMessage(latin, l.t).paint(tip);
    assert.equal(tip.textContent,
      'Різні розкладки в одному слові: латинська «T» замість «Т», латинська «q», латинська «o» замість «о»');
    l.setLang('en');
    const again = l.fromStamp(attrs['data-i18n'], attrs['data-i18n-args']);
    assert.equal(again.plainText(),
      'Two keyboard layouts in one word: Latin «T» where «Т» belongs, Latin «q», Latin «o» where «о» belongs');
  });
});

describe('latinHintMessage', () => {
  const { latinHintMessage, mixedScriptMessage } = require('../site/js/typo_hints');
  const { create: createI18n } = require('../site/js/i18n_msg');
  const { I18N, PLURALS } = require('../site/js/i18n_strings');
  const i18n = (lang) => createI18n({ dict: I18N, plurals: PLURALS, lang: lang, strict: true });
  const loneA = { word: 'a', lone: true, latin: [{ char: 'a', at: 0, cyrillic: 'а' }] };

  it('does not call a one-letter word two layouts in one word', () => {
    assert.equal(latinHintMessage(loneA, i18n('uk').t).plainText(), 'Латинська «a» замість українського слова «а»');
  });

  it('says the same in English', () => {
    assert.equal(latinHintMessage(loneA, i18n('en').t).plainText(), 'Latin «a» where the Ukrainian word «а» belongs');
  });

  it('keeps the mixed-script sentence for a mixed-script word', () => {
    const mixed = { word: 'Mати', latin: [{ char: 'M', at: 0, cyrillic: 'М' }] };
    const t = i18n('uk').t;

    assert.equal(latinHintMessage(mixed, t).plainText(), mixedScriptMessage(mixed.latin, t).plainText());
  });
});

describe('dictionaryForm', () => {
  const { dictionaryForm } = require('../site/js/typo_hints');

  it('hands hunspell the apostrophe its own entries are keyed with', () => {
    // The vendored uk_UA dictionary spells 5420 entries with the straight
    // apostrophe and not one with the typographic apostrophe the project
    // writes. Asked about `розв’язати` it says no — and every ordinary
    // Ukrainian word with an apostrophe would be underlined as a mistake.
    assert.equal(dictionaryForm('розв’язати'), "розв'язати");
  });

  it('folds every apostrophe shape, the way the wordlist half already does', () => {
    // normalizeWord folds ' and ʼ and ’ together; this folded only ’, so the two
    // halves of the oracle disagreed about U+02BC alone. A word typed with it
    // was rejected by the dictionary and underlined, while the builder — which
    // asks through spylls, and the aff file's `ICONV ʼ '` — called it spelled
    // and left it out of the list. Nothing would then have rescued it.
    assert.equal(dictionaryForm('пʼять'), "п'ять");
    assert.equal(dictionaryForm('розв’язати'), "розв'язати");
  });

  it('leaves a word without an apostrophe untouched', () => {
    assert.equal(dictionaryForm('вібрації'), 'вібрації');
  });
});

// The oracle -----------------------------------------------------------------
//
// Two sources, two conventions, composed here so the composition itself can be
// tested: the shipped wordlist is folded (lowercase, typographic apostrophe),
// while hunspell is asked about the word AS WRITTEN, in its own apostrophe.
describe('isKnownWith', () => {
  const { isKnownWith } = require('../site/js/typo_hints');
  // Stands in for the real dictionary — these are the answers it actually gives.
  const HUNSPELL = new Set(['Індія', 'Христос', 'вібрації', "розв'язати"]);
  const known = isKnownWith(new Set(['ґрантхі']), (w) => HUNSPELL.has(w));

  it('accepts a proper noun the dictionary only holds capitalised', () => {
    // Ісус, Христос, Крішна, Лакшмі — the vocabulary this material is made of.
    // Lowercasing before asking made hunspell reject all 610 such forms in the
    // corpus, and the wordlist cannot rescue them: the builder had already
    // counted them as spelled and left them out.
    assert.equal(known('Індія'), true);
    assert.equal(known('Христос'), true);
  });

  it('still rejects that noun written in lowercase', () => {
    // Not a workaround with a side effect — `індія` IS wrong in Ukrainian, and
    // judging the word as written is what makes both answers right.
    assert.equal(known('індія'), false);
  });

  it('accepts a wordlist term at the start of a sentence', () => {
    // The list is folded to lowercase, so it must be asked in that form or the
    // first word of a sentence would be underlined.
    assert.equal(known('Ґрантхі'), true);
  });

  it('asks the dictionary in the apostrophe its entries are keyed with', () => {
    assert.equal(known('розв’язати'), true);
  });

  it('rejects a word neither source has', () => {
    assert.equal(known('відрації'), false);
  });
});

// Against the real dictionary -------------------------------------------------
//
// Everything above judges words through a stand-in oracle — which is exactly
// how a case bug once shipped that underlined `Ісус`, `Христос`, `Крішна` and
// `Лакшмі`, 610 forms of this material's own vocabulary. This asks the real
// dictionary and the real shipped list, through the real composition. Its twin
// in tests/test_build_wordlist.py puts the same table to the builder, so the two
// halves cannot drift apart.
//
// The table itself lives in tests/fixtures/typo_oracle_cases.json, read by both
// twins — copied into each file, it could drift, which is the one thing this
// pair exists to prevent.
describe('the real dictionary and the shipped list', () => {
  const dictDir = path.join(__dirname, '..', 'site', 'dict');
  const read = (f) => fs.readFileSync(path.join(dictDir, f));
  const { spells } = openDictionary(new Uint8Array(read('uk_UA.dawg')).buffer);
  const shipped = new Set(read('words_uk.txt').toString('utf8').split('\n').filter(Boolean));
  const known = isKnownWith(shipped, spells);

  const ORACLE_CASES = JSON.parse(
    fs.readFileSync(path.join(__dirname, 'fixtures', 'typo_oracle_cases.json'), 'utf8')
  ).cases;

  for (const c of ORACLE_CASES) {
    it(`${c.word} is ${c.known ? 'known' : 'flagged'} — ${c.why}`, () => {
      assert.equal(known(c.word), c.known);
    });
  }
});
