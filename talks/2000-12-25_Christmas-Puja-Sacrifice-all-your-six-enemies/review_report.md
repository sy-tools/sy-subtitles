# Language Review – 2000-12-25_Christmas-Puja-Sacrifice-all-your-six-enemies, 2000-12-25

## Process

Review of `transcript_uk.txt` (full paragraphed Ukrainian text) using 2 reviewers (L – Language, S – SY Domain) + 1 Critic filter, per `templates/language_review_template.md`. Reference: `transcript_en.txt`, `glossary/AGENTS.md`, `glossary/terms_lookup.yaml`.

"Paragraph" = line number in `transcript_uk.txt`.

Tooling note: the shell was unavailable in this run (sandbox error `bwrap: Can't create file at .git/config.lock: Read-only file system` on every command), so the automated `spylls` hunspell pass and the script-based Latin/Cyrillic check could not be run. The whole text was reviewed by hand. Apostrophes (`’`), dashes (` – `) and quotation marks (`«»`) looked consistent on visual inspection.

## Results

### L. Language (Orthography + Grammar + Punctuation)
| # | Paragraph | Error | Context | Fix |
|---|-----------|-------|---------|-----|
| 1 | 7 | Russianism in spelling: Ukrainian has one «н» (священик, -а) | …катували тогочасні священники. | священики |
| 2 | 13 | «ніхто інші, як» used instead of the affirmative set phrase «не хто інший, як» (Антоненко-Давидович, «Як ми говоримо»); the sense is affirmative (*none else but*) | Це не можуть бути ніхто інші, як сахаджа йоґи. | Це можуть бути не хто інші, як сахаджа йоґи. |
| 3 | 15 | Same error: «нічим іншим, як» in an affirmative statement (no negated verb) should be «не чим іншим, як» | …говорю англійською, нічим іншим, як англійською мовою… | …говорю англійською, не чим іншим, як англійською мовою… |
| 4 | 20 | Comma between the copula «це» and the predicate: a leftover from EN *"is the, one of"*, where the false start is on the article, which Ukrainian doesn't have | Тож смирення – це, один із критеріїв Сахаджа Йоґи. | Тож смирення – це один із критеріїв Сахаджа Йоґи. |
| 5 | 28 | Mismatched brackets: opens with `[`, closes with `)` | [Шрі Матаджі говорить убік мовою гінді) | [Шрі Матаджі говорить убік мовою гінді] |
| 6 | 32 | Comma after the conjunction «Але» with no parenthetical after it: a leftover from EN *"But the, for us"* (false start on the article) | Але, для нас найкраще – те, що… | Але для нас найкраще – те, що… |
| 7 | 45 | Ellipsis set off with a space after «?» (AGENTS.md: no space before an ellipsis); the Ukrainian combined mark is «?..» | Цей? ... Тепер подарунок від Махараштри. | Цей?.. Тепер подарунок від Махараштри. |
| 8 | 9 | Inconsistent у/в alternation: «уживання» earlier, «вживання» here after a vowel | В Індії також поширилося вживання алкоголю. | …поширилося уживання… |
| 9 | 15 | Plural predicate with «більшість» | …більшість присутніх тут людей розуміють лише гінді. | …розуміє… |
| 10 | 30 | Euphony: «і інші» (vowel clash) | …дає людині его, і інші теж женуться… | …его, й інші… |

### S. SY Domain (Capitalization + Terminology + Consistency)
| # | Paragraph | Error | Context | Fix |
|---|-----------|-------|---------|-----|
| 1 | 13 | «атма» is lowercase, but «Атма» is uppercase elsewhere in the text (¶12) and in the glossary | …досягти цієї «атма таттви»… | «Атма Таттви» |
| 2 | 16, 20, 23 | «Божественн-» is uppercase although EN has lowercase *divine* | …був Божественною особистістю…; …Божественною особою, а Божественна особа…; …людини, яка є Божественною особою… | божественн- |
| 3 | 23 | Pronoun for a divine person is lowercase | Для неї багатство чи не багатство… | Для Неї… |
| 4 | 37, 42 | Dialogue label written out in full; the glossary gives the abbreviation «СЙ» | Сахаджа йоґ: … | СЙ: … |

Checks with no findings:
- Shri Mataji pronouns: all uppercase throughout (Я/Мені/Мене/Мій/Моя/Моє/Мою/Свою), including the hypothetical reactions in ¶19 («Чому в Мене цього немає?»).
- Christ pronouns: uppercase throughout (Він/Його/Йому/Нього/Свій/Своїм/Себе).
- Generic and quoted human voices («мені», «я зробив», «я дуже милий») are correctly lowercase.
- Glossary: Аґія / Аґія чакра (declined correctly: Аґію чакру, Аґії чакри), біджа-мантра, Хам, Кундаліні, Атма, Самореалізація / Реалізація, стан свідка, обумовленість, сахаджа йоґ / йоґи / йоґом / йоґами, сахаджа культура, Сахаджа Йоґа / у Сахаджа Йозі, Ґанапатіпуле, Різдвяна Пуджа, Деві Пуджа, Аарті, бхаджан, Боло … кі! Джай!, «Нехай Бог благословить усіх вас» are all consistent with `terms_lookup.yaml`.
- Language names (гінді, англійська, маратхі, іврит) are lowercase.
- Spiritual terms: Дух (Spirit) is uppercase, Інкарнація is uppercase, Пуджа is uppercase for the SY puja, стопи is lowercase for human feet (¶19), and земля is lowercase for the ground (¶10).
- The translator's bracketed additions ([така людина], [мантра], [належно], [сахаджа йоґи], [християнами]) are minimal and correctly placed, per AGENTS.md "Fidelity to the Spoken Original".

### Critic Filter
| Source | # | Verdict | Reason |
|--------|---|---------|--------|
| L | 1 | Keep | Genuine spelling error: «священник» is the Russian form, and standard Ukrainian is «священик» (СУМ, orthographic dictionary). |
| L | 2 | Keep | A real normative error. With «як», the affirmative meaning needs «не хто інший, як». «Ніхто інший» only goes with a negated predicate and no «як». Meaning and fidelity are kept (*none else but Sahaja Yogis*). |
| L | 3 | Keep | Same rule as L2. The statement is affirmative («говорю…»), so «не чим іншим, як» is the correct form. EN content is kept. |
| L | 4 | Keep | Not spoken roughness: the hesitation in EN falls on the article *the*, which Ukrainian lacks. The comma conveys nothing and splits the copula from the predicate, which is a punctuation error. No spoken content changes. |
| L | 5 | Keep | Typographical bracket mismatch in an editorial note, not spoken content. A bracket pair must match. |
| L | 6 | Keep | Same reasoning as L4. A comma after «але» needs a parenthetical after it, and none follows. |
| L | 7 | Keep | Breaks the project orthography rule (no space before an ellipsis). «?..» is the standard Ukrainian combination and keeps both the question and the pause. |
| L | 8 | Remove | The у/в alternation is a recommendation, not a strict rule. «вживання» is not an error. Style. |
| L | 9 | Remove | False positive: «більшість» + genitive plural allows a plural predicate, especially with a plural animate noun. |
| L | 10 | Remove | «і» is allowed after a pause marked by a comma. Euphony preference, not an error. |
| S | 1 | Remove | «atma tattva» is a Sanskrit term quoted in lowercase in EN, in the "essence" sense (compare «прітхві-таттва»). AGENTS.md: when ambiguous, follow EN. Not a capitalized name like «Ґуру Таттва». |
| S | 2 | Remove | Every case refers to Christ as an Incarnation (¶23 is the generic case, but it contrasts with Christ). Capitalization is consistent across the transcript, and AGENTS.md says not to copy EN case. No rule is broken. |
| S | 3 | Remove | ¶23 «людина, яка є Божественною особою» is generic («a person who is a divine person»), not a specific Incarnation. Uppercase pronouns are for individual Incarnations and Shri Mataji only. EN has lowercase *him*. |
| S | 4 | Remove | The glossary abbreviation «СЙ» is for subtitle dialogue. The paragraphed transcript follows EN ("Sahaja Yogi:"), and the full form is correct. |

### Approved Corrections
| # | Paragraph | Error | Fix |
|---|-----------|-------|-----|
| 1 | 7 | священники | священики |
| 2 | 13 | Це не можуть бути ніхто інші, як сахаджа йоґи. | Це можуть бути не хто інші, як сахаджа йоґи. |
| 3 | 15 | нічим іншим, як англійською мовою | не чим іншим, як англійською мовою |
| 4 | 20 | смирення – це, один із критеріїв | смирення – це один із критеріїв |
| 5 | 28 | [Шрі Матаджі говорить убік мовою гінді) | [Шрі Матаджі говорить убік мовою гінді] |
| 6 | 32 | Але, для нас найкраще | Але для нас найкраще |
| 7 | 45 | Цей? ... Тепер | Цей?.. Тепер |

## Summary

- Language (L): 10 issues found, 7 approved by Critic
- SY Domain (S): 4 issues found, 0 approved by Critic
- Total corrections applied: 7

The translation is of high quality overall. Deity pronoun capitalization, glossary terminology, the case of spiritual terms and the translator's bracketed additions are all correct and consistent. The fixes are one spelling error, two misused set phrases («не хто / не чим інший, як»), two stray commas left over from EN article false starts, one mismatched bracket and one ellipsis spacing issue.
