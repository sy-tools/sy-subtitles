# Language Review – 1987-12-25_Christmas-Puja-Reach-Completion-of-Your-Realization, 2026-12-21

## Process

The review covered `transcript_uk.txt` (full paragraphed Ukrainian text) using two parallel reviewers (L, S) and one critic filter, following `templates/language_review_template.md`. It checked terminology against `glossary/AGENTS.md` and `glossary/terms_lookup.yaml` and compared the text with `transcript_en.txt`.

"Paragraph" means the line number in `transcript_uk.txt`.

**Tooling note:** The Bash tool failed on every command in this run. The sandbox reported `bwrap: Can't create file at .git/config.lock: Read-only file system`. Because of this, the automated `spylls` hunspell pass (`site/dict/uk_UA` + `site/dict/words_uk.txt`) and the scripted mixed Latin/Cyrillic scan did not run. Spelling, script mixing, dashes (` – `), apostrophes (`’`) and quotation marks (`«»`) were checked by reading the text only.

## Results

### L. Language (Orthography + Grammar + Punctuation)
| # | Paragraph | Error | Context | Fix |
|---|-----------|-------|---------|-----|
| 1 | 40 | Dangling adverbial participle: «переходячи» is the speaker's action, but the subject of the clause is «Вона» (Mary) | «Тож переходячи до Його Матері, Вона була силою, що стояла за цим.» | «Тож якщо перейти до Його Матері, Вона була силою, що стояла за цим.» |
| 2 | 54 | Outdated spelling; the 2019 Правопис has є after a vowel in this root (проєкт, проєкція) | «ментальні проекції на життя» | «ментальні проєкції на життя» |
| 3 | 33 | Euphony і/й between vowel and consonant | «найперше і найголовніше» | «найперше й найголовніше» |
| 4 | 47 | Euphony з/із between consonants | «перстень з Моєї родини» | «перстень із Моєї родини» |
| 5 | 16 | Comma + dash combination | «гріховне життя шокує, – гріхи, які вони чинять» | remove comma |
| 6 | 43 | Awkward placement of «дуже» | «на них дуже справляють враження люди» | «на них справляють дуже велике враження люди» |
| 7 | 41, 56 | «слідувати» + dative possibly a calque | «люди, які слідують Принципу Махалакшмі» | «дотримуються Принципу Махалакшмі» |

### S. SY Domain (Capitalization + Terminology + Consistency)
| # | Paragraph | Error | Context | Fix |
|---|-----------|-------|---------|-----|
| 1 | 31 | Mixed case within one apposition: «реалізації Бога» lowercase, «Самореалізації» uppercase | «досягнення реалізації Бога, Самореалізації» | «Реалізації Бога» |
| 2 | 55 / 60 | «сукшма» left undeclined in 55 but declined («сукшми») in 60 | «таким сукшма» / «культура сукшми» | unify |
| 3 | 7 | Lowercase «його», which might refer to Christ | «принаймні його святкують сьогодні» | «Його» |

### Critic Filter
| Source | # | Verdict | Reason |
|--------|---|---------|--------|
| L | 1 | Keep | A дієприслівниковий зворот must describe an action of the clause's subject. Here the subject is «Вона», so the sentence is ungrammatical in Ukrainian. The fix changes grammar only and keeps all spoken content (AGENTS.md: "the Ukrainian sentence itself must still be correct, natural Ukrainian"). |
| L | 2 | Keep | Current orthography (Правопис 2019, orthographic dictionary) has «проєкція», like «проєкт». «проекції» is the pre-2019 spelling. |
| L | 3 | Remove | Euphony alternation і/й is a recommendation, not a strict norm. This is a style preference. |
| L | 4 | Remove | Euphony alternation з/із is a recommendation. «з» is acceptable here, so this is a style preference. |
| L | 5 | Remove | «, –» is allowed: the comma closes the subordinate clause «що їхнє гріховне життя шокує», and the dash introduces the explanatory part. |
| L | 6 | Remove | Word order is acceptable and close to the spoken original. The change is stylistic only. |
| L | 7 | Remove | СУМ lists «слідувати кому, чому» in the sense «дотримуватися, наслідувати». The usage is correct. |
| S | 1 | Remove | EN has lowercase «God realization, self realization». AGENTS.md says to follow EN when the meaning is ambiguous. «Самореалізація» is uppercase by the Self-Realization rule. The compound «реалізація Бога» is not clearly the same term. This is not a clear error. |
| S | 2 | Remove | The two uses have different syntactic roles. In 55 it is a predicate attribute («такий сукшма», EN «such a sukshma»), and in 60 it is a declinable noun («культура сукшми»). Both forms are valid. |
| S | 3 | Remove | «його» refers to «день» (EN: "at least it is celebrated today"), not to Christ, so lowercase is correct. |

Also checked and confirmed correct (no findings):
- Shri Mataji's pronouns are always uppercase (Я/Мене/Мені/Мій/Моєї/Мої/Тебе).
- Christ's and Mary's singular pronouns are uppercase, and so are the Deity reflexives (Себе/Своє/Своєї), used consistently.
- Lowercase «вони/їх» is used for Christians and Westerners.
- Uppercase: Інкарнація, Пуджа/Пуджі/Пудж (this puja), Святий Дух, Принцип Махалакшмі/Лакшмі, Омкара/Пранава.
- Lowercase дхарма follows EN (allowed by AGENTS.md), and so does lowercase джада таттва (element sense).
- Glossary terms match the glossary: Аґія, мар’яди, тапасья/аскеза, чандан, Махалакшмі, Тукарам, сахаджа йоґів, у Сахаджа Йозі, «Нехай Бог благословить усіх вас», «О Матінко».
- Language names are lowercase («англійська», «у санскриті»).
- Quotation marks are `«»` throughout.
- Dashes are ` – ` throughout.
- Apostrophes are `’` throughout.
- Translator additions «[Аґії]» (21) and «[дорогі речі]» (49), and the spoken roughness in 19, 44, 47 and 51, are kept as they are, per "Fidelity to the Spoken Original".

### Approved Corrections
| # | Paragraph | Error | Fix |
|---|-----------|-------|-----|
| 1 | 40 | «Тож переходячи до Його Матері, Вона була силою…» (dangling дієприслівник) | «Тож якщо перейти до Його Матері, Вона була силою…» |
| 2 | 54 | «проекції» | «проєкції» |

## Summary

- Language (L): 7 issues found, 2 approved by Critic
- SY Domain (S): 3 issues found, 0 approved by Critic
- Total corrections applied: 2
- Automated spelling check (`spylls`) and the mixed-script scan were **not run**, because every Bash command failed with a sandbox error (`.git/config.lock`: read-only file system).
