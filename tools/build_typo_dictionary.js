#!/usr/bin/env node
// node tools/build_typo_dictionary.js
//
// Writes site/dict/uk_UA.dawg, the dictionary the typo hints ask, from the
// vendored hunspell files beside it, and the file's version into the address
// site/js/typo_worker.js asks at. Run it after replacing those; the format is
// site/js/typo_dictionary.js's, and tests/test_typo_dictionary.js fails while
// either is out of step.
//
// The hunspell files are expanded by the vendored typo.js, the checker the page
// itself used to run, so which forms are words is still decided in one place.
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const {
  edgesOffset, DICTIONARY_FORMAT, HEADER_BYTES, LETTER, WORD_ENDS, LAST_OF_STATE, NEXT_STATE_SHIFT,
} = require('../site/js/typo_dictionary.js');

const SITE = path.join(__dirname, '..', 'site');

function loadHunspell(site = SITE) {
  const Typo = require(path.join(site, 'js', 'vendor', 'typo.js'));
  const read = (name) => fs.readFileSync(path.join(site, 'dict', name), 'utf8');
  return new Typo('uk_UA', read('uk_UA.aff'), read('uk_UA.dic'), {});
}

// Two things typo.js decides from more than the word itself, so no list of
// forms can say them: a dictionary that comes to use them needs another format.
function acceptedForms(hunspell) {
  if ('KEEPCASE' in hunspell.flags) throw new Error('the dictionary uses KEEPCASE');
  if ('COMPOUNDMIN' in hunspell.flags && hunspell.compoundRules.length) throw new Error('the dictionary has compound rules');
  return [...hunspell.dictionaryTable.keys()].filter((form) => hunspell.checkExact(form));
}

function lettersOf(words) {
  const seen = new Set();
  for (const word of words) for (let i = 0; i < word.length; i++) seen.add(word.charCodeAt(i));
  if (seen.size > LETTER) throw new Error(`${seen.size} letters, an edge can name ${LETTER}`);
  return [...seen].sort((a, b) => a - b);
}

// The smallest such graph of a sorted list, built one word at a time (Daciuk et
// al., 2000). Only the states along the latest word can still change; each one
// the next word leaves behind is closed, and becomes the state closed before it
// with the very same edges if there is one. State 0 is the first state, so as a
// target it means that no word goes on.
function smallestGraph(sorted, numberOf) {
  const states = [[]];
  const stateOfEdges = new Map([['', 0]]);
  const open = [[]];

  function closeDownTo(depth) {
    while (open.length > depth + 1) {
      const edges = open.pop();
      const key = edges.map((edge) => `${edge.bits}:${edge.target}`).join();
      if (!stateOfEdges.has(key)) stateOfEdges.set(key, states.push(edges) - 1);
      open.at(-1).at(-1).target = stateOfEdges.get(key);
    }
  }

  let previous = '';
  for (const word of sorted) {
    let shared = 0;
    while (shared < previous.length && previous[shared] === word[shared]) shared++;
    closeDownTo(shared);
    for (let i = shared; i < word.length; i++) {
      open.at(-1).push({ bits: numberOf.get(word.charCodeAt(i)), target: 0 });
      open.push([]);
    }
    open.at(-2).at(-1).bits |= WORD_ENDS;
    previous = word;
  }
  closeDownTo(0);
  states[0] = open[0];
  return states;
}

function buildDictionary(words) {
  // The default order, by code unit: the same on every machine.
  const sorted = [...new Set(words)].sort();
  if (!sorted.length) throw new Error('no words');
  if (sorted[0] === '') throw new Error('an empty word');
  const letters = lettersOf(sorted);
  const states = smallestGraph(sorted, new Map(letters.map((code, i) => [code, i + 1])));

  const begins = [];
  let edgeCount = 0;
  for (const edges of states) {
    begins.push(edgeCount);
    edgeCount += edges.length;
  }
  if (edgeCount >= 2 ** (32 - NEXT_STATE_SHIFT)) throw new Error(`${edgeCount} edges, more than an edge can point past`);

  const buffer = new ArrayBuffer(edgesOffset(letters.length) + edgeCount * 4);
  new Uint32Array(buffer).set([DICTIONARY_FORMAT, letters.length, edgeCount]);
  new Uint16Array(buffer, HEADER_BYTES).set(letters);
  const out = new Uint32Array(buffer, edgesOffset(letters.length));
  let at = 0;
  for (const edges of states) {
    edges.forEach(({ bits, target }, i) => {
      out[at++] = begins[target] * 2 ** NEXT_STATE_SHIFT + bits + (i === edges.length - 1 ? LAST_OF_STATE : 0);
    });
  }
  return buffer;
}

const versionOf = (bytes) => crypto.createHash('sha256').update(bytes).digest('hex').slice(0, 12);

function askFor(worker, version) {
  const address = /(uk_UA\.dawg\?v=)[0-9a-f]+/;
  if (!address.test(worker)) throw new Error('site/js/typo_worker.js names no version of the dictionary');
  return worker.replace(address, '$1' + version);
}

module.exports = { loadHunspell, acceptedForms, buildDictionary, versionOf, askFor };

if (require.main === module) {
  const forms = acceptedForms(loadHunspell());
  const bytes = Buffer.from(buildDictionary(forms));
  const file = path.join(SITE, 'dict', 'uk_UA.dawg');
  fs.writeFileSync(file, bytes);
  const worker = path.join(SITE, 'js', 'typo_worker.js');
  fs.writeFileSync(worker, askFor(fs.readFileSync(worker, 'utf8'), versionOf(bytes)));
  console.log(`${file}: ${forms.length} forms, ${bytes.length} bytes, version ${versionOf(bytes)}`);
}
