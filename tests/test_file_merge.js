// What somebody has changed in a corrected file by a commit of their own, put into the file a page makes
// (site/js/file_merge.js).
const { describe, it } = require('node:test');
const assert = require('node:assert');
const { mergeByHand } = require('../site/js/file_merge');
const { applyEditsToSrt } = require('../site/js/preview_state');

const block = (startMs, text, endMs = startMs + 900) => ({ startMs, endMs, text });
const srt = (...blocks) => applyEditsToSrt(blocks, {});
const ONE = block(1000, 'Один'), TWO = block(2000, 'Два'), THREE = block(3000, 'Три');
const mergedSrt = (...versions) => mergeByHand('srt', ...versions.map((blocks) => srt(...blocks)));

describe('a change made by hand in subtitles', () => {
  const byHand = block(2000, 'Два.');

  it('stays beside a correction of another block', () => {
    const corrected = block(3000, 'Три!');
    assert.strictEqual(mergedSrt([ONE, TWO, THREE], [ONE, TWO, corrected], [ONE, byHand, THREE]), srt(ONE, byHand, corrected));
  });

  it('stays in a block corrected before it', () => {
    const corrected = block(2000, 'Двоє'), repaired = block(2000, 'Двоє.');
    assert.strictEqual(mergedSrt([ONE, corrected, THREE], [ONE, corrected, THREE], [ONE, repaired, THREE]), srt(ONE, repaired, THREE));
  });

  it('gives way to a correction of the same block made after it', () => {
    const corrected = block(2000, 'Двоє');
    assert.strictEqual(mergedSrt([ONE, TWO, THREE], [ONE, corrected, THREE], [ONE, byHand, THREE]), srt(ONE, corrected, THREE));
  });

  it('of the time stays where the text is corrected', () => {
    const corrected = block(2000, 'Двоє'), later = block(2100, 'Два', 2950);
    assert.strictEqual(mergedSrt([ONE, TWO, THREE], [ONE, corrected, THREE], [ONE, later, THREE]), srt(ONE, block(2100, 'Двоє', 2950), THREE));
  });

  it('of several blocks in a row gives way in the one that is corrected, and there only', () => {
    const corrected = block(2000, 'Двоє'), [one, two, three] = [ONE, TWO, THREE].map((b) => block(b.startMs + 50, b.text + '.', b.endMs + 50));
    assert.strictEqual(mergedSrt([ONE, TWO, THREE], [ONE, corrected, THREE], [one, two, three]), srt(one, { ...two, text: 'Двоє' }, three));
  });

  const inARow = (...texts) => texts.map((text, i) => block(1000 * (i + 1), text));
  for (const [what, second] of [['a long one', 'Це другий з усіх'], ['one of two words', 'Другий тут']]) {
    it('of all the times takes a correction along with its text, though each has the time of its neighbour now: ' + what, () => {
      const before = ['Це перший з усіх', second, 'А це вже третій'], corrected = before.with(1, second + '!');
      for (const [from, to] of [[[], ['Вступ']], [['Вступ'], []]]) {
        assert.strictEqual(mergedSrt(inARow(...from, ...before), inARow(...from, ...corrected), inARow(...to, ...before)), srt(...inARow(...to, ...corrected)));
      }
    });
  }

  it('of all the texts gives way in the block that is corrected, though its neighbour has got a text that another had', () => {
    assert.strictEqual(mergedSrt(inARow('Так', 'Добре', 'Ні'), inARow('Так', 'Добре!', 'Ні'), inARow('Гаразд', 'Так', 'Ось')), srt(...inARow('Гаразд', 'Добре!', 'Ось')));
  });

  for (const [where, corrected] of [['before', block(2000, 'Двоє')], ['after', block(3000, 'Три!')], ['far from', block(1000, 'Раз')]]) {
    const made = [ONE, TWO, THREE].map((b) => (b.startMs === corrected.startMs ? corrected : b));

    it('keeps the block it adds, numbered in its place, with a correction ' + where + ' it', () => {
      const added = block(2920, 'І', 2980);
      assert.strictEqual(mergedSrt([ONE, TWO, THREE], made, [ONE, TWO, added, THREE]), srt(made[0], made[1], added, made[2]));
    });
  }

  it('keeps out the block it takes away, with a correction next to it', () => {
    const corrected = block(3000, 'Три!');
    assert.strictEqual(mergedSrt([ONE, TWO, THREE], [ONE, TWO, corrected], [ONE, THREE]), srt(ONE, corrected));
  });

  it('keeps out the rest of what it takes away, with a correction in the middle of it', () => {
    const FOUR = block(4000, 'Чотири'), corrected = block(3000, 'Три!');
    assert.strictEqual(mergedSrt([ONE, TWO, THREE, FOUR], [ONE, TWO, corrected, FOUR], [ONE]), srt(ONE, corrected));
  });

  const written = srt(TWO), time = written.split('\n')[1];
  for (const [mistake, asWritten, kept] of [
    ['a mistake in its time', written.replace('02,000', '02.000'), written.replace('02,000', '02.000')],
    ['no number', written.replace('1\n', ''), written],
    ['an empty line in its text', written.replace('Два', 'Два\n\nі ще'), written.replace('Два', 'Два\n\nі ще')],
    ['no text', '1\n' + time + '\n\n', '1\n' + time + '\n\n\n'],
    ['an arrow in its text', written.replace('Два', 'Два --> три'), written.replace('Два', 'Два --> три')],
    ['the line ends of Windows', written.replace('Два', 'Двоє').replace(/\n/g, '\r\n'), written.replace('Два', 'Двоє')],
  ]) {
    it('keeps a block written with ' + mistake, () => {
      const corrected = block(3000, 'Три!');
      assert.strictEqual(mergeByHand('srt', srt(ONE, TWO, THREE), srt(ONE, TWO, corrected), srt(ONE) + asWritten + srt(THREE)),
        srt(ONE) + kept.replace('1\n', '2\n') + srt(corrected).replace('1\n', '3\n'));
    });
  }

  it('keeps a text that is a number, with the number of the block after it left out', () => {
    const added = block(1950, '108', 1990), corrected = block(3000, 'Три!');
    assert.strictEqual(mergeByHand('srt', srt(ONE, TWO, THREE), srt(ONE, TWO, corrected), srt(ONE, added) + written.replace('1\n', '') + srt(THREE)),
      srt(ONE, added, TWO, corrected));
  });

  it('is not made twice where the page has it already', () => {
    const added = block(2920, 'І', 2980), corrected = block(2000, 'Двоє');
    assert.strictEqual(mergedSrt([ONE, TWO, THREE], [ONE, corrected, added, THREE], [ONE, TWO, added, THREE]), srt(ONE, corrected, added, THREE));
  });
});

it('whichever blocks are changed by hand and whichever are corrected, each is as the last of the two left it', () => {
  let state = 1;
  const random = () => { state = (state * 48271) % 0x7fffffff; return state / 0x7fffffff; };
  for (let round = 0; round < 300; round++) {
    const before = [], made = [], after = [], expected = [];
    let isBack = false;
    for (let i = 0; i < 24; i++) {
      const b = block(1000 * (i + 1), 'Блок ' + i), isCorrected = random() < 0.3;
      const own = isCorrected ? { ...b, text: 'Правка ' + i } : b;
      const later = { startMs: b.startMs + 50, endMs: b.endMs + 50 }, added = block(b.startMs + 950, 'Новий ' + i, b.startMs + 990);
      const [byHand, both] = [
        [[b], [own]],
        [[{ ...b, text: 'Ремонт ' + i }], [isCorrected ? own : { ...b, text: 'Ремонт ' + i }]],
        [[{ ...b, ...later }], [{ ...own, ...later }]],
        [[b, added], [own, added]],
        [[], isCorrected ? [own] : []],
      ][i % 2 ? 0 : Math.floor(5 * random())];
      before.push(b);
      made.push(own);
      after.push(...byHand);
      expected.push(...both);
      isBack = isBack || both.length > byHand.length;
    }
    assert.strictEqual(mergedSrt(before, made, after), srt(...expected), 'round ' + round);
    // Taken out again, it leaves what the page had made: unless a correction has brought back a block it takes away.
    if (!isBack) assert.strictEqual(mergedSrt(after, expected, before), srt(...made), 'round ' + round);
  }
});

describe('a change made by hand in a transcript', () => {
  const HEAD = 'Date: 1 January 2001\nTitle: Talk\n\n';
  const merged = (...versions) => mergeByHand('transcript', ...versions.map((text) => HEAD + text + '\n'));

  it('stays in the paragraph another sentence of which is corrected', () => {
    assert.strictEqual(
      merged('Він питає: «Де?» Друге речення. Третє.\n\nДалі.', 'Він питає: «Де?» Друге, речення. Третє.\n\nДалі.', 'Він запитує: «Де?» Друге речення. Третє!\n\nДалі.'),
      HEAD + 'Він запитує: «Де?» Друге, речення. Третє!\n\nДалі.\n');
  });

  it('gives way in the sentence that is corrected, and there only', () => {
    assert.strictEqual(
      merged('Перше речення. Друге речення. Третє.', 'Інше речення. Друге речення. Третє.', 'Перше, речення. Друге, речення. Третє.'),
      HEAD + 'Інше речення. Друге, речення. Третє.\n');
  });

  it('gives way in the whole of a sentence with a full stop inside', () => {
    assert.strictEqual(merged('Йому 3.5 роки. Далі.', 'Їй 3.5 роки. Далі.', 'Йому 3.5 років. Далі!'), HEAD + 'Їй 3.5 роки. Далі!\n');
  });

  it('keeps the sentences it adds on both sides of the one that is corrected', () => {
    assert.strictEqual(merged('Один. Два. Три.', 'Один. Двоє. Три.', 'Один. Півтора. Два. Два з половиною. Три.'),
      HEAD + 'Один. Півтора. Двоє. Два з половиною. Три.\n');
  });

  for (const [what, corrected, byHand, both] of [
    ['a remark after the sentence that is corrected', 'Один. Двоє.', 'Один. Два. [сміх]', 'Один. Двоє. [сміх]'],
    ['a sentence put in before the first one, which is corrected', 'Раз. Два.', 'Нуль. Один. Два.', 'Нуль. Раз. Два.'],
    ['a sentence taken away after the one that is corrected', 'Раз. Два.', 'Один.', 'Раз.'],
    ['a paragraph split after the sentence that is corrected', 'Раз. Два.', 'Один.\n\nДва.', 'Раз.\n\nДва.'],
    ['a paragraph split between two sentences that are both corrected', 'Раз. Двоє.', 'Один.\n\nДва.', 'Раз.\n\nДвоє.'],
    ['two paragraphs joined after the sentence that is corrected', 'Один. Двоє.', 'Один. Два. Три.', 'Один. Двоє. Три.'],
  ]) {
    it('keeps ' + what, () => {
      const next = byHand.endsWith('Три.') ? '' : '\n\nТри.', [before, made, after, all] = ['Один. Два.\n\nТри.', corrected + '\n\nТри.', byHand + next, both + next];
      assert.strictEqual(merged(before, made, after), HEAD + all + '\n');
      assert.strictEqual(merged(after, all, before), HEAD + made + '\n', 'and taken out again');
    });
  }

  for (const [what, one, other, both] of [
    ['a sentence corrected between one put in and one taken away', 'Один. Двоє. Три. Чотири.', 'Один. Нове. Два. Чотири.', 'Один. Нове. Двоє. Чотири.'],
    ['two sentences joined after one taken away', 'Два. Три. Чотири.', 'Один. Два, три. Чотири.', 'Два, три. Чотири.'],
  ]) {
    it('is found with as many spaces the same elsewhere: ' + what, () => {
      for (const [corrected, byHand] of [[one, other], [other, one]]) {
        assert.strictEqual(merged('Один. Два. Три. Чотири.', corrected, byHand), HEAD + both + '\n');
      }
    });
  }

  it('keeps paragraphs joined, split and taken away', () => {
    const before = 'Один.\n\nДва.\n\nТри.\n\nЧотири. Пʼять.\n\nШість.\n\nСім.';
    const byHand = 'Один. Два.\n\nЧотири.\n\nПʼять.\n\nШість.\n\nСім.';
    assert.strictEqual(merged(before, before.replace('Шість', '6'), byHand), HEAD + byHand.replace('Шість', '6') + '\n');
  });

  it('brings back no more of what it takes away than the sentence that is corrected', () => {
    assert.strictEqual(merged('Один.\n\nДва. Три. Чотири.\n\nПʼять.', 'Один.\n\nДва. Три! Чотири.\n\nПʼять.', 'Один.\n\nПʼять.'),
      HEAD + 'Один. Три!\n\nПʼять.\n');
  });

  it('is the whole of it where nothing is corrected, and nothing where nothing is changed by hand', () => {
    let state = 1;
    const random = (n) => { state = (state * 48271) % 0x7fffffff; return state % n; };
    const text = () => Array.from({ length: random(9) }, () => ['Один.', 'Два?', 'Три', ' ', '\n', '\n\n', '…', ''][random(8)]).join('');
    for (let round = 0; round < 20000; round++) {
      const before = text(), other = text(), rounds = JSON.stringify([before, other]);
      assert.strictEqual(mergeByHand('transcript', before, before, other), other, rounds);
      assert.strictEqual(mergeByHand('transcript', before, other, before), other, rounds);
    }
  });

  it('stays in the header', () => {
    const text = HEAD + 'Один. Два.\n';
    assert.strictEqual(mergeByHand('transcript', text, text.replace('Два', '2'), text.replace('Title: Talk', 'Title: A Talk')),
      text.replace('Два', '2').replace('Title: Talk', 'Title: A Talk'));
  });
});
