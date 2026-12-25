// Which talks the list's search finds.
//
// Words are compared by their sound, written in Latin letters. That is one
// spelling for the letters people swap when they type (ґ and г, і and и, an
// apostrophe or a soft sign left out) and one for a name in both alphabets
// (Сахасрара, Sahasrara). It is never shown.
var TalkSearch = (function () {
  'use strict';

  // г, ґ and х are one: a Sanskrit h is written with either (Сахасрара,
  // Шраддга), and ґ is mostly typed as г. й and ї come apart into и and і
  // before this. The last three are typed on a Russian keyboard.
  var SOUND = {
    а: 'a', б: 'b', в: 'v', г: 'h', ґ: 'h', д: 'd', е: 'e', є: 'e', ж: 'zh', з: 'z', и: 'i', і: 'i', к: 'k',
    л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'h', ц: 'ts', ч: 'ch',
    ш: 'sh', щ: 'shch', ь: '', ю: 'iu', я: 'ia', ы: 'i', э: 'e', ъ: '',
  };

  function soundOf(word) {
    return word
      .replace(/[а-яєіґ]/g, function (letter) { return SOUND[letter]; })
      .replace(/oo/g, 'u').replace(/ee/g, 'i')
      .replace(/j/g, 'dzh').replace(/x/g, 'ks').replace(/w/g, 'v').replace(/y/g, 'i').replace(/q/g, 'k')
      .replace(/c(?!h)/g, 'k').replace(/g/g, 'h')
      .replace(/([a-z])\1+/g, '$1');
  }

  var MARKS_AND_APOSTROPHES = /[\u0300-\u036f'’ʼ`]/g;
  var soundsByText = new Map();

  // The list is drawn anew with every letter typed, and its texts stay.
  function wordsOf(text) {
    var sounds = soundsByText.get(text);
    if (!sounds) {
      var plain = String(text || '').toLowerCase().normalize('NFD').replace(MARKS_AND_APOSTROPHES, '');
      sounds = (plain.match(/[\p{L}\p{N}]+/gu) || []).map(soundOf).filter(Boolean);
      soundsByText.set(text, sounds);
    }
    return sounds;
  }

  // Beside other words these do not tell one talk from another, and few titles
  // have them: «лекція про Шрі Ґанешу в Римі», asked for whole, finds nothing.
  var TELLS_NOTHING = [
    'в у на з із зі до і й та про від для по за шрі промова промови лекція лекції рік року',
    'a an the of to in on at for by and with from shri sri talk talks lecture lectures year',
  ];
  var tellsNothing = new Set(wordsOf(TELLS_NOTHING.join(' ')));

  // The feasts whose word changes in the middle and not at its end:
  // день / Дня народження, Великдень / Великодня Пуджа.
  var OTHER_STEM = new Map([['den', 'dn'], ['velikden', 'velikodn']]);

  function isSameWord(typed, word) {
    // A year by its last two figures: 98 is 1998, and not inside of 1980.
    if (/^\d+$/.test(typed)) return word.startsWith(typed) || word.endsWith(typed);
    if (word.includes(typed)) return true;
    if (OTHER_STEM.has(typed)) return word.startsWith(OTHER_STEM.get(typed));
    var stem = typed.replace(/[aeiou]$/, '');
    if (stem === typed || stem.length < 3) return false;
    // Three letters begin too many words: only an ending of vowels may follow.
    return stem.length === 3 ? word.replace(/[aeiou]+$/, '') === stem : word.startsWith(stem);
  }

  function isOneSlipAway(typed, word) {
    var same = 0;
    while (same < typed.length && typed[same] === word[same]) same++;
    var a = typed.slice(same), b = word.slice(same);
    return a.slice(1) === b || a === b.slice(1) || a.slice(1) === b.slice(1)
      || (a[0] === b[1] && a[1] === b[0] && a.slice(2) === b.slice(2));
  }
  // Shorter words are all a slip or two away from one another.
  var LONG_ENOUGH_FOR_A_SLIP = /^[a-z]{5,}$/;

  function dateOf(talk) {
    return String(talk.date || String(talk.id || '').slice(0, 10));
  }

  function textsOf(talk, more) {
    return {
      card: wordsOf(talk.title).concat(wordsOf(dateOf(talk))),
      title: wordsOf(more.title_uk),
      place: wordsOf(more.place_uk).concat(wordsOf(more.place_en)),
      folder: wordsOf(talk.id),
    };
  }

  // 1991-12 is December: read as two words, it would be any twelfth as well.
  var YEAR_FIRST = /\d{4}[-\/_.]\d{1,2}(?:[-\/_.]\d{1,2})?/g;

  // details: { talk id: { title_uk, place_uk, place_en } }, what a card does not
  // show. Returns a function of a talk: null when it is not found, else which of
  // these it was found by, so that the card can say why it is there.
  function finder(query, talks, details) {
    var asked = String(query || '');
    var days = (asked.match(YEAR_FIRST) || []).map(function (day) { return day.replace(/[\/_.]/g, '-'); });
    var allTyped = wordsOf(asked.replace(YEAR_FIRST, ' '));
    var telling = allTyped.filter(function (word) { return !tellsNothing.has(word); });
    var typed = telling.length ? telling : allTyped;
    var isInUkrainian = /[а-яєіїґ]/i.test(asked);

    function detailsOf(talk) { return details[talk.id] || {}; }
    function placeOf(more) {
      return isInUkrainian ? more.place_uk || more.place_en : more.place_en || more.place_uk;
    }
    function isAnswered(word) {
      return talks.some(function (talk) {
        var texts = textsOf(talk, detailsOf(talk));
        return Object.keys(texts).some(function (part) {
          return texts[part].some(function (w) { return isSameWord(word, w); });
        });
      });
    }
    // Were a slip looked for in every word, «шакті» would bring each «бхакті».
    var comparisons = typed.map(function (word) {
      return LONG_ENOUGH_FOR_A_SLIP.test(word) && !isAnswered(word) ? isOneSlipAway : isSameWord;
    });

    return function (talk) {
      var dated = dateOf(talk) + ' ' + talk.id;
      if (!days.every(function (day) { return dated.includes(day); })) return null;
      var more = detailsOf(talk), texts = textsOf(talk, more);
      var byTitle = false, byPlace = false;
      var isFound = typed.every(function (word, i) {
        function isIn(part) { return texts[part].some(function (w) { return comparisons[i](word, w); }); }
        if (isIn('card')) return true;
        if (isIn('title')) return (byTitle = true);
        if (isIn('place')) return (byPlace = true);
        return isIn('folder');
      });
      return isFound ? [byTitle && more.title_uk, byPlace && placeOf(more)].filter(Boolean) : null;
    };
  }

  return { finder: finder, TELLS_NOTHING: TELLS_NOTHING };
})();

if (typeof module !== 'undefined' && module.exports) {
  module.exports = TalkSearch;
}
