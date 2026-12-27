# Language Review – 2001-12-25_Christmas-Puja, 2026-12-25

> This report covers the current `transcript_uk.txt`, which is a new translation
> (glossary-v3) and differs from the text the earlier review passes worked on.
> Those earlier reports (2026-05-29, 2026-06-20, 2026-07-15) described the
> previous translation and remain in git history.

## Process

Reviewed `transcript_uk.txt` (full paragraphed Ukrainian text) against
`transcript_en.txt` using 2 reviewers (L – Language, S – SY Domain) plus
1 Critic filter, per `templates/language_review_template.md`.

Paragraph references are file line numbers (content paragraphs are lines 6–19).

Mechanical pre-checks, all script-verified:

- **Spelling** (`spylls` + `site/dict/uk_UA` + `site/dict/words_uk.txt`): two
  words unknown to both lists, both correct transliterations – «маулани» (L7)
  and «Чандіґарх» (L12, see S1).
- **Characters**: no Latin letters mixed into Cyrillic; apostrophe is `’`
  (U+2019) throughout (31×); dash is ` – ` (U+2013) with spaces (80×), no
  em-dash and no hyphen used as a dash.
- **Quotes**: `«»` only, balanced in every paragraph (42/42), nested quotes also
  `«»` (`«…що й «вино»»`, `«…усередині: «Тікайте!» – і ми побігли…»`).
- **Spacing**: no double spaces, no space before punctuation, none missing
  after it; ellipsis `...` twice, both without a preceding space.
- **Brackets**: `()` and `[]` balanced; hyphenated words all legitimate
  (будь-яку, будь-хто, вісім-десять, Уттар-Прадеш, Як-от, по-дурному,
  стільком-то, По-перше).
- **Structure**: 14 content paragraphs, matching the English transcript.

## Results

### L. Language (Orthography + Grammar + Punctuation)

| # | Paragraph | Error | Context | Fix |
|---|-----------|-------|---------|-----|
| L1 | L6 | Comma before a subordinate clause reduced to a single connective («про що»); such a clause is not set off. Also inconsistent with «не знаю як» in L12 | «У ці дні іслам говорить – не знаю**,** про що.» | «…– не знаю про що.» |
| L2 | L12 | Direct question ends with a full stop; third in a series of «Що ви знаєте…?» questions | «Що ви знаєте про те, що може статися з людиною, яка є духовною, духовно оснащеною, що може в ній спрацювати**.**» | «…що може в ній спрацювати**?**» |
| L3 | L13 | Euphony (Правопис § 23): after a vowel and before a consonant the preposition is «в» | «вона прийшла **у** школи й усюди» | «вона прийшла **в** школи й усюди» |
| L4 | L6 | Euphony (§ 23): between consonants the prefix is «у-» | «як їм **вдається** так перекручувати Істину» | «як їм **удається**» |
| L5 | L15 | Same as L4 | «як їм **вдалося** досягти поширення Сахаджа Йоґи» | «як їм **удалося**» |
| L6 | L19 | Same as L4; here the cluster is «с вв» | «Тільки тоді вас **вважатимуть** справді здатними» | «вас **уважатимуть**» |
| L7 | L15 | Comma after the adverb «Тепер» copied from English "Now,"; «тепер» is not a parenthetical word | «**Тепер,** інший різновид листів, які Я отримую, – що вони хочуть одружитися, – гаразд.» | «**Тепер** інший різновид листів…» |
| L8 | L7 | «перш за все» sometimes criticised as a calque | «Але всі ці маулани, **перш за все**, покінчили зі своєю освітою.» | (candidate) «насамперед» |
| L9 | L10 | Number and tense shift inside one sentence | «Будь-яку жінку… – вони били **її**, **убивають їх**.» | (candidate) «били її, убивали її» |
| L10 | L6 | Comma after a «як»-phrase meaning "in the capacity of" | «**Як мусульмани,** вони не релігійні – зовсім ні.» | (candidate) no comma |
| L11 | L17 | Unusual punctuation cluster «, – але –» | «ваша Пуджа – гаразд**, – але –** найважливіше те…» | (candidate) «…гаразд, але найважливіше те…» |
| L12 | L12 | Question word with an exclamation mark | «Звідки в них право нищити світ**!**» | (candidate) «?» |
| L13 | L15 | «не» written separately from the adjective | «Якщо ваш шлюб **не вдалий**…»; «то **не щасливі**» | (candidate) «невдалий», «нещасливі» |

### S. SY Domain (Capitalization + Terminology + Consistency)

| # | Paragraph | Error | Context | Fix |
|---|-----------|-------|---------|-----|
| S1 | L12 | City name spelled with «ґ»; the standard Ukrainian exonym and `words_uk.txt` have «Чандігарх» | «то навіщо їм **Чандіґарх** [храм Деві Чанді]?» | (considered) «Чандігарх» |
| S2 | L6 | Relative pronoun after capitalised «Той» is lowercase | «Він – Той, **хто** говорив про друге народження» | (considered) «Той, Хто» |
| S3 | L7 | EN capitalises "Spirituality" here | «привести їх на належний шлях **духовності**» | (considered) «Духовності» |
| S4 | L17 | EN capitalises "Sufis and Saints" | «усіх тих великих **суфіїв і святих**» | (considered) «Суфіїв і Святих» |
| S5 | L19 | «сама» lowercase for Shri Mataji, while «Я **Сама** це бачила» (L10) is uppercase | «Я була **сама**, коли починала Сахаджа Йоґу» | (considered) «Сама» |
| S6 | L10 | "Self" rendered as «Самістю»; not a glossary term | «Він був не лише Реалізованою Душею, **Самістю**, але Він був Самою Реалізацією!» | (considered) «Духом» |
| S7 | L13 | Bracketed addition not present in the English transcript | «Тепер в Індії вона **[Сахаджа Йоґа]** прийшла у в’язниці» | (considered) remove |

### Critic Filter

| Source | # | Verdict | Reason |
|--------|---|---------|--------|
| L | L1 | **Keep** | A subordinate clause consisting of one connective word (with or without a preposition) takes no comma: «не сказав куди», «не знаю як». The text itself follows this in L12 («Дехто затримався, не знаю як, –»), so the comma in L6 is both a rule violation and an internal inconsistency. The multi-word cases («не знаю, з якого боку», «не знаю, що не так у їхніх головах») correctly keep their commas. |
| L | L2 | **Keep** | The Ukrainian sentence is a direct question («Що ви знаєте про те…») and must end with a question mark. The full stop comes from the English transcriber's punctuation, not from anything spoken, so this is not a repair of the original. «З ким ви можете поговорити про Сахаджа Йоґу.» (L17) is different – it continues the indirect question of the previous sentence – and stays. |
| L | L3 | **Keep** | Direct case of Правопис § 23: «в» after a vowel before a consonant. The translation applies the у/в alternation rigorously everywhere else (script check: this was the only deviating preposition), so this is a slip, not a style choice. |
| L | L4 | **Keep** | § 23 covers prefixes as well as prepositions («Наш учитель»); «вдаватися / удаватися» alternate. The text otherwise always writes «у-» between consonants («щоб убити», «був утіленням», «своїх учителів», «їх уп’ятеро», «нам усередині») and uses «в-» after a vowel in the same verb («як їм це вдалося», L13). |
| L | L5 | **Keep** | Same as L4. |
| L | L6 | **Keep** | Same as L4; «вважати / уважати» alternate, and «вас вважатимуть» gives the hard cluster «с вв». With L4–L5 these were the only three such cases in the text. |
| L | L7 | **Keep** | «Тепер» is an adverb of time, not a parenthetical word, and is not set off. The translation itself drops the English comma in the four parallel places («Тепер наш обов’язок – …», «Тепер ви маєте зрозуміти: …», «Тепер в Індії…», «Тепер перед усіма вами виклик!»). |
| L | L8 | **Remove** | «Перш за все» is recorded in the dictionaries as a standard set phrase. Replacing it is a style preference. |
| L | L9 | **Remove** | Mirrors the spoken original exactly ("they were beating her, kill them"). Smoothing it would repair the original (AGENTS.md, "Fidelity to the Spoken Original"). |
| L | L10 | **Remove** | A «як»-apposition with a causal shade ("being Muslims") may be set off; the comma is defensible. |
| L | L11 | **Remove** | Reproduces the emphatic pause of the original ("– but –"). Comma plus dash is a valid combination; nothing is wrong grammatically. |
| L | L12 | **Remove** | Rhetorical exclamation, as in the original ("How have they got the right to destroy the world!"). Acceptable in Ukrainian. |
| L | L13 | **Remove** | False positive. With a predicative adjective where «не» negates the quality ("is not successful", "are not happy"), separate spelling is correct (Правопис § 38). |
| S | S1 | **Remove** | «Чандіґарх» follows the project's transliteration rule (Indic *g* → ґ) and matches the project's other place names (Наґпур, Ґоа, Ґуджарат). `words_uk.txt` is generated from the transcripts and still reflects the previous translation; it is not an authority. |
| S | S2 | **Remove** | The capitalization rule covers personal and possessive pronouns. Lowercase relative «хто» after «Той» is not an error. |
| S | S3 | **Remove** | «духовність» is not in the capitalization table, and the case of the English transcript is not copied. Lowercase is consistent with the other three occurrences in the text. |
| S | S4 | **Remove** | «суфії», «святі» are common nouns; same reasoning as S3. Lowercase is consistent with L18. |
| S | S5 | **Remove** | False positive. Here «сама» means "alone" (EN "I was alone"), not the reverential intensifier "Myself" of L10. |
| S | S6 | **Remove** | «Самість» is an acceptable rendering of "Self". The glossary does not define the term, and «Духом» would be an interpretation, not a language fix. |
| S | S7 | **Remove** | A translator's addition in square brackets that supplies the unspoken referent of "it" – exactly what AGENTS.md prescribes. Not an error. |

### Approved Corrections

| # | Paragraph | Error | Fix |
|---|-----------|-------|-----|
| 1 | L6 | «іслам говорить – не знаю, про що.» | «іслам говорить – не знаю про що.» |
| 2 | L6 | «як їм вдається так перекручувати Істину» | «як їм удається так перекручувати Істину» |
| 3 | L12 | «…що може в ній спрацювати.» | «…що може в ній спрацювати?» |
| 4 | L13 | «вона прийшла у школи й усюди» | «вона прийшла в школи й усюди» |
| 5 | L15 | «Тепер, інший різновид листів» | «Тепер інший різновид листів» |
| 6 | L15 | «як їм вдалося досягти поширення» | «як їм удалося досягти поширення» |
| 7 | L19 | «вас вважатимуть справді здатними» | «вас уважатимуть справді здатними» |

All seven corrections are applied to `transcript_uk.txt`. Each matched exactly
once, and the mechanical, spelling and euphony checks were re-run on the
corrected file with no new findings.

## Summary

- Language (L): 13 issues found, 7 approved by Critic
- SY Domain (S): 7 issues found, 0 approved by Critic
- Total corrections applied: 7

### Verified as correct (no change needed)

- **Shri Mataji's pronouns**: uppercase throughout (Я, Мені, Мене, Мною, Мій,
  Моя, Моє, Мої, Сама; «Ви» when the priest addresses Her). The only lowercase
  first-person forms belong to other speakers inside quotes: «набралося мені
  аж до голови» (L13), «з моїм дідусем… з моєю бабусею» (L15), «а я ще й досі
  не в шлюбі» (L15).
- **Incarnations' pronouns**: uppercase for Christ (Він, Його, Йому, Ним, Тобі,
  Своє, Свою, Самою), Mohammed Sahib (Він), Socrates (Його), Guru Nanak (Його)
  and the Goddess (Вона, Неї, Свій, Сама). Shalivahana, the priest, the lady on
  the plane and the yogi at the market are lowercase.
- **Spiritual-term capitalization**: Істина (13×, all in the absolute sense),
  Дух / Духом, Реалізація, Реалізована Душа, Інкарнацій, Пуджа (all Sahaja Yoga
  pujas), Нірмала Таттвам, Богиня, Деві, Аді Шакті. Lowercase where the table
  calls for it: «всю дхарму» (duties placed on women; EN lowercase), «на цю
  землю» ×4 (ambiguous case, EN lowercase), «ґуру» (the lady's guru).
- **Glossary terms**: Парамчайтаньї, Омкарою, Шрі Ґанешею, Кундаліні, Аґія /
  Аґію, у Сахасрарі, вібрації, прохолодний вітерець, мар’яди, сходження,
  бхаджани, Дівалі, Мохаммед Сахіб, Сахадж, Ґанапатіпуле; «Сахаджа Йоґа»
  declined correctly (Йоґи, Йоґу, Йоґою, «у Сахаджа Йозі»); «сахаджа йоґи /
  йоґів / йоґами» lowercase without a hyphen.
- **Language names** lowercase: англійська, українська, «в івриті»,
  «санскритське слово».
- **Closing blessing**: «Нехай Бог благословить вас.» matches "May God bless
  you." (no "all" in the original).
- **Content**: every sentence of the English transcript is present; the rough
  passages of the spoken original are carried over as spoken, not smoothed.
