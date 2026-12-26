// Which talks the list's search finds.
//
// Words are compared by their sound, one sign for each. That is one spelling
// for the letters people swap when they type (ґ and г, і and и, an apostrophe
// or a soft sign left out) and one for a name in both alphabets (Сахасрара,
// Sahasrara). It is never shown.
var TalkSearch = (function () {
  'use strict';

  // г, ґ and х are one: a Sanskrit h is written with either (Сахасрара,
  // Шраддга), and ґ is mostly typed as г. й and ї come apart into и and і
  // before this. The last three are typed on a Russian keyboard. A capital is a
  // sound that takes Latin two letters: as two, it would find «храм» in «ашрам».
  var SOUND = {
    а: 'a', б: 'b', в: 'v', г: 'h', ґ: 'h', д: 'd', е: 'e', є: 'e', ж: 'Z', з: 'z', и: 'i', і: 'i', к: 'k',
    л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'h', ц: 'T', ч: 'C',
    ш: 'S', щ: 'SC', ь: '', ю: 'iu', я: 'ia', ы: 'i', э: 'e', ъ: '',
  };

  function soundOf(letters) {
    return letters
      .replace(/oo/g, 'u').replace(/ee/g, 'i')
      .replace(/sh/g, 'S').replace(/ch/g, 'C').replace(/zh/g, 'Z').replace(/ts/g, 'T').replace(/kh/g, 'h')
      .replace(/j/g, 'dZ').replace(/x/g, 'ks').replace(/w/g, 'v').replace(/y/g, 'i').replace(/[qc]/g, 'k').replace(/g/g, 'h')
      .replace(/[а-яєіґ]/g, function (letter) { return SOUND[letter]; });
  }

  // Індія is India, майя is maya.
  function withOneI(sound) { return sound.replace(/ii+/g, 'i'); }

  // An ending and the letter before it: -ами, -ою, -ом, -ів, -ові, -ого, -ому,
  // -ої, -ий, -их, -ими, a vowel or none. The letters are bare of marks here: й
  // is и, ї is і. In Latin a vowel, though not after another: area is no form of
  // are.
  var UKRAINIAN_ENDING = /^.(?:[аяь](?:ми|х|м)|[оеє][юм]|ів|[оеє]ві|ого|[оє]му|[оє]і|[иіе]и|[иі](?:ми|х|м)|[аеєиіоуюяы])?$/;
  var LATIN_ENDING = /^(?:.|[^aeiou][aeiou])$/;

  // Радість and радості, матір and матері, будинок and будинку, зібрання and
  // зібрань, Прага and у Празі, жінка and жінці, дух and в дусі, день and дня,
  // center and centre.
  var LAST_I = /і(ст|[^аеєиіоуюя])ь?ю?$/;
  var CHANGES_BEFORE_AN_ENDING = [
    [LAST_I, 'o$1'], [LAST_I, 'e$1'], [/[ео]([^аеєиіоуюя])ь?$/, '$1'], [/([лнт])ь$/, '$1$1'],
    [/ці$/, 'k'], [/зі$/, 'h'], [/сі$/, 'h'], [/^(?:день|дн(?:[яю]|ів|ем|еві|я[мх]|ями))$/, 'dni'], [/er$/, 're'],
  ];
  // They would pass for forms of вода and йога.
  var NEVER_CHANGES = /^(?:від|иого)$/;

  // Stems of one feast, one name, one country, and of мати and матері.
  var ALIKE = [['velikden', 'velikodn'], ['hristos', 'hrist'], ['sSa', 'spoluCen', 'Stat', 'amerik', 'usa', 'united'], ['mati', 'mater']];

  // All a word may be without its ending: «каналами» ends in -ами, and for all
  // that its letters tell, in -и.
  function stemsOf(letters, isUkrainian) {
    if (NEVER_CHANGES.test(letters)) return [];
    var ending = isUkrainian ? UKRAINIAN_ENDING : LATIN_ENDING, stems = [];
    for (var cut = 1; cut <= letters.length; cut++) {
      if (ending.test(letters.slice(cut - 1))) stems.push(letters.slice(0, cut));
    }
    CHANGES_BEFORE_AN_ENDING.forEach(function (change) {
      if (change[0].test(letters)) stems.push(letters.replace(change[0], change[1]));
    });
    // Two sounds are too little to tell a word by: дон, сон and храм would be
    // дн-, сн- and хр-.
    stems = stems.map(soundOf).filter(function (stem) { return stem.length > 2; });
    return ALIKE.reduce(function (all, alike) {
      return alike.some(function (stem) { return stems.includes(stem); }) ? all.concat(alike) : all;
    }, stems);
  }

  function wordOf(letters) {
    var spelled = soundOf(letters), isUkrainian = /[а-яєіґ]/.test(letters);
    return {
      letters: letters,
      sound: withOneI(spelled),
      isUkrainian: isUkrainian,
      stems: stemsOf(letters, isUkrainian),
      // Of «австрії» this is австрі-, which Австралія does not begin with.
      withoutVowel: spelled.replace(/[aeiou]$/, ''),
    };
  }

  // Махалакшмі is looked for as «лакшмі» too, Vishnumaya as maya.
  var FIRST_PART = /^(?:maha|vishnu|brahma|маха|вішну|брахма)/;
  function withSecondPart(letters) {
    return FIRST_PART.test(letters) ? [letters, letters.replace(FIRST_PART, '')] : [letters];
  }

  var MARKS_AND_APOSTROPHES = /[\u0300-\u036f'’‘ʼ`´′"]/g;
  var wordsByText = new Map();

  // The list is drawn anew with every letter typed, and its texts stay.
  function wordsOf(text) {
    var words = wordsByText.get(text);
    if (!words) {
      var plain = String(text || '').toLowerCase().normalize('NFD').replace(MARKS_AND_APOSTROPHES, '');
      words = (plain.match(/\p{L}+|\p{N}+/gu) || []).flatMap(withSecondPart).map(wordOf).filter(function (word) { return word.sound; });
      wordsByText.set(text, words);
    }
    return words;
  }

  // Beside other words these do not tell one talk from another, and few titles
  // have them: «лекція про Шрі Ґанешу в Римі», asked for whole, finds nothing.
  var TELLS_NOTHING = [
    'а в для до з за зі із й на о по при про р та у шрі і',
    'промова промови промову промовою промові лекція лекції лекцію лекцією бесіда бесіди бесіду бесідою',
    'розмова розмови розмову розмовою виступ виступу рік року році роком роки років',
    'a about an and at by for from in of on shri sri the to with talk talks lecture lectures speech year',
  ];
  var tellsNothing = new Set(wordsOf(TELLS_NOTHING.join(' ')).map(function (word) { return word.sound; }));

  function isSameWord(typed, word) {
    // A year by its last two figures: 98 is 1998, and not inside of 1980.
    if (/^\d+$/.test(typed.letters)) return word.letters.startsWith(typed.letters) || word.letters.endsWith(typed.letters);
    var isLong = typed.sound.length >= 5;
    if (typed.isUkrainian !== word.isUkrainian) {
      // Short words are false friends: «нова» and now, «комо» and come.
      return isLong && word.sound.startsWith(typed.sound)
        || typed.sound.length > 3 && word.sound === typed.sound
        || typed.withoutVowel.length > 3 && word.withoutVowel === typed.withoutVowel;
    }
    // By its letters too: the c that «searc» ends in is another sound in search.
    if (word.letters.startsWith(typed.letters)) return true;
    // A sound has many spellings in Latin: moon would begin Munich.
    if ((typed.isUkrainian || typed.sound.length > 3) && word.sound.startsWith(typed.sound)) return true;
    if (isLong && word.sound.includes(typed.sound)) return true;
    // Різдво, Різдвяна. Four sounds begin too many words.
    if (typed.withoutVowel.length > 4 && word.sound.startsWith(typed.withoutVowel)) return true;
    return typed.stems.some(function (stem) { return word.stems.includes(stem); });
  }

  function isOneSlipAway(typed, word) {
    var same = 0;
    while (same < typed.sound.length && typed.sound[same] === word.sound[same]) same++;
    var a = typed.sound.slice(same), b = word.sound.slice(same);
    return a.slice(1) === b || a === b.slice(1) || a.slice(1) === b.slice(1)
      || (a[0] === b[1] && a[1] === b[0] && a.slice(2) === b.slice(2));
  }
  // Shorter words are all a slip or two away from one another.
  var LONG_ENOUGH_FOR_A_SLIP = /^[a-z]{5,}$/i;

  function textsOf(talk, more) {
    return {
      card: wordsOf(talk.title).concat(wordsOf(talk.date)),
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
    var days = (asked.match(YEAR_FIRST) || []).map(function (day) { return new RegExp(day.replace(/[-\/_.]/g, '-0?')); });
    var allTyped = wordsOf(asked);
    var telling = allTyped.filter(function (word) { return !tellsNothing.has(word.sound); });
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
    // Were a slip looked for in every word, «шакті» would bring each «шанті».
    var comparisons = typed.map(function (word) {
      return LONG_ENOUGH_FOR_A_SLIP.test(word.sound) && !isAnswered(word) ? isOneSlipAway : isSameWord;
    });

    return function (talk) {
      var dated = talk.date + ' ' + talk.id;
      if (!days.every(function (day) { return day.test(dated); })) return null;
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
