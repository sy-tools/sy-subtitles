# Language Review – 1989-12-25_Christmas-Puja-You-Have-Christ-Before-You, 2026-12-21

## Process

Reviewed `transcript_uk.txt` (full paragraphed Ukrainian text) using 2 reviewers (L, S) + 1 critic filter, per `templates/language_review_template.md`, against `transcript_en.txt`, `glossary/AGENTS.md` and `glossary/terms_lookup.yaml`.

Paragraph numbering: ¶1 is the first body paragraph («Сьогодні ми зібралися тут…»). The file line number is in brackets (¶N = line N+6).

**Tooling note:** the Bash sandbox failed on every command (`bwrap: Can't create file at .../.git/config.lock: Read-only file system`). So the `spylls` hunspell pass (`site/dict/uk_UA` + `site/dict/words_uk.txt`) and a scripted mixed Latin/Cyrillic scan **could not be run**. Spelling, mixed-script and punctuation checks were done by reading the whole text word by word. No misspellings were found.

## Results

### L. Language (Orthography + Grammar + Punctuation)
| # | Paragraph | Error | Context | Fix |
|---|-----------|-------|---------|-----|
| 1 | ¶12 (l.18) | Missing comma between two adjacent conjunctions (*що* + *щойно*) where no correlative *то* follows. The subordinate clauses are also not closed before the main clause. | І проблема в тому, що щойно запускається система шлюбів, щойно щось починається – о, це стає таким важливим. | І проблема в тому, що, щойно запускається система шлюбів, щойно щось починається, – о, це стає таким важливим. |
| 2 | ¶12 (l.18) | Wrong verb form in an attributive clause with the correlative *такого … щоб*. This construction needs a finite past-tense verb (*немає такого, щоб жив*), not an infinitive. | немає нікого такого, щоб, припустімо, коли [шлюб] закінчився, жити без шлюбу, – вони не можуть цього | …коли [шлюб] закінчився, жив без шлюбу, – … |
| 3 | ¶14 (l.20) | Missing comma between two adjacent subordinating conjunctions (*адже* + *якщо*); no *то* follows (compare ¶11: «бо, якщо подивитися,»). | адже якщо ви просто приймете саньясу, не пройшовши через це подружнє життя, ви можете бути дуже лицемірними | адже, якщо ви просто приймете саньясу, … |
| 4 | ¶28 (l.34) | Comma + dash with nothing that calls for the comma: no subordinate clause or parenthetical is being closed. Two clauses joined without a conjunction take either a comma or a dash, not both. | Хай росіяни приходять, – слава Богу, цього разу це так чи інакше зупинилося. | Хай росіяни приходять – слава Богу, цього разу… |
| 5 | ¶6 (l.12) | Timestamp «4:00» stuck to the end of the sentence with no space | …близькими до Христа.4:00 | remove «4:00» |
| 6 | ¶20 (l.26) | Euphony: *з* between two consonants (*Тож з великої*); elsewhere the text uses *із* in this position | Тож з великої нагоди народження Христа | Тож із великої нагоди |

### S. SY Domain (Capitalization + Terminology + Consistency)
| # | Paragraph | Error | Context | Fix |
|---|-----------|-------|---------|-----|
| 1 | ¶14 (l.20) | «Пуджу» is uppercase, but the EN has lowercase *any puja* | Він не важливіший за будь-яку Пуджу | будь-яку пуджу |

Checked with no issues found:
- **Shri Mataji pronouns:** always uppercase: Я, Мене, Мені, Мою, зі Мною, у Мене. All feminine agreement is correct (попросила б, витягла, заміжня…). Quoted speech of yogis stays lowercase («моїм шлюбом», «Моя дружина»).
- **Christ pronouns:** Він/Його/Собі/Своє, and «Ти (Ісус Христос)», are uppercase.
- **Glossary terms:**
  - Інкарнацією Шрі Ґанеші (genitive Ґанеші), поклонитися Ґанеші
  - Сахаджа Йоґа / у Сахаджа Йозі
  - сахаджа йоґи / йоґам / йоґів / йоґами, сахаджа йоґиня, сахаджа йоґ (lowercase, no hyphen)
  - Кундаліні, вібраціями, сходження, обумовленість, тапасьї (тапасья)
  - Святого Духа, Царства Божого
  - Різдвяна Пуджа
  - «Нехай Бог благословить вас.» (EN has no *all*) and «Нехай Бог благословить усіх вас.»
- **Other capitalization and naming:**
  - «на цю землю» is lowercase, following the EN, as the glossary prescribes for this ambiguous case.
  - «Матері» (Mary) and «від Непорочної» are uppercase.
  - Caste and ethnic words are lowercase: брахман, маратхі, росіян.
  - Language names are lowercase: англійська, українська.
- **Typography:** «» quotes, ` – ` dashes, `...` ellipses, `’` apostrophe and hyphenated reduplications (дрібних-дрібних, дуже-дуже) are used consistently.

## Critic Filter
| Source | # | Verdict | Reason |
|--------|---|---------|--------|
| L | 1 | Keep | Genuine punctuation error. When two conjunctions meet and no *то/так* follows, a comma goes between them. The «щойно…» clauses come before the main clause and must be closed by a comma. The translator's dash is kept, giving ` , – `, the same pattern used correctly in ¶8, ¶17 and ¶21. Content is unchanged. |
| L | 2 | Keep | Genuine grammar error. After a correlative (*такого*), *щоб* starts an attributive clause, and that clause takes the past-tense form (cf. «немає такої людини, щоб не помилялася»). The infinitive reads as a broken purpose clause. Changing one verb form fixes the Ukrainian. Content, the spoken roughness and the bracketed addition all stay intact. |
| L | 3 | Keep | Genuine punctuation error. It is the same two-conjunctions rule, and the translator applies it in ¶11 («бо, якщо подивитися,»). |
| L | 4 | Keep | Genuine punctuation error. A comma + dash needs the comma to be required by structure, and here nothing is being closed. The ` , – ` in ¶27 («не було релігії, – вони») is correct because there the comma closes a relative clause. |
| L | 5 | Remove | The timestamp is copied exactly from `transcript_en.txt` («Christ.4:00»). It is a source-transcript artifact, not a translation error. Removing it only in the UK file would make the two files drift apart, so it should be fixed in the source first. |
| L | 6 | Remove | Euphony alternation (з/із, like у/в and і/й) is a stylistic recommendation, and the text is not policed for it anywhere else. «з нагоди» is also a set phrase. Trivial. |
| S | 1 | Remove | False positive. `glossary/AGENTS.md`: case follows meaning, so do not copy the EN case (*puja* is lowercase in most EN occurrences). A puja in Sahaja Yoga, offered to Shri Mataji or a Deity, is uppercase. |

## Approved Corrections
| # | Paragraph | Error | Fix |
|---|-----------|-------|-----|
| 1 | ¶12 (l.18) | що щойно запускається система шлюбів, щойно щось починається – о, | що, щойно запускається система шлюбів, щойно щось починається, – о, |
| 2 | ¶12 (l.18) | коли [шлюб] закінчився, жити без шлюбу, – | коли [шлюб] закінчився, жив без шлюбу, – |
| 3 | ¶14 (l.20) | адже якщо ви просто приймете саньясу | адже, якщо ви просто приймете саньясу |
| 4 | ¶28 (l.34) | Хай росіяни приходять, – слава Богу, | Хай росіяни приходять – слава Богу, |

## Summary

- Language (L): 6 issues found, 4 approved by Critic
- SY Domain (S): 1 issue found, 0 approved by Critic
- Total corrections applied: 4
- Not run: the automated `spylls` spelling pass and the mixed-script scan, because the shell sandbox failed. The checks were done by reading the text instead.
