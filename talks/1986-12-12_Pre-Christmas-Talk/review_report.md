# Language Review – 1986-12-12_Pre-Christmas-Talk, 2026-12-21

## Process

Review of `transcript_uk.txt` (full paragraphed Ukrainian text) using 2 reviewers (L, S) + 1 critic filter, per `templates/language_review_template.md`.
Reference: `transcript_en.txt`, `glossary/AGENTS.md`, `glossary/terms_lookup.yaml`.

"Paragraph" = line number in `transcript_uk.txt`.

**Tooling note:** the shell sandbox failed to start in this run (every command failed with
`bwrap: Can't create file at .git/config.lock: Read-only file system`). So the `spylls`
spell check against `site/dict/uk_UA` + `site/dict/words_uk.txt` and the automated mixed
Latin/Cyrillic scan **were not run**. Spelling, apostrophes (`’`), dashes and homoglyphs were
checked by reading only.

## Results

### L. Language (Orthography + Grammar + Punctuation)
| # | Paragraph | Error | Context | Fix |
|---|-----------|-------|---------|-----|
| 1 | 9 | Ellipsis written as the single character `…` (U+2026). The convention is `...` and line 21 already uses `...` | `[Обрив запису] … День нашого приїзду` | `[Обрив запису] ... День нашого приїзду` |
| 2 | 11 | Missing comma between two conjunctions `що` + `хоча`. The subordinate clause can be removed and no `то/але` follows, so a comma is required | `зрозуміти, що хоча Христа розіп’яли, Він живе вічно` | `зрозуміти, що, хоча Христа розіп’яли, Він живе вічно` |
| 3 | 13 | Non-standard colloquial calque `на постійно` (*на* + adverb) | `купити кілька наметів на постійно` | `купити кілька наметів назовсім` |
| 4 | 14 | Word used as a mention in the nominative after `означає`, without quotation marks | `а дівчина означає діва`; `це означає діва`; `«Каньяка», означає діва` | `означає «діва»` |
| 5 | 17 | `ставлення` can be read as "attitude" | `займетеся тим ставленням наметів` | `встановленням наметів` |
| 6 | 21 | Extra comma before a single `і` joining homogeneous predicates (no new subject after `і`) | `насолоджується сам собою, і ні про що не переймається` | `насолоджується сам собою і ні про що не переймається` |
| 7 | 22 | Sentence at the end of the paragraph has no closing punctuation | `Нехай Бог благословить усіх вас` | `Нехай Бог благословить усіх вас.` |
| 8 | 31 | Missing comma after `які` before the embedded subordinate clause with `щойно` ("as soon as"). Without it, `щойно` reads as "just now" and `одразу розквітають` is left hanging | `людей, які щойно відмовляються від таких людей, одразу розквітають` | `людей, які, щойно відмовляються від таких людей, одразу розквітають` |
| 9 | 33 | і/й alternation: `й` preferred after a vowel | `до змії і кажете` | `до змії й кажете` |

### S. SY Domain (Capitalization + Terminology + Consistency)
| # | Paragraph | Error | Context | Fix |
|---|-----------|-------|---------|-----|
| 1 | 21 | `terms_lookup.yaml` (Sahaj / Sahaja) says the case of «сахаджа» follows the original. The EN has `Sahaja life` (uppercase) twice; the UK has lowercase | `ми маємо вести сахаджа життя. Той, хто веде сахаджа життя` | `Сахаджа життя` (both) |
| 2 | 9 / 21 | Mixed ellipsis styles in one transcript (`…` in line 9, `...` in line 21) | `[Обрив запису] … День` / `Деякі... Ця` | Use `...` throughout (same fix as L1) |
| 3 | 14, 30, 32 | Glossary entry `Realized Soul → Реалізована Душа`; EN has `Realized soul(s)` | `реалізованими душами`, `реалізованою душею`, `реалізовані душі` | `Реалізован… Душ…` |
| 4 | 12 | Possible capitalization of a nationality adjective | `на ім’я Англійського Трасту` | `англійського Трасту` |
| 5 | 30 | Latin-script word in Cyrillic text, plus `[sic]`, which is not in the EN | `І NovelAI [sic] вважає` | Check against the EN |

Also checked, no issues found:
- Shri Mataji pronouns are uppercase throughout (Я / Мене / Мені / Моє / Мою / Моєї / Свою).
- Christ's pronouns are uppercase (Він / Його / Йому / Нього; `Мені` in His quote).
- People (Hitler, Haile Selassie, Gavin, the Magi) have lowercase pronouns.
- Glossary terms are correct: Сахаджа Йоґа / у Сахаджа Йозі, сахаджа йоґи / йоґів, бандхан / у бандхані, вібрації, Самореалізація / Реалізація, Брахма, Веди, Шастри, Різдвяна Пуджа, [Бхаджан Шрі Ґанеші] (dative), Царство Боже, обумовленості, протокол, одержимість, его, «бхутівські».
- The language name `англійська` in the header is lowercase.
- Quotation marks are `«»` only; dashes are ` – `.

### Critic Filter
| Source | # | Verdict | Reason |
|--------|---|---------|--------|
| L | 1 | Keep | `glossary/AGENTS.md` sets `...` as the ellipsis. The transcript mixes `…` and `...` (see S2). The space before is right: this is a leading ellipsis after a bracketed note |
| L | 2 | Keep | Ukrainian punctuation rule: a comma goes between `що` and `хоча` when the inner clause can be dropped ("зрозуміти, що Він живе вічно") and no `то/але` follows. A real error |
| L | 3 | Keep | `на постійно` is a colloquial calque, not standard Ukrainian. `назовсім` keeps the meaning of EN *permanently* (buy the tents for good instead of renting) |
| L | 4 | Remove | Metalinguistic use: the word is cited in its dictionary form, the same way as EN `girl means a virgin`. The meaning is clear and the usage is consistent in all three places. Adding quotes is a style choice |
| L | 5 | Remove | The dictionary (СУМ) lists `ставлення` as the action noun of `ставити` as well as "attitude". With `наметів` the meaning is clear. A style preference |
| L | 6 | Keep | `Щасливий…, насолоджується… і ні про що не переймається` are homogeneous predicates with one subject. A single `і` between the last two takes no comma. A real error |
| L | 7 | Keep | A Ukrainian sentence needs closing punctuation. The glossary note on «Нехай Бог благословить усіх вас» only makes `!` follow the original (EN has none), so a full stop is right |
| L | 8 | Keep | A subordinate clause inside the relative clause must be set off by commas. The missing comma also makes `щойно` misleading (it reads as "just now" instead of "as soon as") |
| L | 9 | Remove | Euphony preference. `і` between a vowel and a consonant is not an error |
| S | 1 | Keep | Explicit glossary rule for «сахаджа»: "регістр за оригіналом" (the case follows the original). EN `Sahaja life` is uppercase. Line 11 (`життя сахаджа`, EN `life of sahaj`) stays lowercase |
| S | 2 | Keep (merged) | Same change as L1, applied once |
| S | 3 | Remove | The glossary lists both `Реалізована Душа / реалізована душа`. `AGENTS.md` says not to copy the EN case for spiritual terms. The UK uses lowercase consistently in all three places |
| S | 4 | Remove | Not a language name. `Англійський Траст` is used as the name of the national trust (EN `English Trust`, both words capitalized), so a capital is acceptable |
| S | 5 | Remove | `NovelAI` is the word in the EN transcript. Under "Fidelity to the Spoken Original" it stays as transcribed. `[sic]` is a translator's bracketed addition, and the template forbids "repairing" these. (Note for editors: the EN source probably has a transcription error here.) |

### Approved Corrections
| # | Paragraph | Error | Fix |
|---|-----------|-------|-----|
| 1 | 9 | `[Обрив запису] … День` (character `…`, inconsistent style) | `[Обрив запису] ... День` |
| 2 | 11 | `зрозуміти, що хоча Христа розіп’яли, Він живе вічно` | `зрозуміти, що, хоча Христа розіп’яли, Він живе вічно` |
| 3 | 13 | `купити кілька наметів на постійно` | `купити кілька наметів назовсім` |
| 4 | 21 | `ми маємо вести сахаджа життя. Той, хто веде сахаджа життя` | `ми маємо вести Сахаджа життя. Той, хто веде Сахаджа життя` |
| 5 | 21 | `насолоджується сам собою, і ні про що не переймається` | `насолоджується сам собою і ні про що не переймається` |
| 6 | 22 | `Нехай Бог благословить усіх вас` (no closing punctuation) | `Нехай Бог благословить усіх вас.` |
| 7 | 31 | `людей, які щойно відмовляються від таких людей, одразу розквітають` | `людей, які, щойно відмовляються від таких людей, одразу розквітають` |

## Summary

- Language (L): 9 issues found, 6 approved by Critic
- SY Domain (S): 5 issues found, 2 approved by Critic (S2 is the same change as L1)
- Total corrections applied: 7 (8 changes in the text: correction 4 covers two words)
- Not run: the automated `spylls` spell check and the Latin/Cyrillic homoglyph scan (shell sandbox unavailable in this run)
