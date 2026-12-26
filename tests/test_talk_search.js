const { describe, it } = require('node:test');
const assert = require('node:assert');
const { finder, TELLS_NOTHING } = require('../site/js/talk_search');

const TALKS = [
  { id: '1978-10-02_Knots-On-The-Three-Channels', date: '1978-10-02', title: 'Knots On The Three Channels' },
  { id: '1980-07-27_Guru-Puja', date: '1980-07-27', title: 'Guru Puja: The Statutes of the Lord' },
  { id: '1982-08-15_Shri-Yogeshwara-Puja', date: '1982-08-15', title: 'Shri Yogeshwara Puja: God of Yoga' },
  { id: '1984-05-05_Maha-Sahasrara-Puja', date: '1984-05-05', title: 'Maha Sahasrara Puja: The Start of a New Era' },
  { id: '1986-05-24_Mahalakshmi-Puja', date: '1986-05-24', title: 'Mahalakshmi Puja: The Importance of Puja' },
  { id: '1988-04-03_Easter-Puja', date: '1988-04-03', title: 'Easter Puja: You have to be strong like Christ' },
  { id: '1991-06-12_Talk', date: '1991-06-12', title: 'Talk to Sahaja Yogis' },
  { id: '1991-12-06_Shri-Raja-Rajeshwari-Puja', date: '1991-12-06', title: 'Shri Raja Rajeshwari Puja' },
  { id: '1998-09-27_7th-Day-of-Navaratri', date: '1998-09-27', title: '7th Day of Navaratri' },
  { id: '2001-07-29_Shri-Krishna-Puja-New-York', date: '2001-07-29', title: 'Shri Krishna Puja: Ananya Bhakti' },
  { id: '2002-03-21_Birthday-Puja', date: '2002-03-21', title: 'Birthday Puja: You Can Do A Lot' },
  { id: '2026-01-01_New', date: '2026-01-01', title: 'Added since the deploy, in Vienna' },
];
const DETAILS = {
  '1978-10-02_Knots-On-The-Three-Channels': { title_uk: 'Вузли на трьох каналах', place_uk: 'Кекстон Хол, Лондон (Англія)', place_en: 'Caxton Hall, London (England)' },
  '1980-07-27_Guru-Puja': { title_uk: 'Пуджа Ґуру: Закони Господа', place_uk: 'Лондон (Англія)', place_en: 'London (England)' },
  '1982-08-15_Shri-Yogeshwara-Puja': { title_uk: 'Пуджа Крішни', place_uk: 'Мен’єр-ан-Брей (Франція)', place_en: 'Mesnières-en-Bray (France)' },
  '1984-05-05_Maha-Sahasrara-Puja': { title_uk: 'Сахасрара Пуджа', place_uk: 'Ле-Рансі (Франція)', place_en: 'Le Raincy (France)' },
  '1986-05-24_Mahalakshmi-Puja': { title_uk: 'Махалакшмі Пуджа: сила уваги', place_uk: 'Барселона (Іспанія)', place_en: 'Barcelona (Spain)' },
  '1988-04-03_Easter-Puja': { title_uk: 'Великодня Пуджа: Матеріалізм', place_uk: 'Аделаїда (Австралія)', place_en: 'Adelaide (Australia)' },
  '1991-06-12_Talk': { title_uk: 'Промова до сахаджа йоґів: наші мар’яди', place_uk: 'Відень (Австрія)', place_en: 'Vienna (Austria)' },
  '1991-12-06_Shri-Raja-Rajeshwari-Puja': { title_uk: 'Пуджа Шрі Раджа Раджешварі', place_uk: 'Ченнаї (Індія)', place_en: 'Chennai (India)' },
  '1998-09-27_7th-Day-of-Navaratri': { title_uk: '7-й день Наваратрі', place_uk: 'Кампус, Кабелла-Ліґуре (Італія)', place_en: 'Campus, Cabella Ligure (Italy)' },
  '2001-07-29_Shri-Krishna-Puja-New-York': { title_uk: 'Пуджа Шрі Крішни', place_uk: 'Наґарі, Канаджохарі (США)', place_en: 'Nagari, Canajoharie (United States)' },
  '2002-03-21_Birthday-Puja': { title_uk: 'Пуджа Дня народження: Можна зробити багато', place_uk: 'Нью-Делі (Індія)', place_en: 'New Delhi (India)' },
};

const talkOf = (year) => TALKS.find((talk) => talk.id.startsWith(year));
const years = (talks) => talks.map((talk) => talk.date.slice(0, 4)).join(' ');
const yearsFound = (query) => years(TALKS.filter(finder(query, TALKS, DETAILS)));
// The second talk answers to the query as it is typed, so that no slip in it is forgiven.
const finds = (query, title) => finder(query, [{ id: 'a', title }, { id: 'b', title: query }], {})({ id: 'a', title }) !== null;
const findsAll = (pairs) => pairs.forEach(([query, title]) => assert.ok(finds(query, title), `${query} finds ${title}`));
const findsNone = (pairs) => pairs.forEach(([query, title]) => assert.ok(!finds(query, title), `${query} finds no ${title}`));

describe('the search of the talk list', () => {
  it('finds every talk while nothing is asked', () => {
    ['', '  ', '...', undefined].forEach((query) => assert.strictEqual(yearsFound(query), years(TALKS), JSON.stringify(query)));
  });

  it('finds a talk by its title in either language, by its place and by its folder', () => {
    assert.strictEqual(yearsFound('KNOTS on the three'), '1978');
    assert.strictEqual(yearsFound('вузли'), '1978');
    assert.strictEqual(yearsFound('барселона'), '1986');
    assert.strictEqual(yearsFound('barcelona'), '1986');
    assert.strictEqual(yearsFound('new york'), '2001');
  });

  it('finds the words in any order, and only talks that have them all', () => {
    assert.strictEqual(yearsFound('каналах трьох'), '1978');
    assert.strictEqual(yearsFound('ґуру пуджа лондон'), '1980');
    assert.strictEqual(yearsFound('ґуру пуджа барселона'), '');
  });

  it('asks for no word that says nothing of which talk it is, unless it stands alone', () => {
    assert.strictEqual(yearsFound('пуджа в барселоні'), '1986');
    assert.strictEqual(yearsFound('guru puja in London'), '1980');
    assert.strictEqual(yearsFound('лекція про вузли 1978 року'), '1978');
    assert.strictEqual(yearsFound('шрі ґуру пуджа'), '1980');
    assert.strictEqual(yearsFound('talk'), '1991');
    assert.strictEqual(yearsFound('шрі'), '1991 2001');
  });

  it('asks for none of the words it takes to tell nothing', () => {
    TELLS_NOTHING.join(' ').split(' ').forEach((word) => {
      assert.strictEqual(yearsFound(`${word} вузли`), '1978', word);
      assert.ok(finds(word, word), `${word}, alone`);
    });
    ['ґуру пуджа в 1980 році', 'лекцію про вузли', 'talk about knots'].forEach((query) => assert.ok(yearsFound(query), query));
  });

  it('finds a word by its beginning, a long one by any part of it', () => {
    findsAll([['канал', 'каналах'], ['god', 'Goddess'], ['реалізація', 'Самореалізація'], ['introspect', 'Reintrospect']]);
    findsNone([
      ['рим', 'отримати'], ['мати', 'отримати'], ['храм', 'ашрам'], ['сша', 'Ґанеша'], ['сша', 'Шакті'], ['all', 'shallow'], ['god', 'щодо нагоди'],
    ]);
  });

  it('finds a Sanskrit compound by its second part', () => {
    findsAll([
      ['лакшмі', 'Махалакшмі'], ['калі', 'Махакалі'], ['kali', 'Mahakali'], ['калі', 'Mahakali'], ['майя', 'Вішнумайя'], ['maya', 'Vishnumaya'], ['наді', 'Брахманаді'],
      ['nadi', 'Brahmanadi'],
    ]);
    findsNone([['махалакшмі', 'Лакшмі'], ['mahakali', 'Kali']]);
  });

  it('finds an English title at every letter of its typing', () => {
    const title = 'The Search: Feel the Moon, Kheer Ghee, Zhukov, Tsar, Swiss Cheese';
    for (let n = 1; n <= title.length; n++) assert.ok(finds(title.slice(0, n), title), title.slice(0, n));
  });

  it('takes the letters people swap when they type for one another', () => {
    assert.strictEqual(yearsFound('гуру'), '1980', 'г for ґ');
    assert.strictEqual(yearsFound('крiшни'), '1982 2001', 'a Latin i');
    assert.strictEqual(yearsFound('наваратри'), '1998', 'и for і');
    ["мар'яди", 'мар’яди', 'марьяди', 'маряди'].forEach((word) => assert.strictEqual(yearsFound(word), '1991', word));
    assert.strictEqual(yearsFound('ґуру́'), '1980', 'a stress mark');
    ["'", '’', '‘', 'ʼ', '`', '´', '′', '"', 'ь', 'ъ', ''].forEach((sign) => assert.ok(finds(`м${sign}ята`, "М'ята"), `м${sign}ята`));
    findsAll([['рыба', 'риба'], ['рыбы', 'риба'], ['эра', 'ера'], ['обєднання', 'обеднання'], ['хімн', 'гімн'], ['майя', 'мая'], ['гане', 'Ґанеша']]);
  });

  it('takes a name for the same word in both alphabets', () => {
    assert.strictEqual(yearsFound('йоґешвара'), '1982');
    assert.strictEqual(yearsFound('ананья бхакті'), '2001');
    assert.strictEqual(yearsFound('kabella'), '1998');
    assert.strictEqual(yearsFound('krishna pooja'), '1982 2001');
    assert.strictEqual(yearsFound('mesnieres'), '1982');
  });

  it('hears each letter alike in both alphabets', () => {
    findsAll([
      ['шива', 'Shiva'], ['чоко', 'Choko'], ['жана', 'Zhana'], ['цана', 'Tsana'], ['хана', 'Khana'], ['хана', 'Hana'], ['раджа', 'Raja'], ['макс', 'Max'], ['вена', 'Wena'],
      ['йоґі', 'Yogi'], ['іраку', 'Iraqu'], ['фаза', 'Faza'], ['кабо', 'Cabo'], ['ґуру', 'Guru'], ['пуна', 'Poona'], ['деві', 'Devee'], ['щука', 'Shchuka'], ['вєра', 'Vera'], ['юга', 'Yuga'],
      ['ямі', 'Yami'], ['isus', 'Ісуса'], ['сахас', 'Sahasrara'],
    ]);
  });

  it('takes no short word for one that only sounds like it', () => {
    findsNone([['нова', 'Now'], ['комо', 'Come'], ['бути', 'But'], ['лист', 'Listen'], ['маямі', 'Maya'], ['god', 'година'], ['мати', 'Material']]);
    findsNone([['moon', 'Munich'], ['see', 'Six'], ['her', 'Germany']]);
    findsAll([['shree', 'Shri'], ['shreem', 'Shrimad'], ['гу', 'Ґуру']]);
  });

  it('finds a word by another of its endings', () => {
    assert.strictEqual(yearsFound('крішна'), '1982 2001');
    assert.strictEqual(yearsFound('сахасрари'), '1984');
    assert.strictEqual(yearsFound('сили'), '1986');
    findsAll([
      ['в афінах', 'Афіни'], ['лондоном', 'Лондон'], ['пуджею', 'Пуджа'], ['каналами', 'канали'], ['у римі', 'Рим'], ['святого', 'святий'], ['святому', 'святий'],
      ['йоґів', 'йоґи'], ['йоґам', 'йоґа'], ['богові', 'бог'], ['святих', 'святий'], ['святими', 'святий'], ['святої', 'свята'], ['греції', 'Греція'], ['різдво', 'Різдвяна'],
      ['krishna', 'Krishni'], ['yoga', 'yogi'],
    ]);
  });

  it('finds a word in any of its forms by any other', () => {
    [
      'канал каналу каналові каналом каналі канали каналів каналам каналами каналах',
      'місяць місяця місяцю місяцеві місяцем місяці місяців місяцям місяцями місяцях',
      'геній генія генію генієві генієм генії геніїв геніям геніями геніях',
      'море моря морю морем морі', 'слово слова слову словом слові словам словами словах', 'люди людей людям людьми людях',
      'майя майї майю майєю', 'Індія Індії Індію Індією', 'день дня дню дневі днем дні днів дням днями днях',
      'мати матері матір матір’ю матерів матерям матерями матерях', 'століття століттю століттям століть століттями', 'весілля весіллю весіль весіллями',
      'святий свята святе святі святого святому святим святої святій святу святою святих святими',
      'давній давня давнє давні давнього давньому давнім давньої давню давньою давніх давніми',
      'своя своє свої своєї своєму своїй свою своєю своїм своїх своїми',
    ].map((forms) => forms.split(' ')).forEach((forms) => findsAll(forms.flatMap((typed) => forms.map((word) => [typed, word]))));
  });

  it('takes no word for another that only begins alike', () => {
    findsNone([
      ['ангел', 'Англія'], ['магія', 'Маха'], ['дон', 'День'], ['сон', 'Сен-Дені'], ['хор', 'Храм'], ['грім', 'Храм'],
      ['вода', 'Від серця'], ['веди', 'Від серця'], ['відья', 'Від серця'], ['йога', 'Його якості'], ['голови', 'Хол'],
      ['мата', 'Матері'], ['тонна', 'Тон'],
      ['they', 'The Lord'], ['area', 'You are'], ['heart', 'Hear'], ['stare', 'Start'], ['islam', 'The Isle'],
    ]);
  });

  it('finds a word whose stem changes with its ending', () => {
    findsAll([
      ['у відні', 'Відень'], ['відень', 'у Відні'], ['отець', 'отця'], ['у будинку', 'Будинок'], ['думка', 'думок'], ['день', 'Дня'], ['дня', 'День'],
      ['радості', 'Радість'], ['реальність', 'Реальності'], ['радістю', 'Радості'], ['у таборі', 'Табір'], ['дому', 'Дім'], ['матері', 'Матір'],
      ['у празі', 'Прага'], ['жінка', 'Жінці'], ['юга', 'в Юзі'], ['шляхи духа', 'Шляхи в Дусі'],
      ['зібрання', 'Дім зібрань'], ['ототожнень', 'Ототожнення'],
      ['center', 'Centre'],
    ]);
    findsNone([['рим', 'Рома'], ['син', 'Сон'], ['зірка', 'Зорі'], ['хілл', 'Холл'], ['new', 'Now'], ['who', 'Why']]);
  });

  it('does not take a word for a longer one with the same beginning', () => {
    assert.strictEqual(yearsFound('австрія'), '1991', 'not Австралія');
    assert.strictEqual(yearsFound('мати'), '', 'not Матеріалізм');
    findsNone([['будда', 'будь у мозку'], ['австрії', 'Австралія'], ['мая', 'має']]);
  });

  it('knows the feasts whose word changes in the middle', () => {
    assert.strictEqual(yearsFound('день народження'), '2002');
    assert.strictEqual(yearsFound('великдень'), '1988');
    findsAll([['христос', 'Христа'], ['христа', 'Христос']]);
  });

  it('knows a country the places name in two ways', () => {
    ['Нью-Йорк (США)', 'Нью-Йорк (Сполучені Штати)'].forEach((place) => {
      findsAll([['сша', place], ['сполучені штати', place], ['в америці', place]]);
    });
    findsAll([['usa', 'New York (United States)'], ['america', 'New York (United States)']]);
  });

  it('reads a date in any of its spellings', () => {
    const datesFound = (query) => TALKS.filter(finder(query, TALKS, DETAILS)).map((talk) => talk.date).join(' ');
    ['1991-12-06', '1991/12/06', '1991_12_06', '1991.12', '1991-12-06_Shri-Raja'].forEach((date) => {
      assert.strictEqual(datesFound(date), '1991-12-06', date);
    });
    ['27.09.1998', '27.9.1998', '27/09/98'].forEach((date) => assert.strictEqual(datesFound(date), '1998-09-27', date));
    assert.strictEqual(datesFound('1991/12/07'), '');
    ['1980/7/27', '1980-7-27', '1980.07.27'].forEach((date) => assert.strictEqual(datesFound(date), '1980-07-27', date));
    ['1991-1', '1991-12-0'].forEach((begun) => assert.strictEqual(datesFound(begun), '1991-12-06', begun));
  });

  it('finds a talk by the date on its card and by the one its folder is named by', () => {
    const talk = { id: '1979-01-01_Letter', date: '1979-03-04', title: 'Letter' };
    ['1979-01-01', '1979-03-04', '04.03.1979'].forEach((date) => assert.ok(finder(date, [talk], {})(talk), date));
    assert.ok(!finder('1979-05-06', [talk], {})(talk));
  });

  it('finds a talk by its whole folder name, figures and all', () => {
    const talks = [...TALKS, { id: '1979-12-10_Christmas-1979-2', date: '1979-12-10', title: 'Christmas' }];
    talks.forEach((talk) => {
      assert.deepStrictEqual(talks.filter(finder(talk.id, talks, DETAILS)), [talk]);
    });
  });

  it('finds a year by its last two figures, and no year they are only inside of', () => {
    assert.strictEqual(yearsFound('98'), '1998', 'not 1980 or 1984');
    assert.strictEqual(yearsFound('наваратрі 98'), '1998');
    assert.strictEqual(yearsFound('7 день'), '1998');
    assert.strictEqual(yearsFound('199'), '1991 1991 1998', 'a year begun');
    ['7й день', '7-й день', '7th day', 'наваратрі 1998р', 'наваратрі 1998р.'].forEach((query) => assert.strictEqual(yearsFound(query), '1998', query));
  });

  it('forgives one slip in a word nothing answers to as it is typed', () => {
    assert.strictEqual(yearsFound('navratri'), '1998', 'a letter left out');
    assert.strictEqual(yearsFound('sahastrara puja'), '1984', 'one too many');
    assert.strictEqual(yearsFound('вузлт на трьох'), '1978', 'a wrong one');
    assert.strictEqual(yearsFound('басрелона'), '1986', 'two swapped');
    assert.strictEqual(yearsFound('ґуру пужда'), '1980', 'two swapped, one of them written with two letters in Latin');
    assert.strictEqual(yearsFound('сахсрра'), '', 'two slips');
    assert.strictEqual(yearsFound('кат'), '', 'short words are too near one another');
    const talk = { id: 'a', title: 'Shiva' };
    assert.ok(!finder('shima', [talk], {})(talk), 'four sounds are few, whatever their letters');
    assert.strictEqual(yearsFound('1977'), '', 'a number is never nearly another');
  });

  it('forgives none in a word some talk answers to', () => {
    const talks = [{ id: 'a', title: 'Shakti Puja' }, { id: 'b', title: 'Shanti Puja' }];
    assert.deepStrictEqual(talks.filter(finder('shakti', talks, {})), [talks[0]]);
    assert.deepStrictEqual(talks.filter(finder('shokti', talks, {})), [talks[0]]);
  });

  it('names what a talk was found by that its card does not show', () => {
    const by = (query, year) => finder(query, TALKS, DETAILS)(talkOf(year));
    assert.deepStrictEqual(by('', '1980'), []);
    assert.deepStrictEqual(by('guru 1980', '1980'), []);
    assert.deepStrictEqual(by('ґуру', '1980'), [], 'the same name in the other alphabet');
    assert.deepStrictEqual(by('new york', '2001'), [], 'the folder name');
    assert.deepStrictEqual(by('закони', '1980'), ['Пуджа Ґуру: Закони Господа']);
    assert.deepStrictEqual(by('закони лондон', '1980'), ['Пуджа Ґуру: Закони Господа', 'Лондон (Англія)']);
    assert.strictEqual(by('закони', '1984'), null);
    const both = { a: { title_uk: 'У Римі', place_uk: 'Рим (Італія)' } };
    assert.deepStrictEqual(finder('рим', [{ id: 'a' }], both)({ id: 'a' }), ['У Римі'], 'the title first');
  });

  it('names the place in the alphabet it was asked in, or in the one there is', () => {
    const by = (query, name) => finder(query, [{ id: 'a' }], { a: name })({ id: 'a' });
    const both = { place_uk: 'Лондон (Англія)', place_en: 'London (England)' };
    assert.deepStrictEqual(by('лондон', both), ['Лондон (Англія)']);
    assert.deepStrictEqual(by('ЛОНДОН', both), ['Лондон (Англія)']);
    assert.deepStrictEqual(by('London', both), ['London (England)']);
    assert.deepStrictEqual(by('ЛОНДОН', { place_en: 'London (England)' }), ['London (England)']);
    assert.deepStrictEqual(by('london', { place_uk: 'Лондон (Англія)' }), ['Лондон (Англія)']);
  });

  it('finds a talk the deploy did not know by what its card shows', () => {
    assert.strictEqual(yearsFound('added vienna'), '2026');
    assert.deepStrictEqual(finder('guru', TALKS, {})(talkOf('1980')), []);
  });

  it('gets by without a title or a date', () => {
    assert.ok(finder('1991_12', [], {})({ id: '1991-12-06_x' }));
    assert.strictEqual(finder('puja', [], {})({ id: '1991-12-06_x' }), null);
  });
});
