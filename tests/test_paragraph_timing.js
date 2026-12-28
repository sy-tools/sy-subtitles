// Transcript-mode video sync — which stretch of the video each transcript
// paragraph is spoken in (site/js/paragraph_timing.js).
//
// The transcript holds more than the subtitles do: a title line, remarks, the
// puja that follows a talk, the parts of a talk another video carries. A
// paragraph like that has no time, and saying so must cost its neighbours
// nothing.

const { describe, it } = require('node:test');
const assert = require('node:assert');

const { parseSRT } = require('../site/js/preview_srt_parser');
const {
  matchParagraphsToSrt, placeSubtitles, voiceAt, heardWords, wordStartMs,
} = require('../site/js/paragraph_timing');

function srtOfTenSecondBlocks(texts) {
  const tc = (s) => '00:' + String(Math.floor(s / 60)).padStart(2, '0') + ':' +
    String(s % 60).padStart(2, '0') + ',000';
  return texts.map((text, i) =>
    (i + 1) + '\n' + tc(i * 10) + ' --> ' + tc(i * 10 + 10) + '\n' + text + '\n').join('\n');
}

function match(paragraphs, blockTexts) {
  return matchParagraphsToSrt(paragraphs, parseSRT(srtOfTenSecondBlocks(blockTexts)));
}

function spanOfBlocks(first, last) {
  return { startMs: (first - 1) * 10000, endMs: (last === undefined ? first : last) * 10000 };
}

const TALK = [
  'This is the first block.',
  'Second block continues here.',
  'Third block, final line.',
  'Fourth block says something new.',
  'Fifth block wraps the talk.',
];

describe('matchParagraphsToSrt', () => {
  it('maps each paragraph to the blocks that spell it', () => {
    const out = match([
      'This is the first block.',
      'Second block continues here. Third block, final line.',
      'Fourth block says something new. Fifth block wraps the talk.',
    ], TALK);
    assert.deepStrictEqual(out, [spanOfBlocks(1), spanOfBlocks(2, 3), spanOfBlocks(4, 5)]);
  });

  it('ignores case and punctuation', () => {
    assert.deepStrictEqual(match(['THIS is; the, FIRST block!'], TALK), [spanOfBlocks(1)]);
  });

  it('gives an empty paragraph no time', () => {
    const out = match(['', '   ', 'This is the first block.'], TALK);
    assert.deepStrictEqual(out, [null, null, spanOfBlocks(1)]);
  });

  it('gives a paragraph the subtitles do not carry no time, and the next one its own', () => {
    const out = match([
      'This paragraph has nothing in common with the subtitles at all.',
      'Second block continues here.',
    ], TALK);
    assert.deepStrictEqual(out, [null, spanOfBlocks(2)]);
  });

  it('maps a repeated phrase to its own occurrence, in order', () => {
    const out = match(
      ['Shared phrase here.', 'Shared phrase here.'],
      ['Shared phrase here.', 'Different content.', 'Shared phrase here.']);
    assert.deepStrictEqual(out, [spanOfBlocks(1), spanOfBlocks(3)]);
  });

  it('keeps the anchor of a paragraph whose tail was edited', () => {
    const out = match(['This is the first block but with an extra tail added locally.'], TALK);
    assert.strictEqual(out[0].startMs, 0);
  });
});

describe('matchParagraphsToSrt — text the subtitles do not carry', () => {
  const SPOKEN = [
    'Today we have gathered here to do the Sahasrara Puja.',
    'The word means one thousand.',
    'And there are one thousand petals in our brain.',
    'So this is what our awareness has to become.',
    'Awareness has to become Paramchaitanya.',
    'May God bless you all.',
  ];
  const TITLE = 'Sahasrara Puja, “Our Awareness has to become Paramchaitanya”, ' +
    'Cabella Ligure (Italy), 9 May 1999.';

  it('does not let a title line swallow the talk', () => {
    const out = match([
      TITLE,
      'Today we have gathered here to do the Sahasrara Puja.',
      'The word means one thousand. And there are one thousand petals in our brain.',
      'So this is what our awareness has to become. Awareness has to become Paramchaitanya.',
      'May God bless you all.',
    ], SPOKEN);
    assert.deepStrictEqual(out, [null, spanOfBlocks(1), spanOfBlocks(2, 3), spanOfBlocks(4, 5), spanOfBlocks(6)]);
  });

  it('does not anchor a short title to the place the talk later says the same words', () => {
    const out = match([
      'Sahasrara Puja',
      'Today we have gathered here to do the worship.',
      'The word means one thousand.',
      'This is the Sahasrara Puja day.',
    ], [
      'Today we have gathered here to do the worship.',
      'The word means one thousand.',
      'This is the Sahasrara Puja day.',
    ]);
    assert.deepStrictEqual(out, [null, spanOfBlocks(1), spanOfBlocks(2), spanOfBlocks(3)]);
  });

  it('leaves what follows the talk without a time', () => {
    const out = match([
      'So this is what our awareness has to become. Awareness has to become Paramchaitanya.',
      'May God bless you all.',
      '(Puja starts)',
      'Yogi: All the children from five to ten years.',
      'Shri Mataji: May God bless you all.',
    ], SPOKEN.slice(3));
    assert.deepStrictEqual(out, [spanOfBlocks(1, 2), spanOfBlocks(3), null, null, null]);
  });

  it('times only the part of the transcript a video carries', () => {
    const out = match([
      'Today we have gathered here to do the Sahasrara Puja.',
      'The word means one thousand. And there are one thousand petals in our brain.',
      'So this is what our awareness has to become.',
      'Awareness has to become Paramchaitanya. May God bless you all.',
    ], SPOKEN.slice(1, 4));
    assert.deepStrictEqual(out, [null, spanOfBlocks(1, 2), spanOfBlocks(3), null]);
  });

  it('steps over a remark the subtitles leave out', () => {
    const out = match([
      'The word means one thousand. (Laughter) And there are one thousand petals in our brain.',
    ], SPOKEN.slice(1, 3));
    assert.deepStrictEqual(out, [spanOfBlocks(1, 2)]);
  });
});

describe('matchParagraphsToSrt — short and repeated subtitles', () => {
  it('places a short repeated subtitle by the one it follows', () => {
    const out = match([
      'Yes. It is so in every one of us.',
      'It works in a very simple manner. Yes.',
      'Yes. That is the point I wanted to make.',
    ], [
      'Yes.', 'It is so in every one of us.',
      'It works in a very simple manner.', 'Yes.',
      'Yes.', 'That is the point I wanted to make.',
    ]);
    assert.deepStrictEqual(out, [spanOfBlocks(1, 2), spanOfBlocks(3, 4), spanOfBlocks(5, 6)]);
  });

  it('places a short repeated subtitle by the one it precedes', () => {
    const out = match([
      'Shri Ganesha Puja, Geneva.',
      'Yes. It is so in every one of us.',
      'It works in a very simple manner. Yes.',
    ], [
      'Yes.', 'It is so in every one of us.',
      'It works in a very simple manner.', 'Yes.',
    ]);
    assert.deepStrictEqual(out, [null, spanOfBlocks(1, 2), spanOfBlocks(3, 4)]);
  });

  it('does not pin a video that starts mid-transcript to the transcript\'s first words', () => {
    const out = match(
      ['Yes, the first tape began with something else.', 'Yes. It is so in every one of us.'],
      ['Yes.', 'It is so in every one of us.']);
    assert.deepStrictEqual(out, [null, spanOfBlocks(1, 2)]);
  });

  it('never matches inside a word', () => {
    const out = match(
      ['Artists are the ones who know.', 'Art. It belongs to the Spirit.'],
      ['Artists are the ones who know.', 'Art.', 'It belongs to the Spirit.']);
    assert.deepStrictEqual(out, [spanOfBlocks(1), spanOfBlocks(2, 3)]);
  });
});

describe('matchParagraphsToSrt — subtitles that differ from the transcript', () => {
  it('keeps a paragraph anchored by the subtitles that still match', () => {
    const out = match([
      'This is the first block. Second block continues here. Third block, final line.',
      'Fourth block says something new. Fifth block wraps the talk.',
    ], [
      'This is the first block.',
      'Second block was reworded here.',
      'Third block, final line.',
      'Fourth block says something new.',
      'Fifth block wraps the talk.',
    ]);
    assert.deepStrictEqual(out, [spanOfBlocks(1, 3), spanOfBlocks(4, 5)]);
  });

  it('times a paragraph from a reworded subtitle at its edge', () => {
    const out = match([
      'This is the first block.',
      'Second block continues here. Third block, final line.',
      'Fourth block says something new.',
    ], [
      'This is the first block.',
      'Second block continues over here.',
      'Third block, final line.',
      'Fourth block says something new.',
    ]);
    assert.deepStrictEqual(out, [spanOfBlocks(1), spanOfBlocks(2, 3), spanOfBlocks(4)]);
  });

  it('gives a subtitle with a left-out remark in its middle to both paragraphs it joins', () => {
    const out = match([
      'You would be in some pub by now! (Laughter)',
      'All right.',
      'Now we come to the point.',
    ], [
      'You would be in some pub by now! All right.',
      'Now we come to the point.',
    ]);
    assert.deepStrictEqual(out, [spanOfBlocks(1), spanOfBlocks(1), spanOfBlocks(2)]);
  });

  it('gives a remark on a line of its own, inside one subtitle, no time', () => {
    const paragraphs = [
      'You would be in some pub by now!',
      '(A break in the tape)',
      'All right.',
      'Now we come to the point.',
    ];
    const blocks = ['You would be in some pub by now! All right.', 'Now we come to the point.'];
    assert.deepStrictEqual(match(paragraphs, blocks), [spanOfBlocks(1), null, spanOfBlocks(1), spanOfBlocks(2)]);
    assert.deepStrictEqual(marked(paragraphs, blocks)[0], ['0: You would be in some pub by now!', '2: All right.']);
  });

  it('gives a subtitle found nowhere near its neighbours to no paragraph', () => {
    const out = match([
      'This is the first block.',
      'Second block continues here.',
    ], [
      'This is the first block.',
      'Applause, and music for a while.',
      'Second block continues here.',
    ]);
    assert.deepStrictEqual(out, [spanOfBlocks(1), spanOfBlocks(3)]);
  });

  it('gives subtitles the transcript does not hold to no paragraph, whatever words they share', () => {
    const out = match([
      'This is the first block.',
      'Second block continues here.',
      'And so it is for all of you here.',
      'It is the way it has to be done.',
    ], [
      'This is the first block.',
      'Second block continues here.',
      'Bring it here.',
      'So it has to be.',
      'More of you, the girls.',
    ]);
    assert.deepStrictEqual(out, [spanOfBlocks(1), spanOfBlocks(2), null, null]);
  });

  it('does not stretch a paragraph to a stray subtitle that quotes it out of order', () => {
    const out = match([
      'This is the first block. Third block, final line.',
      'Fourth block says something new.',
      'Fifth block wraps the talk.',
    ], [
      'This is the first block.',
      'Fifth block wraps the talk.',
      'Third block, final line.',
      'Fourth block says something new.',
      'Fifth block wraps the talk.',
    ]);
    assert.deepStrictEqual(out, [spanOfBlocks(1, 3), spanOfBlocks(4), spanOfBlocks(5)]);
  });

  it('gives a subtitle that spans two paragraphs to both', () => {
    const out = match(
      ['This is the first block. Second block', 'continues here. Third block, final line.'],
      TALK.slice(0, 3));
    assert.deepStrictEqual(out, [spanOfBlocks(1, 2), spanOfBlocks(2, 3)]);
  });

  it('returns one entry per paragraph when there are no subtitles', () => {
    assert.deepStrictEqual(matchParagraphsToSrt(['One.', 'Two.'], []), [null, null]);
  });
});

// What each block's mark covers, paragraph by paragraph: the text itself, so a
// test reads as the screen does.
function marked(paragraphs, blockTexts) {
  return placeSubtitles(paragraphs, parseSRT(srtOfTenSecondBlocks(blockTexts))).map((spans) =>
    spans.map((span) => span.para + ': ' + paragraphs[span.para].slice(span.from, span.to)));
}

describe('placeSubtitles — where in the text a subtitle is said', () => {
  it('gives each block the words it is, with the punctuation that touches them', () => {
    assert.deepStrictEqual(
      marked(
        ['«Отже, – сказав Він, – любов’ю!» Це (так) і є…'],
        ['«Отже, – сказав Він, – любов’ю!»', 'Це (так) і є…']),
      [['0: «Отже, – сказав Він, – любов’ю!»'], ['0: Це (так) і є…']]);
  });

  it('answers in characters of the text as it is written, whatever the subtitles\' own case and marks', () => {
    assert.deepStrictEqual(
      marked(['Це  За́мок   Шрі  Ґанеші , а не наш.'], ['це за́мок — шрі ґанеші', 'а НЕ наш']),
      [['0: Це  За́мок   Шрі  Ґанеші'], ['0: а не наш.']]);
  });

  it('does not take in the word a dash joins to the first one', () => {
    assert.deepStrictEqual(
      marked(['It is a state—you become it.'], ['It is a state', 'you become it.']),
      [['0: It is a state—'], ['0: —you become it.']]);
  });

  it('follows a block over the paragraphs it runs through', () => {
    assert.deepStrictEqual(
      marked(['This is the first block. Second block', 'continues here. Third block, final line.'], TALK.slice(0, 3)),
      [['0: This is the first block.'], ['0: Second block', '1: continues here.'], ['1: Third block, final line.']]);
  });

  it('gives a repeated block its own occurrence', () => {
    assert.deepStrictEqual(
      placeSubtitles(['Yes. It is so in every one of us. Yes.'], parseSRT(srtOfTenSecondBlocks(
        ['Yes.', 'It is so in every one of us.', 'Yes.']))),
      [[{ para: 0, from: 0, to: 4 }], [{ para: 0, from: 5, to: 33 }], [{ para: 0, from: 34, to: 38 }]]);
  });

  it('gives a reworded block what is left of it, from its first word to its last', () => {
    assert.deepStrictEqual(
      marked(
        ['This is the first block. Second block now continues over here. Third block, final line.'],
        ['This is the first block.', 'Second block continues here.', 'Third block, final line.']),
      [['0: This is the first block.'], ['0: Second block now continues over here.'], ['0: Third block, final line.']]);
  });

  it('gives a block that shares one word with the text no place, however much its neighbour shares', () => {
    assert.deepStrictEqual(
      marked(
        ['This is the first block. Second block now continues over here today. Third block, final line.'],
        ['This is the first block.', 'Second block continues over here.', 'And today some music plays.', 'Third block, final line.']),
      [['0: This is the first block.'], ['0: Second block now continues over here'], [], ['0: Third block, final line.']]);
  });

  it('gives a block the text does not hold no place, and its neighbours theirs', () => {
    assert.deepStrictEqual(
      marked(['This is the first block. Second block continues here.'],
        ['This is the first block.', 'Applause, and music for a while.', 'Second block continues here.']),
      [['0: This is the first block.'], [], ['0: Second block continues here.']]);
  });

  it('answers for no text and for no subtitles', () => {
    assert.deepStrictEqual(marked(['', '  '], ['This is the first block.']), [[]]);
    assert.deepStrictEqual(placeSubtitles(['This is the first block.'], []), []);
  });
});

describe('wordStartMs — where to play from to hear a word', () => {
  const blocks = [
    { startMs: 10000, endMs: 13000, text: 'It is a state. It is not a status,' },
    { startMs: 13100, endMs: 15000, text: "because it's external." },
    { startMs: 20000, endMs: 23000, text: 'You have to become that.' },
  ];
  // Whisper's own segments: seconds, and a word with the marks it hung on it.
  const said = (...words) => heardWords({
    segments: [{ words: words.map(([word, start]) => ({ word: ' ' + word, start, end: start + 0.2 })) }],
  });
  const HEARD = said(
    ['It', 10.1], ['is', 10.3], ['a', 10.5], ['state.', 10.7], ['It', 11.4], ['is', 11.6], ['not', 11.8], ['a', 12.0], ['statute,', 12.2],
    ['because', 13.2], ["it's", 13.6], ['external.', 13.9], ['You', 20.1], ['have', 20.3], ['to', 20.5], ['become', 20.7], ['that.', 21.1]);
  const TEXT = "It is a state. It is not a status, because it's external. You have to become that.";
  const from = (word, { nth = 0, text = [TEXT], para = 0, heard = HEARD } = {}) => {
    const at = [...text[para].matchAll(new RegExp('(?<![a-z])' + word, 'g'))][nth].index;
    return wordStartMs(text, blocks, placeSubtitles(text, blocks), heard, para, at);
  };

  it('is a moment before whisper heard it', () => {
    assert.deepStrictEqual([from('state'), from('because'), from('become')], [10550, 13050, 20550]);
  });

  it('is the same from anywhere inside the word, and from the space after it', () => {
    const at = TEXT.indexOf('become');
    const ms = [0, 3, 6].map((i) => wordStartMs([TEXT], blocks, placeSubtitles([TEXT], blocks), HEARD, 0, at + i));
    assert.deepStrictEqual(ms, [20550, 20550, 20550]);
  });

  it('tells a word from the same one said earlier in the subtitle', () => {
    assert.deepStrictEqual([from('It'), from('It', { nth: 1 })], [9950, 11250]);
  });

  it('of a word whisper heard otherwise is the one before it', () => {
    assert.strictEqual(from('status'), from('a', { nth: 1 }));
  });

  it('is the start of the subtitle where whisper heard none of it up to the word, or is not there', () => {
    const deaf = said(['Because', 13.2], ['It', 13.6]);
    assert.deepStrictEqual([from('You', { heard: deaf }), from('become', { heard: [] })], [20000, 20000]);
  });

  it('is found where the subtitles run seconds off the voice', () => {
    const late = blocks.map((block) => ({ ...block, startMs: block.startMs + 3000, endMs: block.endMs + 3000 }));
    const places = placeSubtitles([TEXT], late);
    const at = (word) => wordStartMs([TEXT], late, places, HEARD, 0, TEXT.indexOf(word));
    assert.deepStrictEqual([at('because'), at('external'), at('become')], [13050, 13750, 20550]);
  });

  it('is looked for ten seconds around its subtitle, and no further: there it is another word', () => {
    const heardAt = (second) => from('become', { heard: said(['become', second]) });
    assert.deepStrictEqual([9.9, 32.9].map(heardAt), [9750, 32750]);
    assert.deepStrictEqual([9.7, 33.0].map(heardAt), [20000, 20000]);
  });

  it('of a word whisper heard otherwise is not the same one in the next subtitle', () => {
    const heard = said(['external.', 13.9], ['You', 20.1], ['have', 20.3], ['to', 20.5], ['become', 20.7], ['hat.', 21.1], ['And', 24.1], ['that', 24.4]);
    const text = [TEXT + ' And that is all.'];
    const more = [...blocks, { startMs: 24000, endMs: 26000, text: 'And that is all.' }];
    assert.strictEqual(wordStartMs(text, more, placeSubtitles(text, more), heard, 0, TEXT.indexOf('that.')), 20550);
  });

  it('of a refrain is where this one of them is said', () => {
    const text = 'You have to become that. ';
    const thrice = [20, 60, 100].map((second) => ({ startMs: second * 1000, endMs: second * 1000 + 3000, text }));
    const heard = said(...[20, 60, 100].flatMap((second) => [['You', second], ['have', second + 0.2], ['to', second + 0.4], ['become', second + 0.6]]));
    const at = [0, 1, 2].map((nth) => nth * text.length + text.indexOf('become'));
    const paragraph = [text.repeat(3)];
    const ms = at.map((char) => wordStartMs(paragraph, thrice, placeSubtitles(paragraph, thrice), heard, 0, char));
    assert.deepStrictEqual(ms, [20450, 60450, 100450]);
  });

  it('of a word whisper missed is not the same word an hour on, with no subtitle in between', () => {
    const text = ['You have to become that. And that is all.'];
    const apart = [blocks[2], { startMs: 3600000, endMs: 3602000, text: 'And that is all.' }];
    const missed = said(['You', 20.1], ['have', 20.3], ['to', 20.5], ['be', 20.7], ['calm.', 20.9], ['become', 2000.0], ['that', 2000.3]);
    assert.strictEqual(wordStartMs(text, apart, placeSubtitles(text, apart), missed, 0, text[0].indexOf('become')), 20350);
  });

  it('of a word the subtitles leave out is the last one before it in the paragraph, or the subtitle after it', () => {
    const text = ['Laughter. ' + TEXT.replace('You have', '(Applause.) You have')];
    assert.strictEqual(from('Applause', { text }), from('external', { text }));
    assert.strictEqual(from('Laughter', { text }), 10000);
  });

  it('is nowhere in a paragraph the video does not carry', () => {
    assert.strictEqual(from('Puja', { text: [TEXT, 'Puja begins.'], para: 1 }), null);
  });

  it('follows a subtitle into the next paragraph', () => {
    const text = ["It is a state. It is not a status, because it's", 'external. You have to become that.'];
    assert.strictEqual(from('external', { text, para: 1 }), 13750);
  });

  it('is never before the start of the video', () => {
    const text = 'You have to become that.';
    const early = [{ startMs: 100, endMs: 2000, text }];
    assert.strictEqual(wordStartMs([text], early, placeSubtitles([text], early), said(['You', 0.1]), 0, 0), 0);
  });
});

describe('heardWords — what whisper heard, word by word', () => {
  it('cuts its words the way the transcript\'s are cut, each piece with the time of the whole', () => {
    assert.deepStrictEqual(
      heardWords({ segments: [{ words: [{ word: " That's", start: 1.004, end: 1.3 }] }, {}, { words: [{ word: ' –', start: 2, end: 2.1 }] }] }),
      [{ word: 'that', startMs: 1004, endMs: 1300 }, { word: 's', startMs: 1004, endMs: 1300 }]);
  });
});

describe('voiceAt — where the voice is', () => {
  const blocks = [
    { startMs: 1000, endMs: 3000 },
    { startMs: 3500, endMs: 5000 },
    { startMs: 20000, endMs: 22000 },
  ];
  const at = (ms, places = [['one'], ['two'], ['three']]) => {
    const voice = voiceAt(blocks, places, ms);
    return (voice.speaking ? 'saying ' : 'silent ') + voice.place.join();
  };

  it('is saying the subtitle on screen', () => {
    assert.deepStrictEqual([1000, 2999, 3500, 20000].map((ms) => at(ms)),
      ['saying one', 'saying one', 'saying two', 'saying three']);
  });

  it('is saying it still for two seconds after it leaves the screen, unless the next has started', () => {
    assert.deepStrictEqual([3000, 3499, 5000, 6999].map((ms) => at(ms)),
      ['saying one', 'saying one', 'saying two', 'saying two']);
  });

  it('in a silence is where it fell silent', () => {
    assert.deepStrictEqual([7000, 19999, 24000].map((ms) => at(ms)), ['silent two', 'silent two', 'silent three']);
  });

  it('is at the last words that have a place, while saying some that have none', () => {
    const places = [['one'], [], ['three']];
    assert.deepStrictEqual([3500, 7000, 20000].map((ms) => at(ms, places)),
      ['silent one', 'silent one', 'saying three']);
  });

  it('is nowhere before the first words, and where none has a place', () => {
    assert.strictEqual(at(999), 'silent ');
    assert.strictEqual(at(21000, [[], [], []]), 'silent ');
    assert.deepStrictEqual(voiceAt([], [], 5000), { place: [], speaking: false });
  });
});

describe('pairWords — the heaviest pairing', () => {
  const { pairWords } = require('../site/js/paragraph_timing');

  it('counts on where the weights of a long file pass what sixteen bits hold', () => {
    const heavy = { a: 40000, b: 40000, x: 30000 };
    assert.deepStrictEqual(pairWords(['x', 'a', 'b'], ['a', 'b', 'x'], (word) => heavy[word]), [1, 2, -1]);
  });
});
