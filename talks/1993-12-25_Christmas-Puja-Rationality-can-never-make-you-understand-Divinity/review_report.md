# Language Review – 1993-12-25_Christmas-Puja-Rationality-can-never-make-you-understand-Divinity, 25 December 1993

## Process

Reviewed `transcript_uk.txt` (full paragraphed Ukrainian text) against `transcript_en.txt`, following `templates/language_review_template.md`. There were 2 reviewers (L – Language, S – SY Domain) and 1 critic filter. Terminology was checked against `glossary/AGENTS.md` and `glossary/terms_lookup.yaml`.

"Paragraph" below refers to the line number in `transcript_uk.txt`.

**Tooling note:** the shell was not usable in this run. Every Bash command failed with a sandbox error (`bwrap: Can't create file at .git/config.lock: Read-only file system`). Because of this, the `spylls` hunspell check (`site/dict/uk_UA` + `site/dict/words_uk.txt`) could not be run. Spelling, apostrophes (U+2019), dashes (U+2013), quotation marks («») and ellipses were checked by reading the text manually. The text has no visible spelling errors and no `„"` or `""` quotes. Dashes and apostrophes look consistent. Mixed Latin/Cyrillic look-alike characters cannot be detected by eye, so that check is still open.

## Results

### L. Language (Orthography + Grammar + Punctuation)
| # | Paragraph | Error | Context | Fix |
|---|-----------|-------|---------|-----|
| 1 | line 10 | Lexical collocation: «приклад» is normally «навести», not «розповісти» | Я розповім один простий приклад. | Я наведу один простий приклад. |
| 2 | line 20 | Euphony з/із between consonants | найгіршим з можливих учнів Христа | найгіршим із можливих учнів Христа |
| 3 | line 38 | Preposition/government missing: «Біблію маратхі» is ungrammatical. The language needs «мовою» (or «на») | Я читала Біблію маратхі, яку переклали безпосередньо з івриту | Я читала Біблію мовою маратхі, яку переклали безпосередньо з івриту |
| 4 | line 60 | Missing comma where a coordinating and a subordinating conjunction meet (і + щойно). The subordinate clause can be removed without rebuilding the sentence, so a comma goes after «і» | дуже важливо, і щойно це станеться, не має значення | дуже важливо, і, щойно це станеться, не має значення |
| 5 | line 69 | Active present participle «прощаючим» (calque-like form) | яким прощаючим, яким люблячим Він був | (rephrase) |
| 6 | line 71 | Missing comma where two subordinating conjunctions meet (що + коли). No «то/так» follows, so the comma is required. Lines 14 and 17 of the same text punctuate this correctly | один із них – що коли прийде час Воскресіння, ваші тіла вийдуть | один із них – що, коли прийде час Воскресіння, ваші тіла вийдуть |
| 7 | line 73 | Missing comma where two subordinating conjunctions meet (що + коли), same rule as #6 | дали чітке уявлення, що коли настане ця Калі Юґа, так багато | дали чітке уявлення, що, коли настане ця Калі Юґа, так багато |
| 8 | line 76 | Euphony з/із before «с» | і він почав говорити з сахаджа йоґами | і він почав говорити із сахаджа йоґами |

### S. SY Domain (Capitalization + Terminology + Consistency)
| # | Paragraph | Error | Context | Fix |
|---|-----------|-------|---------|-----|
| 1 | line 34 | Incarnation pronoun lowercase. The speaker is Nanak, one of the Primordial Masters. The EN has a mid-sentence capital «He told him», and this follows «Even Nanaka did that». The lowercase «він» makes Namadeva the speaker | Коли Намадева прийшов до Пенджабу, він сказав йому: «Не говори про Бога…» | Коли Намадева прийшов до Пенджабу, Він сказав йому: «Не говори про Бога…» |
| 2 | line 70 | Істина in the absolute sense should be uppercase. Christ speaking about the Truth (next to «Дух» and «сходження») is the higher sense. Line 32 already has «у чому Істина» for the same idea | Він піднявся і говорив про істину і про такі речі, як Дух, як сходження | Він піднявся і говорив про Істину і про такі речі, як Дух, як сходження |
| 3 | line 41 | Glossary lists «Ліла» (uppercase), but the text has lowercase «ліла» throughout | не вірить у частину Шрі Крішни, пов’язану з лілою… адхарма – це ліла | Лілою / Ліла |
| 4 | line 39 | Glossary has Yashoda → «Яшода», but the text has «Єшода» | від Джесоди або Єшоди… Ми теж іноді називаємо Єшоду Джесу або Єсу | Яшоди / Яшоду |
| 5 | line 34 | «Ґуру» uppercase for Ashtavakra, who is not a Primordial Master | Навіть Ґуру Джанаки, яким був Аштавакра | ґуру Джанаки |

### Critic Filter
| Source | # | Verdict | Reason |
|--------|---|---------|--------|
| L | 1 | Remove | «Розповім … приклад» renders the spoken «narrate» and is understandable. Changing the collocation is a style preference, not an error |
| L | 2 | Remove | The з/із/зі alternation is a euphony recommendation. The translator does not apply it anywhere in the text («з цим», «з цього», «і з цього»), so fixing one spot would be arbitrary and fixing all would be pedantic |
| L | 3 | Keep | Without «мовою»/«на» the noun phrase «Біблію маратхі» is ungrammatical (an indeclinable language name cannot act as an attribute here). This is a real grammar fix and does not change meaning |
| L | 4 | Keep | Standard punctuation rule for two conjunctions meeting: the «щойно» clause can be removed («…важливо, і не має значення…»), so it must be set off on both sides |
| L | 5 | Remove | «Прощаючий» stands next to the accepted «люблячий». The meaning is clear, and any fix would mean rephrasing Her words. This is style, not an error |
| L | 6 | Keep | Real punctuation error. A comma is required between «що» and «коли» when no «то/так» follows. It is also inconsistent with lines 14 and 17 |
| L | 7 | Keep | Same rule as L6 |
| L | 8 | Remove | Euphony recommendation, same reasoning as L2 |
| S | 1 | Keep | The EN has a deliberate mid-sentence capital «He», and the context («Even Nanaka did that») identifies Nanak, a Primordial Master, as the speaker. The rule for individual Incarnations needs «Він». With the lowercase form, the reader takes the wrong person as the speaker |
| S | 2 | Keep | AGENTS.md: Істина is uppercase for the absolute Truth. Here Christ preaching the Truth, alongside Spirit and ascent, is clearly the higher sense, and line 32 already capitalises the same idea. This makes the text internally consistent |
| S | 3 | Remove | The EN has lowercase «leela» every time. In this passage it means the play/excuse as Westerners misuse it («adharma is leela»), so the lowercase fits the ordinary sense. Where the meaning is ambiguous, the rule is to follow the EN |
| S | 4 | Remove | False positive. Shri Mataji uses the form «Yeshoda» on purpose to show where «Yesu/Jesu» comes from. «Яшода» would break the phonetic link She is drawing. Fidelity to the spoken original applies |
| S | 5 | Remove | The EN capitalises «Guru» for this specific great sage, the Guru of Raja Janaka. Since this case is ambiguous, the rule is to follow the EN. Not an error |

### Approved Corrections
| # | Paragraph | Error | Fix |
|---|-----------|-------|-----|
| 1 | line 34 | він сказав йому (Nanak) | Він сказав йому |
| 2 | line 38 | Я читала Біблію маратхі | Я читала Біблію мовою маратхі |
| 3 | line 60 | і щойно це станеться, не має значення | і, щойно це станеться, не має значення |
| 4 | line 70 | говорив про істину | говорив про Істину |
| 5 | line 71 | що коли прийде час Воскресіння, | що, коли прийде час Воскресіння, |
| 6 | line 73 | що коли настане ця Калі Юґа, | що, коли настане ця Калі Юґа, |

## Verified Without Findings

- Shri Mataji pronouns are uppercase throughout (Я/Мене/Мені/Мій/Своєму/Своїх/Самої; «Ви»/«Вам» when addressing Her).
- Pronouns for Christ, Surya, Vishnumaya, Mary/Radha and Shri Ganesha are uppercase. Pronouns for people (the archbishops, Paul, the man in America, Christians) are lowercase. «інкарнації Павла» is lowercase, which is correct for false incarnations.
- Glossary terms are consistent: Сахаджа Йоґа (у Сахаджа Йозі), сахаджа йоґ/йоґи/йоґів/йоґами/йоґах, Наваратрі Пуджа, Парамчайтанья, Сур’я, Аґія, Сатья Юґа, Калі Юґа, Вішнумайя, Омкара, Махалакшмі, Радха, Ґаурі, Деві Махатм’ям, мар’яди, Мохаммед, Нанак, Махавіра, Будда, Святий Дух, Самореалізація/Реалізація, стан без думок, віддача на милість, Різдвяна Пуджа, «Нехай Бог благословить усіх вас!».
- Shri Ganesha is declined correctly (Ґанеші, Ґанешею).
- Language names are lowercase (англійська, маратхі, гінді, іврит).
- Translator additions in square brackets ([це], [мороз], [а], [архієпископа], [спрацює]) and the roughness carried over from speech were left unchanged, as AGENTS.md "Fidelity to the Spoken Original" requires.

## Summary

- Language (L): 8 issues found, 4 approved by Critic
- SY Domain (S): 5 issues found, 2 approved by Critic
- Total corrections applied: 6
