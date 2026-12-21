# Language Review – 1996-12-25_Christmas-Puja-The-Mothers-Culture, 2026-12-21

## Process

Reviewed `transcript_uk.txt` against `transcript_en.txt` using 2 reviewers (L, S) + 1 critic filter, per `templates/language_review_template.md`, `glossary/AGENTS.md` and `glossary/terms_lookup.yaml`.

Paragraph numbering: ¶1 = the talk body (line 9 – the whole talk is one paragraph), ¶2 = the closing line (line 10). Header lines 1–8 were checked as well and had no issues.

Tooling note: the shell was unusable in this run. Every command failed at sandbox start-up with `bwrap: Can't create file at .git/config.lock: Read-only file system`. So the automated `spylls`/hunspell pass and the scripted Latin/Cyrillic mixed-character scan could not run. Spelling, apostrophes (`’`), dashes and mixed characters were checked by reading the text instead. Afterwards, an exact-match lookup confirmed that no `священн-` forms remain.

## Results

### L. Language (Orthography + Grammar + Punctuation)
| # | Paragraph | Error | Context | Fix |
|---|-----------|-------|---------|-----|
| 1 | ¶1 | Spelling: Ukrainian norm is «священик» (single н); «священник» is a Russian form | «вбито так званими християнськими священниками» | священиками |
| 2 | ¶1 | Spelling: same as #1 | «як діяла ця католицька церква, і що робили священники» | священики |
| 3 | ¶1 | Spelling: same as #1 | «А нібито священники.» | священики |
| 4 | ¶1 | Spelling: same as #1 | «Просто якийсь священник приносив трохи води» | священик |
| 5 | ¶1 | Missing comma where two conjunctions meet («що» + «якщо»), with no «то» following | «І Я сказала б, що якщо вони не віддали належного народженню Христа, це можна зрозуміти.» | що, якщо вони |
| 6 | ¶1 | Missing comma before the repeated disjunctive conjunction «чи … чи» | «читати великі лекції чи писати книжки чи щось таке» | писати книжки, чи щось таке |
| 7 | ¶1 | Extra period after a closing quotation mark when the quote already ends with «!» (the text handles this correctly elsewhere: «…грошей!»», «…і крапка!»») | «вони приходять і сідають – «ха-а!».» | «ха-а!» |
| 8 | ¶1 | The sentence has no closing period; the period sits inside the parenthetical remark that is attached to it | «махараштрійці сидять разом (Мати коротко говорить мовою маратхі.) Потім» | (Мати коротко говорить мовою маратхі). Потім |
| 9 | ¶1 | Capitalization: the adjective «різдвяний» is lowercase («різдвяний день» is not a holiday's proper name; only «Різдво» is capitalized) | «У Різдвяний день Я маю сказати одне» | У різдвяний день |
| 10 | ¶1 | Euphony (у/в alternation) at sentence start | «Все ж ми маємо сподіватися» | Усе ж |
| 11 | ¶1 | Mixed number agreement in a series of «хто» clauses (plural «народжені», then singular «отримав», «оснащений», «з’єднаний») | «Ви, хто народжені двічі, хто отримав своє Самопізнання…» | хто народжений двічі |
| 12 | ¶1 | Period after a parenthetical remark that follows «!» | «що ви не повірите! (Шрі Матаджі коротко говорить мовою гінді).» | (Шрі Матаджі коротко говорить мовою гінді.) |

### S. SY Domain (Capitalization + Terminology + Consistency)
| # | Paragraph | Error | Context | Fix |
|---|-----------|-------|---------|-----|
| 1 | ¶1 | Pronoun capitalization: Shri Mataji is addressing the audience (ordinary people, plural), inside a mid-sentence dash insertion, so it should be lowercase. Uppercase «Ви» is only correct in quotes where devotees address Shri Mataji | «…як щось дуже велике... (оплески) – Ви не дали Мені закінчити речення – якщо ви станете…» | – ви не дали Мені |
| 2 | ¶1 | Inconsistent case of «антихрист» within one sentence, with the same meaning both times | «Вони описують: оцей – антихрист, той тип – Антихрист.» | оцей – Антихрист |
| 3 | ¶1 | Possible «Істина» (absolute Truth) written lowercase | «присвятили себе Сахаджа Йозі, істині та любові» | Істині |

Verified as correct (no finding): Shri Mataji's pronouns (Я/Мені/Мене/Мій/Моя/Себе) are uppercase throughout. Christ's singular pronouns (Він/Його/Йому/Нього/Своїм) are uppercase. «Incarnations» in the plural is «вони», lowercase. «Інкарнація», «Реалізація» (Self-Realization sense), «Пуджа» (a puja to Shri Mataji), «Стіп» (Shri Mataji's Feet), «Матері» (divine sense, lowercase «матерями» for nuns) and «Божественної Любові» are all correctly capitalized. Glossary forms are correct: Аґія чакра, Кундаліні, Джаґруті, Парамчайтанья, Аді Шакті, ракшаси, пуджарі (lowercase), бхумі, сахаджа йоґ / сахаджа йоґи / сахаджа йоґа (gen./acc.), and Сахаджа Йозі in the locative and dative. «сахадж» / «Сахадж» follows the EN case, as the glossary allows. Language names are lowercase (мовою маратхі, мовою гінді, на санскриті). The heading «Різдвяна Пуджа» and the closing «Нехай Бог благословить усіх вас» match the glossary. Translator's additions in square brackets ([вони], [їх], [їм], [людей], [там], [Мир], [було б], [Це], [вони], [етикетку з написом], [щоб ви], [чи]) are legitimate and were left as they are.

### Critic Filter
| Source | # | Verdict | Reason |
|--------|---|---------|--------|
| L | 1 | Keep | «священник» is not the literary Ukrainian norm (СУМ, Орфографічний словник: «священик»). This is a real spelling error |
| L | 2 | Keep | Same as L1 |
| L | 3 | Keep | Same as L1 |
| L | 4 | Keep | Same as L1 |
| L | 5 | Keep | Standard punctuation rule: two adjacent conjunctions take a comma between them unless the second part of the compound conjunction («то», «так») follows. Here none follows |
| L | 6 | Keep | Repeated «чи … чи» between homogeneous members needs a comma before the second «чи». The translator applies this rule elsewhere in the same text («до Бразилії, чи до Чилі, чи до Аргентини») |
| L | 7 | Keep | When a quote that ends a sentence carries its own «!», no period follows the closing quotation mark. The text is otherwise consistent with this rule |
| L | 8 | Keep | The main sentence was left without a closing period. The remark belongs inside that sentence, so its period goes after the bracket |
| L | 9 | Keep | Orthographic capitalization: derived adjectives are lowercase (різдвяний, як різдвяні свята). «Різдвяний день» is not a proper name. This is not a style choice |
| L | 10 | Remove | The у/в alternation is a euphony recommendation. «Все ж» at the start of a sentence is normal, accepted Ukrainian, so this is a style preference, not an error |
| L | 11 | Remove | With «ви, хто …» both plural and singular predicates are grammatical. The uneven series reflects the spoken enumeration and is not an error |
| L | 12 | Remove | A transcript annotation placed after a finished sentence (which ends with «!»). The form mirrors the EN annotation and leaves no sentence unterminated. This is an annotation convention, not a punctuation error |
| S | 1 | Keep | Per `glossary/AGENTS.md`, ordinary people always take lowercase pronouns except at the start of a sentence. A dash insertion in the middle of a sentence starts lowercase. Here the uppercase «Ви» misreads as addressing Shri Mataji |
| S | 2 | Remove | The meaning («the Antichrist» as a title vs. as a common noun) is genuinely ambiguous. `glossary/AGENTS.md` says to follow the EN case in that situation, and the EN has the same mix («he is the antichrist, that fellow is the Antichrist») |
| S | 3 | Remove | «to truth and to love» is lowercase in the EN and is not clearly the absolute Truth (Sat). Since it is ambiguous, follow the EN, so lowercase is acceptable |

No conflicts between L and S suggestions.

### Approved Corrections
| # | Paragraph | Error | Fix |
|---|-----------|-------|-----|
| 1 | ¶1 | священниками | священиками |
| 2 | ¶1 | і що робили священники | і що робили священики |
| 3 | ¶1 | А нібито священники. | А нібито священики. |
| 4 | ¶1 | якийсь священник | якийсь священик |
| 5 | ¶1 | Я сказала б, що якщо вони | Я сказала б, що, якщо вони |
| 6 | ¶1 | писати книжки чи щось таке | писати книжки, чи щось таке |
| 7 | ¶1 | «ха-а!». | «ха-а!» |
| 8 | ¶1 | (Мати коротко говорить мовою маратхі.) Потім | (Мати коротко говорить мовою маратхі). Потім |
| 9 | ¶1 | У Різдвяний день | У різдвяний день |
| 10 | ¶1 | (оплески) – Ви не дали Мені | (оплески) – ви не дали Мені |

## Summary

- Language (L): 12 issues found, 9 approved by Critic
- SY Domain (S): 3 issues found, 1 approved by Critic
- Total corrections applied: 10
