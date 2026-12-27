const { describe, it } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { openDictionary } = require('../site/js/typo_dictionary');
const { buildDictionary, acceptedForms, loadHunspell, versionOf, askFor } = require('../tools/build_typo_dictionary');

const dictionaryOf = (...words) => openDictionary(buildDictionary(words));

describe('a dictionary built from a list of words', () => {
  it('holds each of them, and nothing else', () => {
    const words = ['мова', 'мови', 'мовою', 'слово', "п'ять", 'я'];
    const { holds } = dictionaryOf(...words);

    for (const word of words) assert.strictEqual(holds(word), true, word);
    for (const word of ['', 'м', 'мов', 'мово', 'мовоюю', 'слова', 'п’ять', "п'ят", 'яя', 'mова', 'щ']) {
      assert.strictEqual(holds(word), false, word);
    }
  });

  it('holds a word another one starts with, and one that ends where another goes on', () => {
    const { holds } = dictionaryOf('він', 'віно', 'вінок', 'вінка');

    assert.deepStrictEqual(['ві', 'він', 'віно', 'вінок', 'вінк', 'вінка'].map(holds), [false, true, true, true, false, true]);
  });

  it('writes every ending its stems share once, and a word given twice once', () => {
    const stems = ['доро', 'моло', 'поло'];
    const endings = ['ва', 'ві', 'ву'];
    const words = stems.flatMap((stem) => endings.map((ending) => stem + ending));
    const edges = (list) => new Uint32Array(buildDictionary(list), 0, 3)[2];

    assert.strictEqual(edges(words), edges(stems) + edges(endings));
    assert.strictEqual(edges(words.concat(words)), edges(words));
  });

  it('is the same file whatever order the words come in', () => {
    const words = ['слово', 'мова', 'Індія', 'мови'];

    assert.deepStrictEqual(Buffer.from(buildDictionary(words)), Buffer.from(buildDictionary(words.slice().reverse())));
  });

  it('is refused when it would hold nothing, or more letters than an edge can name', () => {
    assert.throws(() => buildDictionary([]), /no words/);
    assert.throws(() => buildDictionary(['слово', '']), /empty word/);
    const alphabet = Array.from({ length: 128 }, (_, i) => String.fromCharCode(0x400 + i));
    assert.throws(() => buildDictionary(alphabet), /128 letters/);
    assert.doesNotThrow(() => buildDictionary(alphabet.slice(1)));
  });
});

describe('the forms taken from hunspell', () => {
  const hunspell = (rules) => ({
    flags: {}, compoundRules: [], dictionaryTable: new Map([['мова', null], ['мов', null]]), checkExact: () => true, ...rules,
  });

  it('are those it accepts as they are written', () => {
    assert.deepStrictEqual(acceptedForms(hunspell({ checkExact: (form) => form === 'мова' })), ['мова']);
  });

  it('are refused where a list of them could not say what it accepts', () => {
    assert.throws(() => acceptedForms(hunspell({ flags: { KEEPCASE: 'K' } })), /KEEPCASE/);
    assert.throws(() => acceptedForms(hunspell({ flags: { COMPOUNDMIN: 3 }, compoundRules: [/а/] })), /compound rules/);
    assert.doesNotThrow(() => acceptedForms(hunspell({ flags: { COMPOUNDMIN: 3 } })), 'a dictionary that names a minimum and has no rules');
  });
});

describe('the case a word is written in', () => {
  const { spells } = dictionaryOf('вібрації', 'Індія', 'ООН');

  for (const [word, known, why] of [
    ['вібрації', true, 'as the dictionary has it'],
    ['Вібрації', true, 'a capital opens a sentence'],
    ['ВІБРАЦІЇ', true, 'a heading'],
    ['Індія', true, 'a name'],
    ['ІНДІЯ', true, 'a name in a heading'],
    ['індія', false, 'a name in lowercase is a mistake'],
    ['ООН', true, 'an abbreviation'],
    ['Оон', false, 'an abbreviation is all capitals'],
    ['вІбрації', false, 'a capital in the middle of a word'],
    ['ВІбрації', false, 'two capitals are neither a sentence nor a heading'],
  ]) {
    it(`${word} is ${known ? 'spelled' : 'a mistake'} — ${why}`, () => {
      assert.strictEqual(spells(word), known);
    });
  }
});

describe('a file that is not a dictionary', () => {
  const real = buildDictionary(['мова', 'слово']);
  const bytesOf = (text) => new TextEncoder().encode(text).buffer;
  const ofAnotherFormat = real.slice(0);
  new Uint32Array(ofAnotherFormat, 0, 1)[0]++;

  for (const [what, buffer] of [
    ['an error page', bytesOf('<!doctype html><title>404</title><p>There is no such file here.')],
    ['an empty answer', new ArrayBuffer(0)],
    ['a dictionary of another format', ofAnotherFormat],
    ['a dictionary cut short', real.slice(0, real.byteLength - 4)],
    ['a dictionary with something after it', new Uint8Array([...new Uint8Array(real), 0, 0, 0, 0]).buffer],
  ]) {
    it(`is refused: ${what}`, () => assert.throws(() => openDictionary(buffer), /not a dictionary/));
  }
});

describe("the address the hints' worker asks at", () => {
  const worker = "var DICTIONARY = '../dict/uk_UA.dawg?v=0123456789ab';\nfetch(DICTIONARY);\n";

  it('is given the version of the file just built', () => {
    assert.strictEqual(askFor(worker, 'fedcba987654'), worker.replace('0123456789ab', 'fedcba987654'));
    assert.strictEqual(askFor(worker, '0123456789ab'), worker);
  });

  it('is looked for, not taken for granted', () => {
    assert.throws(() => askFor('var DICTIONARY = elsewhere;', 'fedcba987654'), /typo_worker/);
  });

  it('is another for every other file', () => {
    assert.match(versionOf(Buffer.from('one')), /^[0-9a-f]{12}$/);
    assert.notStrictEqual(versionOf(Buffer.from('one')), versionOf(Buffer.from('two')));
  });
});

// Expanded once for the whole block: it takes typo.js seconds and some 400 MB.
describe('the shipped dictionary', () => {
  const site = path.join(__dirname, '..', 'site');
  const shipped = fs.readFileSync(path.join(site, 'dict', 'uk_UA.dawg'));
  const { holds, spells } = openDictionary(new Uint8Array(shipped).buffer);
  const hunspell = loadHunspell(site);
  const forms = [...hunspell.dictionaryTable.keys()];

  it('is what the builder makes of the vendored hunspell files', () => {
    assert.ok(shipped.equals(Buffer.from(buildDictionary(acceptedForms(hunspell)))),
      'site/dict/uk_UA.dawg is out of step: run node tools/build_typo_dictionary.js');
  });

  it("is asked for by its own bytes, or a browser goes on with the one it keeps", () => {
    const worker = fs.readFileSync(path.join(site, 'js', 'typo_worker.js'), 'utf8');
    const [, version] = /uk_UA\.dawg\?v=([0-9a-f]+)'/.exec(worker);
    assert.strictEqual(version, versionOf(shipped),
      'site/js/typo_worker.js asks for another dictionary: run node tools/build_typo_dictionary.js');
  });

  // Asked of hunspell's own list: one the builder dropped is in neither of its.
  it('holds every form hunspell has, and none it refuses', () => {
    assert.ok(forms.length > 3e6, forms.length + ' forms');
    assert.deepStrictEqual(forms.filter((form) => holds(form) !== hunspell.checkExact(form)).slice(0, 10), []);
  });

  it('gives the answers hunspell gives, about words and about mistakes', () => {
    // Prime, so the sample does not follow the period of an affix table.
    const sample = forms.filter((_, i) => i % 53 === 0);
    const variants = [
      (w) => w,
      (w) => w.toLowerCase(),
      (w) => w.toUpperCase(),
      (w) => w[0].toUpperCase() + w.slice(1),
      (w) => w.slice(0, -1) + w.slice(-1).toUpperCase(),
      (w) => w.slice(1),
      (w) => w.slice(0, 2) + w.slice(3),
      (w) => w[0] + w,
      (w) => w.replace(/і/, 'и'),
    ];
    const differ = [];
    let known = 0, asked = 0;
    for (const form of sample) {
      for (const variant of variants) {
        const word = variant(form);
        if (!word) continue;
        const answer = hunspell.check(word);
        asked++;
        known += answer;
        if (spells(word) !== answer) differ.push(word);
      }
    }
    assert.deepStrictEqual(differ.slice(0, 10), []);
    assert.ok(known > asked * 0.3 && known < asked * 0.8, `${known} of ${asked} known: the sample asks about both`);
  });
});
