# Language Review – 1997-12-25_Christmas-Puja-You-have-to-be-loving-affectionate-kind-and-disciplined, 2026-12-21

## Process

`transcript_uk.txt` was reviewed by 2 reviewers plus 1 critic filter, following `templates/language_review_template.md`.
References used: `transcript_en.txt`, `glossary/AGENTS.md`, `glossary/terms_lookup.yaml`.

"Paragraph" means the line number in `transcript_uk.txt`. The body runs from line 8 to line 58.

Tooling note: the shell sandbox failed on every command, even `echo` (`bwrap: Can't create file at .git/config.lock: Read-only file system`). Because of that, the `spylls` hunspell check and the automated scan for mixed Latin/Cyrillic characters could not run. Spelling, apostrophes (U+2019), quotation marks, and dashes were checked by reading the text manually.

## Results

### L. Language (Orthography + Grammar + Punctuation)
| # | Paragraph | Error | Context | Fix |
|---|-----------|-------|---------|-----|
| 1 | 8 | Missing comma between two adjacent conjunctions «що» and «якщо». No «то» follows. | «Це означає, що якщо ми намагаємося зменшити своє его, его різко зросте» | «Це означає, що, якщо ми намагаємося…» |
| 2 | 16 | Non-standard ellipsis: a run of U+2026 characters followed by dots, copied from the EN transcript. The rest of the file uses `...`. | «навчали таких неприродних/некультурних понять………….. Цим можна…» | «…понять... Цим можна…» |
| 3 | 21–22 | Period before a lowercase continuation. The sentence carries on into the next paragraph («…для Сахаджа Йоґи. / що вони не усвідомлюють…»). | «І це настільки руйнівно для Сахаджа Йоґи.» + «що вони не усвідомлюють: …» | «…для Сахаджа Йоґи,» (comma; the paragraph split is kept) |
| 4 | 48 | Period after the closing quotation mark of a quote that ends in «?» | «…так добре її вивчити?». «А вимова…» | «…так добре її вивчити?» «А вимова…» |
| 5 | 43 | Double exclamation mark | «запитайте, що вони скажуть!!» | «…скажуть!» |
| 6 | 15 | Comma before a single «або» that joins homogeneous conditional clauses | «гнів проти когось, або якщо є схильність до насильства» | «гнів проти когось або якщо є…» |
| 7 | 48 | Predicate number with «кілька» | «там були кілька дуже великих музикантів» | «там було кілька…» |
| 8 | 40 | «не» with an adjective written separately | «без випивки вони не нормальні» | «ненормальні» |

### S. SY Domain (Capitalization + Terminology + Consistency)
| # | Paragraph | Error | Context | Fix |
|---|-----------|-------|---------|-----|
| 1 | 32 / 48 | City name inconsistent: «Пуна» (declined) vs «Пуне» | «земля в Пуні», «люди з Пуни» / «Одного разу в Пуне» | Unify to one form |
| 2 | 45, 47 / 35, 46 | Case of «Сила» is inconsistent | «ця Божественна сила не бере гору», «Ця Божественна сила може…» / «Зцілює Божественна Сила» | Unify case |
| 3 | 18 | Capitalised pronoun for the Bible | «поклав Її собі на голову» | «поклав її» |
| 4 | 18 | «дхарма» is lowercase where the EN has «Dharma» | «Шанувати всіх – це дхарма індуїста» | «Дхарма» |
| 5 | 28 | «ґуру» is lowercase where the EN has «Guru» | «щоб стати великим ґуру, як ви просили Мене» | «Ґуру» |
| 6 | 38 | «Богині» is uppercase where the EN has «goddess» | «вони кажуть, що це для Богині» | «богині» |
| 7 | 50 | «Батько» is uppercase for a human father | «як сказав Мені Мій Батько» | «батько» |
| 8 | 21 | «шакті» is lowercase where the EN has «Shakti» | «шакті [сили] любові менше, а шакті гніву більше» | «Шакті» |
| 9 | 46 | «істина» is lowercase in a passage about the Divine Power | «без сумніву, вона – істина» | «Істина» |

Things Reviewer S checked and found correct:
- Every pronoun for Shri Mataji is capitalised (Я/Мені/Мене/Мій/Моя/Свій), including «Ви/Вам/Вашу» when people address Her.
- Pronouns for Christ, for Ganeshji («Який там є, – Я Його пробудила») and for Christ addressed by Shalivahana («Ти йди») are capitalised.
- Buddha, Christ and Mahavira as a plural group take lowercase «вони» (46).
- Glossary terms are used consistently throughout: Аґія чакра, Сахаджа Йоґа / у Сахаджа Йозі, сахаджа йоґ(и), Парамчайтанья, Реалізація, Хаван, Аґні, правосторонній, тапасья, Нішкрія, бхут, Сакшат Ґанеша, прохолодний вітерець, вібрації, Інкарнація, Пуджа (uppercase for the puja to Shri Mataji, lowercase in the Marathi quote «Та пуджа кара!»), and «Нехай Бог благословить усіх вас».
- Language names are lowercase (маратхі, гінді, англійська, французька, санскрит, урду, іврит).
- Quotation marks are «» everywhere, and every dash is a spaced en-dash ` – `.

### Critic Filter
| Source | # | Verdict | Reason |
|--------|---|---------|--------|
| L | 1 | Keep | Ukrainian punctuation puts a comma between adjacent conjunctions («що, якщо») when no second part («то», «так») follows. None follows here. |
| L | 2 | Keep | A run of U+2026 characters is not a Ukrainian punctuation mark. AGENTS.md sets the ellipsis as `...`, which the rest of the file uses (11, 16, 52). The trailing-off is still marked, so no meaning is lost. |
| L | 3 | Keep | A period followed by a lowercase continuation is a punctuation error. The comma keeps the EN paragraph split and the sentence as spoken. Line 25 renders the same sentence with a comma. |
| L | 4 | Keep | In Ukrainian no period is placed after the closing quotation mark when the quote ends in «?». The file already follows this elsewhere (22, 29, 51). |
| L | 5 | Remove | «!!» reproduces the emphatic «!!» of the EN transcript. It is expressive, not an orthography error. |
| L | 6 | Remove | «гнів проти когось» reads as a clarification of «недобре почуття», and the comma closes it. The current punctuation is defensible. |
| L | 7 | Remove | With «кілька» and an animate, active subject, a plural predicate («були») is permitted. Changing it is a style preference. |
| L | 8 | Remove | A negated predicative adjective may be written separately («вони не нормальні»). Both spellings are acceptable. |
| S | 1 | Remove | The EN source itself has two forms: «Poona» (32) and «Pune» (48). The translation keeps each as given, and both are valid Ukrainian forms of the name. |
| S | 2 | Remove | «Сила» is not in the capitalisation table. Each occurrence follows the case of the EN («Divine Power» vs «Divine power»). |
| S | 3 | Remove | The EN capitalises «It» for the Bible on purpose, as reverence. Keeping that is faithful to the source, not an error. |
| S | 4 | Remove | Here dharma means the specific duty of a Hindu. AGENTS.md allows lowercase for specific duties («стрі / раштра / паті дхарма»). |
| S | 5 | Remove | The passage is about Sahaja Yogis becoming gurus. AGENTS.md lists «ви – ґуру» about Sahaja Yogis as lowercase. |
| S | 6 | Remove | This is a specific Deity, Mahalakshmi in Her temple. AGENTS.md («Боги, Божество») allows uppercase for a specific Deity. |
| S | 7 | Remove | The EN capitalises «my Father». It is a noun, not a pronoun, so the pronoun rule for regular people does not apply. The source case is kept. |
| S | 8 | Remove | This is the power of love or anger, i.e. powers in general. AGENTS.md: «шакті» is lowercase for powers in general. |
| S | 9 | Remove | The meaning is ambiguous («it is truth»). AGENTS.md says to follow the EN, which is lowercase. |

### Approved Corrections
| # | Paragraph | Error | Fix |
|---|-----------|-------|-----|
| 1 | 8 | «Це означає, що якщо ми намагаємося…» (missing comma) | «Це означає, що, якщо ми намагаємося…» |
| 2 | 16 | «…понять………….. Цим можна…» (non-standard ellipsis) | «…понять... Цим можна…» |
| 3 | 21 | «…руйнівно для Сахаджа Йоґи.» followed by a lowercase «що…» in 22 | «…руйнівно для Сахаджа Йоґи,» |
| 4 | 48 | «…так добре її вивчити?». «А вимова…» | «…так добре її вивчити?» «А вимова…» |

## Summary

- Language (L): 8 issues found, 4 approved by Critic
- SY Domain (S): 9 issues found, 0 approved by Critic
- Total corrections applied: 4
