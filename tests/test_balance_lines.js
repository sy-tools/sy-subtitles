const { describe, it } = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const MODULE = path.join(__dirname, '..', 'site', 'js', 'balance_lines.js');
const { balanceStarts, balanceLines, balanceSubtitle, limitUnits, textWidth, RULES } = require(MODULE);
const ADVANCES = require('../site/js/subtitle_advances');
const GEOMETRY = require('../site/js/burn_geometry');

// The share of a frame's width a line may fill, and the font's share of it.
const TEXT_SHARE = (1 - 2 * GEOMETRY.sideInsetRatio) * GEOMETRY.wrapSafety;
const FONT_SHARE = GEOMETRY.fontWidthRatio;
const LIMIT = limitUnits(1920 * TEXT_SHARE, 1920 * FONT_SHARE);

const wordsOf = (text) => text.split(/\s+/).filter(Boolean);

// The module is handed these by a real layout (the browser's, the burn's
// measurer); a test has only the table to wrap by.
function greedyStarts(words, limit) {
  const starts = [0];
  let used = 0;
  words.forEach((word, i) => {
    const width = textWidth(word);
    if (i > 0 && used + ADVANCES.space + width > limit) { starts.push(i); used = width; }
    else used += (i > 0 ? ADVANCES.space : 0) + width;
  });
  return starts;
}

function linesOf(words, starts) {
  return starts.map((start, k) => words.slice(start, k + 1 < starts.length ? starts[k + 1] : words.length).join(' '));
}

function set(text, limit) {
  const words = wordsOf(text);
  const greedy = greedyStarts(words, limit || LIMIT);
  return { words, greedy: linesOf(words, greedy), lines: linesOf(words, balanceStarts(words, greedy, limit || LIMIT)) };
}

describe('widths come from the face’s advance table', () => {
  it('a line is as wide as its characters and the spaces between its words', () => {
    assert.strictEqual(textWidth('а'), ADVANCES.glyphs['а']);
    assert.strictEqual(textWidth('так'), ADVANCES.glyphs['т'] + ADVANCES.glyphs['а'] + ADVANCES.glyphs['к']);
    assert.strictEqual(textWidth('так так'), 2 * textWidth('так') + ADVANCES.space);
  });

  it('a character the face lacks has no width to give', () => {
    assert.ok(Number.isNaN(textWidth('ॐ')));
    assert.ok(Number.isNaN(textWidth('так ॐ')));
  });

  it('the default layout’s limit is the same whole number on every frame', () => {
    for (const width of [640, 720, 854, 1280, 1440, 1920]) {
      assert.strictEqual(limitUnits(width * TEXT_SHARE, width * FONT_SHARE), 21070, String(width));
    }
  });
});

describe('balanceStarts keeps the lines and moves the breaks', () => {
  it('one line stays one line', () => {
    assert.deepStrictEqual(set('Вона не знає.').lines, ['Вона не знає.']);
  });

  it('the lone last word gets company', () => {
    const r = set('ваш розум сам є творінням цих елементів, розумієте.');
    assert.deepStrictEqual(r.greedy, ['ваш розум сам є творінням цих елементів,', 'розумієте.']);
    assert.deepStrictEqual(r.lines, ['ваш розум сам є творінням', 'цих елементів, розумієте.']);
  });

  it('the number of lines, the words and their order never change', () => {
    const texts = [
      'А найсуттєвіше у вашому житті – ця Божественна Сила, яка виглядає дуже легкою.',
      'Дехто, можливо, їсть досить багато, Я цього не заперечую.',
      'Вони мали якісь дуже грубі стосунки з людьми,',
      'і',
      'Так.',
    ];
    for (const text of texts) {
      for (const limit of [LIMIT, Math.floor(LIMIT * 0.6), Math.floor(LIMIT * 0.4)]) {
        const r = set(text, limit);
        assert.strictEqual(r.lines.length, r.greedy.length, text + ' @' + limit);
        assert.strictEqual(r.lines.join(' '), r.words.join(' '));
      }
    }
  });

  it('no line is wider than the limit', () => {
    const texts = [
      'Звісно, Ніра – це також Моє ім’я, але воно означає чисту абсолютну радість.',
      'А найсуттєвіше у вашому житті – ця Божественна Сила, яка виглядає дуже легкою.',
    ];
    for (const text of texts) {
      for (const limit of [LIMIT, Math.floor(LIMIT * 0.7), Math.floor(LIMIT * 0.5)]) {
        for (const line of set(text, limit).lines) {
          assert.ok(wordsOf(line).length === 1 || textWidth(line) <= limit, line + ' @' + limit);
        }
      }
    }
  });

  it('a line may be as wide as the limit, not only as the widest line was', () => {
    const r = set('Звісно, Ніра – це також Моє ім’я, але воно означає чисту абсолютну радість.');
    assert.deepStrictEqual(r.greedy, ['Звісно, Ніра – це також Моє ім’я, але воно', 'означає чисту абсолютну радість.']);
    assert.deepStrictEqual(r.lines, ['Звісно, Ніра – це також Моє ім’я,', 'але воно означає чисту абсолютну радість.']);
    assert.ok(textWidth(r.lines[1]) > textWidth(r.greedy[0]));
  });

  it('three lines are evened out together', () => {
    const r = set('А найсуттєвіше у вашому житті – ця Божественна Сила, яка виглядає дуже легкою.');
    assert.deepStrictEqual(r.greedy,
      ['А найсуттєвіше у вашому житті – ця', 'Божественна Сила, яка виглядає дуже', 'легкою.']);
    assert.deepStrictEqual(r.lines,
      ['А найсуттєвіше у вашому житті –', 'ця Божественна Сила,', 'яка виглядає дуже легкою.']);
  });

  it('equally good breaks leave the shorter line on top', () => {
    const words = ['аааа', 'аа', 'аааа'];
    const limit = textWidth('аааа аа') + 10;
    assert.deepStrictEqual(greedyStarts(words, limit), [0, 2]);
    assert.deepStrictEqual(balanceStarts(words, [0, 2], limit), [0, 1]);
  });

  it('with nothing to choose, the layout is returned as it was', () => {
    assert.deepStrictEqual(balanceStarts(['Сахасрара', 'Пуджа'], [0, 1], LIMIT), [0, 1]);
    assert.deepStrictEqual(balanceStarts(['Сахасрара'], [0], LIMIT), [0]);
    assert.deepStrictEqual(balanceStarts([], [0], LIMIT), [0]);
  });

  it('hands back a new list, never the one it was given', () => {
    const starts = [0, 1];
    assert.notStrictEqual(balanceStarts(['Сахасрара', 'Пуджа'], starts, LIMIT), starts);
  });
});

describe('a break falls where the sentence allows', () => {
  it('a dash stays at the end of its line, never at the start of the next', () => {
    assert.deepStrictEqual(set('і вона приготована з любов’ю – це найвища з усіх їжа.').lines,
      ['і вона приготована з любов’ю –', 'це найвища з усіх їжа.']);
  });

  it('a line does not end on a preposition when a nearby break avoids it', () => {
    const r = set('Вони мали якісь дуже грубі стосунки з людьми,');
    assert.ok(!/ з$/.test(r.lines[0]), r.lines.join(' / '));
  });

  it('a break after a comma is preferred to a slightly more even one inside a clause', () => {
    assert.deepStrictEqual(set('Дехто, можливо, їсть досить багато, Я цього не заперечую.').lines,
      ['Дехто, можливо, їсть досить багато,', 'Я цього не заперечую.']);
  });

  it('a comma does not justify a single word on the last line', () => {
    assert.deepStrictEqual(set('ваш розум сам є творінням цих елементів, розумієте.').lines,
      ['ваш розум сам є творінням', 'цих елементів, розумієте.']);
  });

  it('a short opening clause may stand on its own line', () => {
    assert.deepStrictEqual(set('Але тепер, з цим благословенням Сахасрари,').lines,
      ['Але тепер,', 'з цим благословенням Сахасрари,']);
  });

  it('a clause that already ends its line keeps it', () => {
    assert.deepStrictEqual(set('Але якби Я була дуже звичайною людиною, Я б сказала: «О Боже.').lines,
      ['Але якби Я була дуже звичайною людиною,', 'Я б сказала: «О Боже.']);
  });

  it('a sentence that ends inside the cue ends its line, even if the next is short', () => {
    assert.deepStrictEqual(set('Ваша особистість проникла в цю людину. Вона не знає.').lines,
      ['Ваша особистість проникла в цю людину.', 'Вона не знає.']);
  });

  it('the title is not parted from the name', () => {
    const r = set('і тоді вони побачили, що це була сама Шрі Матаджі Нірмала Деві');
    assert.ok(!r.lines.some((line) => /Шрі$/.test(line)), r.lines.join(' / '));
  });

  it('the word lists are lower case and name each word once', () => {
    for (const list of [RULES.weakEnd, RULES.noStart]) {
      assert.deepStrictEqual(list, list.map((word) => word.toLowerCase()));
      assert.strictEqual(new Set(list).size, list.length);
    }
  });
});

describe('a cue is left as it is when the table cannot vouch for a better one', () => {
  // The table counts no kerning, so the layout can fit a line the table calls
  // a little too wide.
  const A = 'аааааа', B = 'аа', C = 'а', LONG = 'ааааааа';
  const limit = textWidth(A) + 1000;

  it('a layout over the limit by the table gives way to one that fits', () => {
    assert.ok(textWidth(A + ' ' + B) > limit);
    assert.deepStrictEqual(balanceStarts([A, B, C], [0, 2], limit), [0, 1]);
  });

  it('with no layout that fits, the lines stay where the layout put them', () => {
    assert.ok(textWidth(B + ' ' + LONG) > limit);
    assert.deepStrictEqual(balanceStarts([A, B, LONG], [0, 2], limit), [0, 2]);
  });

  it('a word wider than the line still has a line of its own', () => {
    const wide = 'а'.repeat(60);
    assert.ok(textWidth(wide) > LIMIT);
    const starts = balanceStarts(['так', wide, 'так', 'так'], [0, 1, 2], LIMIT);
    assert.strictEqual(starts.length, 3);
    assert.ok(starts.includes(1) && starts.includes(2), String(starts));
  });

  it('a character the face lacks is drawn from another font, at a width nobody here knows', () => {
    const words = wordsOf('ваш розум сам є творінням цих елементів, ॐ розумієте.');
    assert.deepStrictEqual(balanceStarts(words, [0, 8], LIMIT), [0, 8]);
  });

  it('without a limit there is nothing to hold a line to', () => {
    const words = wordsOf('ваш розум сам є творінням цих елементів, розумієте.');
    for (const limit of [0, -1, NaN, undefined, Infinity]) {
      assert.deepStrictEqual(balanceStarts(words, [0, 7], limit), [0, 7], String(limit));
    }
  });
});

describe('balanceLines takes the lines a wrap made and hands back as many', () => {
  it('moves the breaks of a wrapped cue', () => {
    assert.deepStrictEqual(
      balanceLines(['ваш розум сам є творінням цих елементів,', 'розумієте.'], LIMIT),
      ['ваш розум сам є творінням', 'цих елементів, розумієте.']);
  });

  it('leaves one line, and the empty cue, alone', () => {
    assert.deepStrictEqual(balanceLines(['Вона не знає.'], LIMIT), ['Вона не знає.']);
    assert.deepStrictEqual(balanceLines([''], LIMIT), ['']);
  });
});

describe('run under node, the module answers for the burn', () => {
  const job = {
    textWidth: 1920 * TEXT_SHARE,
    fontPx: 1920 * FONT_SHARE,
    cues: [
      ['ваш розум сам є творінням цих елементів,', 'розумієте.'],
      ['Вона не знає.'],
      [''],
      ['А найсуттєвіше у вашому житті – ця', 'Божественна Сила, яка виглядає дуже', 'легкою.'],
    ],
  };

  it('cues in on stdin, the same cues set even on stdout', () => {
    const done = spawnSync('node', [MODULE], { input: JSON.stringify(job), encoding: 'utf8' });
    assert.strictEqual(done.status, 0, done.stderr);
    assert.deepStrictEqual(JSON.parse(done.stdout), job.cues.map((lines) => balanceLines(lines, LIMIT)));
    assert.deepStrictEqual(JSON.parse(done.stdout)[0], ['ваш розум сам є творінням', 'цих елементів, розумієте.']);
  });

  it('input it cannot read is an error, not an empty answer', () => {
    const done = spawnSync('node', [MODULE], { input: 'not json', encoding: 'utf8' });
    assert.notStrictEqual(done.status, 0);
    assert.strictEqual(done.stdout, '');
  });
});

const isBreak = (node) => node.className === 'fs-break';

// A browser's layout of a cue: its own wrap, `lineOfWord`, until breaks are
// set, and at those breaks from then on. `wrapsAgain` is a word that finds no
// room on its set line and takes the next one.
function laidOut(text, lineOfWord, box, { rowsOfWord = () => 1, wrapsAgain = null } = {}) {
  const doc = { createElement: (tag) => ({ tag, className: '', appendChild(node) { this.firstChild = node; } }) };
  const line = {
    className: 'fs-text',
    childNodes: [],
    get children() { return this.childNodes.filter((n) => n.tag); },
    replaceChild(node, old) { this.childNodes[this.childNodes.indexOf(old)] = node; return old; },
  };
  const rowOf = (word, i) => {
    if (!line.childNodes.some(isBreak)) return lineOfWord[i];
    let row = 0;
    let tallest = 1;
    for (const node of line.childNodes) {
      if (isBreak(node) || node.textContent === wrapsAgain) { row += tallest; tallest = 1; }
      if (node === word) return row;
      if (node.className === 'fs-word') tallest = Math.max(tallest, rowsOfWord(node.textContent));
    }
  };
  wordsOf(text).forEach((word, i) => {
    if (i) line.childNodes.push({ text: ' ' });
    const node = {
      tag: 'span', className: 'fs-word', textContent: word,
      get previousSibling() { return line.childNodes[line.childNodes.indexOf(node) - 1]; },
    };
    node.getBoundingClientRect = () => ({ top: 100 + rowOf(node, i) * 50, height: 50 * rowsOfWord(word) });
    line.childNodes.push(node);
  });
  const el = {
    firstElementChild: line,
    getBoundingClientRect: () => ({ width: box.width }),
    ownerDocument: doc,
  };
  doc.defaultView = {
    getComputedStyle: (node) => {
      assert.strictEqual(node, el);
      return { fontSize: box.fontPx + 'px', paddingLeft: box.pad + 'px', paddingRight: box.pad + 'px',
               borderLeftWidth: '0px', borderRightWidth: '0px' };
    },
  };
  return { el, line };
}

function shown(line) {
  const lines = [[]];
  let text = '';
  for (const node of line.childNodes) {
    if (isBreak(node)) { lines.push([]); text += node.firstChild.text; }
    else if (node.tag) { lines[lines.length - 1].push(node.textContent); text += node.textContent; }
    else text += node.text;
  }
  return { lines: lines.map((words) => words.join(' ')), text };
}

describe('balanceSubtitle sets the breaks of a subtitle the browser has laid out', () => {
  const TEXT = 'ваш розум сам є творінням цих елементів, розумієте.';
  const FRAME = 1000;
  const BOX = { width: FRAME, pad: FRAME * (1 - TEXT_SHARE) / 2, fontPx: FRAME * FONT_SHARE };
  const boxOf = (share) => ({ width: BOX.width * share, pad: BOX.pad * share, fontPx: BOX.fontPx });

  it('reads the lines and their limit off the layout and moves the breaks', () => {
    const { el, line } = laidOut(TEXT, [0, 0, 0, 0, 0, 0, 0, 1], BOX);
    assert.strictEqual(limitUnits(BOX.width - 2 * BOX.pad, BOX.fontPx), LIMIT);
    assert.strictEqual(balanceSubtitle(el), true);
    assert.deepStrictEqual(shown(line).lines, ['ваш розум сам є творінням', 'цих елементів, розумієте.']);
  });

  it('keeps the text the cue has: a break goes in around the space, not in place of it', () => {
    const { el, line } = laidOut(TEXT, [0, 0, 0, 0, 0, 0, 0, 1], BOX);
    balanceSubtitle(el);
    assert.strictEqual(shown(line).text, TEXT);
  });

  it('gives the cue back to the browser where a set line finds no room, in letters wider than the table counts', () => {
    const { el, line } = laidOut(TEXT, [0, 0, 0, 0, 0, 0, 0, 1], BOX, { wrapsAgain: 'творінням' });
    const before = line.childNodes.slice();
    assert.strictEqual(balanceSubtitle(el), false);
    assert.deepStrictEqual(line.childNodes, before);
  });

  it('leaves a subtitle that is already even untouched', () => {
    const { el, line } = laidOut(TEXT, [0, 0, 0, 0, 0, 1, 1, 1], BOX);
    const before = line.childNodes.slice();
    assert.strictEqual(balanceSubtitle(el), false);
    assert.deepStrictEqual(line.childNodes, before);
  });

  it('leaves one line, and an empty block, alone', () => {
    const one = laidOut('Вона не знає.', [0, 0, 0], BOX);
    assert.strictEqual(balanceSubtitle(one.el), false);
    assert.strictEqual(shown(one.line).lines.length, 1);
    assert.strictEqual(balanceSubtitle({ firstElementChild: null }), false);
  });

  it('counts a line for a word that breaks inside itself, several rows tall, wherever it stands', () => {
    const wide = 'Сахаджа-йоґа-Шрі-Матаджі-Нірмала-Деві-Сахаджа-йоґа';
    assert.ok(textWidth(wide) > LIMIT);
    const { el, line } = laidOut(`Так, ${wide} ${TEXT}`, [0, 1, 3, 3, 3, 3, 3, 3, 3, 4], BOX,
      { rowsOfWord: (word) => (word === wide ? 2 : 1) });
    assert.strictEqual(balanceSubtitle(el), true);
    assert.deepStrictEqual(shown(line).lines, ['Так,', wide, 'ваш розум сам є творінням', 'цих елементів, розумієте.']);
  });

  it('a narrower box holds its lines to its own limit', () => {
    const narrow = boxOf(0.6);
    const limit = limitUnits(narrow.width - 2 * narrow.pad, narrow.fontPx);
    const words = wordsOf(TEXT);
    const greedy = greedyStarts(words, limit);
    assert.strictEqual(greedy.length, 3);
    const lineOfWord = words.map((_, i) => greedy.filter((s) => s <= i).length - 1);
    const { el, line } = laidOut(TEXT, lineOfWord, narrow);
    balanceSubtitle(el);
    const lines = shown(line).lines;
    assert.strictEqual(lines.length, greedy.length);
    assert.deepStrictEqual(lines, linesOf(words, balanceStarts(words, greedy, limit)));
    for (const text of lines) assert.ok(textWidth(text) <= limit, text);
  });
});
