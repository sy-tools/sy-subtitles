# Language Review – 1991-12-24_Christmas-Puja, 2026-12-21

## Process

Reviewed `transcript_uk.txt` (Christmas Puja, Ganapatipule, 24.12.1991) against `transcript_en.txt`, using 2 reviewers (L – Language, S – SY Domain) plus 1 critic filter, per `templates/language_review_template.md`, `glossary/AGENTS.md` and `glossary/terms_lookup.yaml`.

Paragraph numbering: ¶1 = the first paragraph of the talk body (file line 6). The file line is given in brackets (l. N).

**Tooling note:** the Bash tool failed at sandbox start in this run (`bwrap: Can't create file at .git/config.lock: Read-only file system`). Because of that, the automated spylls/hunspell check (`site/dict/uk_UA` + `site/dict/words_uk.txt`) and a scripted Latin/Cyrillic homoglyph scan **were not run**. Spelling, word forms and character usage were checked manually.

## Results

### L. Language (Orthography + Grammar + Punctuation)
| # | Paragraph | Error | Context | Fix |
|---|-----------|-------|---------|-----|
| L1 | ¶4 (l. 9) | Missing comma where the conjunction «що» meets a subordinate clause (no «то» follows) | «цієї речі, що хоч би що відбувалося, ми повинні» | «що, хоч би що відбувалося, ми повинні» |
| L2 | ¶5 (l. 10) | Missing comma where «що» meets «коли» | «Воно означає, що коли щось відбувається, вам слід» | «що, коли щось відбувається, вам слід» |
| L3 | ¶8 (l. 13) | Missing comma where «що» meets «коли» | «така прекрасна, що коли якась жінка гарно ходить, її називають» | «що, коли якась жінка гарно ходить, її називають» |
| L4 | ¶9 (l. 14) | Missing comma where «що» meets «коли» | «ви також знаєте, що коли ваша ліва сторона слабне, пам’ять підводить» | «що, коли ваша ліва сторона слабне, пам’ять підводить» |
| L5 | ¶11 (l. 16) | Question mark after an indirect question in a declarative sentence | «Ним Він записує, що ви за людина?» | «…що ви за людина.» |
| L6 | ¶18 (l. 23) | Inserted concessive clause after the correlative «то» not set off on the left | «то хоч би що там було, воно має бути в чистому вигляді» | «то, хоч би що там було, воно має бути» |
| L7 | ¶19 (l. 24) | Missing comma where «що» meets «коли» | «в тому, що коли якийсь ракшаса чи зло тривожить вас … , Він – Ґанапаті» | «в тому, що, коли якийсь ракшаса…» |
| L8 | ¶20 (l. 25) | «покров» possibly a Russism (vs «покрив») | «накинули на вас покров захисту» | «покрив захисту» |
| L9 | ¶21 (l. 26) | Missing comma where «і» meets a removable subordinate clause | «і щойно вона затремтить, вони дізнаються про це» | «і, щойно вона затремтить, вони дізнаються» |
| L10 | ¶27 (l. 32) | Missing comma where «і» meets a removable subordinate clause | «Сидить пан Канцлер, і доки Він не засвідчить, Кундаліні не підніметься» | «і, доки Він не засвідчить, Кундаліні» |
| L11 | ¶32 (l. 37) | Missing comma where «що» meets «який» (no «то» follows) | «Я завжди думаю, що який час призначено для нас, саме тоді й відбудеться Пуджа» | «що, який час призначено для нас, саме тоді» |
| L12 | ¶32 (l. 37) | Missing comma where «що» meets «якщо» (no «то» follows) | «ви дізнаєтеся, що якщо ви не служите часу, Сахаджа Йоґу можна поширити» | «що, якщо ви не служите часу, Сахаджа Йоґу» |

### S. SY Domain (Capitalization + Terminology + Consistency)
| # | Paragraph | Error | Context | Fix |
|---|-----------|-------|---------|-----|
| S1 | ¶13 (l. 18) | «Земля» capitalised where it means the planet (gravity) | «все прямує до Землі через гравітацію» (×3 in ¶13) | «до землі» |
| S2 | ¶15 (l. 20) | Plural deity pronoun (Shiva and Devi) capitalised mid-sentence; «Власного» capitalised only because it copies the EN «Own» | «Він кладе Їхнього Власного Сина, Шрі Картікейю, під Її Стопи» | «їхнього власного Сина» |

### Critic Filter
| Source | # | Verdict | Reason |
|--------|---|---------|--------|
| L | L1 | Keep | Two connectors meet («що» + «хоч би що»), and the clause is not followed by «то/так». The comma is required. |
| L | L2 | Keep | Same rule («що» + «коли»). |
| L | L3 | Keep | Same rule. Here «що там, де» elsewhere is correct because «там» is not a conjunction, but «що коли» is not covered by that exception. |
| L | L4 | Keep | Same rule. |
| L | L5 | Remove | Not a clear error. The phrase «що ви за людина» is also the form of a direct question, and it opens a run of direct questions that the EN also punctuates with «?». This reproduces the spoken question list, so changing it would be a style choice. |
| L | L6 | Keep | The concessive clause is embedded in the main clause, which starts with «то», so it needs commas on both sides. The translator already did this correctly in ¶12 («то, як скрипить несправний магнітофон, так само…»), so this is an inconsistency. |
| L | L7 | Keep | Same rule as L2. |
| L | L8 | Remove | False positive. «покров» is a Ukrainian dictionary word (СУМ: «покривало; захист, заступництво», as in «під покровом ночі»). It fits «покров захисту». |
| L | L9 | Keep | When «і» meets «щойно» and the subordinate clause can be removed without rebuilding the sentence, the comma is required. The translator applies this rule elsewhere in the same text (¶40: «і, оскільки Христос є Інкарнацією…»). |
| L | L10 | Keep | Same rule as L9. |
| L | L11 | Keep | Same rule as L2 («що» + «який», no «то»). The awkward correlation «який час … тоді» comes from the spoken original and is kept. |
| L | L12 | Keep | Same rule as L2. |
| S | S1 | Remove | The glossary's Земля rule gives uppercase where the EN capitalises «Earth» deliberately and consistently, and it says to follow the EN when the case is ambiguous. The EN writes «the Earth» all three times in this paragraph, so the uppercase is justified. |
| S | S2 | Keep | AGENTS.md says plural pronouns for Incarnations or Deities are lowercase mid-sentence. The text already follows this elsewhere («вони» for the ganas, «їхніх якостей»). «Власного» is only capitalised because it copies the EN «Own»; the deity-pronoun rule does not cover ordinary adjectives, and the case should match the now-lowercase pronoun. «Сина» stays capitalised as a reverent reference to a Deity, Kartikeya. |

### Approved Corrections
| # | Paragraph | Error | Fix |
|---|-----------|-------|-----|
| 1 | ¶4 (l. 9) | «що хоч би що відбувалося, ми» | «що, хоч би що відбувалося, ми» |
| 2 | ¶5 (l. 10) | «Воно означає, що коли щось відбувається» | «Воно означає, що, коли щось відбувається» |
| 3 | ¶8 (l. 13) | «така прекрасна, що коли якась жінка» | «така прекрасна, що, коли якась жінка» |
| 4 | ¶9 (l. 14) | «ви також знаєте, що коли ваша ліва сторона» | «ви також знаєте, що, коли ваша ліва сторона» |
| 5 | ¶15 (l. 20) | «Їхнього Власного Сина» | «їхнього власного Сина» |
| 6 | ¶18 (l. 23) | «то хоч би що там було, воно» | «то, хоч би що там було, воно» |
| 7 | ¶19 (l. 24) | «в тому, що коли якийсь ракшаса» | «в тому, що, коли якийсь ракшаса» |
| 8 | ¶21 (l. 26) | «і щойно вона затремтить, вони» | «і, щойно вона затремтить, вони» |
| 9 | ¶27 (l. 32) | «і доки Він не засвідчить, Кундаліні» | «і, доки Він не засвідчить, Кундаліні» |
| 10 | ¶32 (l. 37) | «думаю, що який час призначено для нас» | «думаю, що, який час призначено для нас» |
| 11 | ¶32 (l. 37) | «дізнаєтеся, що якщо ви не служите часу» | «дізнаєтеся, що, якщо ви не служите часу» |

### Verified as correct (no change)
- **Shri Mataji's pronouns:** always uppercase (Я, Мені, Мене, Мою). Yogis' quoted speech is lowercase («Мати, я не знаю, як я врятувався»).
- **Deity pronouns:** uppercase for Ganesha, Christ, Devi, Shiva, Hanuman and Kundalini (Він/Його/Йому/Свій; Вона/Її), including relative pronouns (Той, Хто; Та, Яка; Який; Яка). Lowercase for the elephant («йому під ноги»), the ganas («вони постійно працюють») and plural «їхніх якостей».
- **Glossary terms:** Шрі Ґанеша, declined Ґанеші/Ґанешу throughout, with genitive plural «[8 Ґанеш]». Also: Маха Ґанапаті, Ґанапатіпуле, у Сахаджа Йозі / Сахаджа Йоґу / Сахаджа Йоґою, сахаджа йоґ / сахаджа йоґом, Парамчайтанья, Картікейю, Равана, Шрі Рама, ракшаси, ґани, Аґії чакрі, Сахасрарі, Самореалізацію, реалізована душа, сприятливість, Деві Пуджу, Різдвяна Пуджа, «Нехай Бог благословить усіх вас!».
- **Capitalisation of spiritual terms by meaning:**
  - Пуджа: uppercase for the pujas in Sahaja Yoga; lowercase for the temple pujas of the crowds (¶2, ¶35) and the ritualistic «робимо пуджу цьому [богові]» (¶36).
  - Інкарнація, Істина (seeking the absolute Truth), Стопи («під Її Стопи») and Принцип Ґанеші are uppercase.
  - «мертві духи», «хибних ґуру» and «правда в тому» are lowercase.
- **Language names are lowercase:** «мовою маратхі», «англійською».
- **Typography:** «» quotes at all levels, ` – ` en-dash with spaces, ’ apostrophe, no ellipses.
- **Rough spots kept on purpose because they reproduce the spoken original:**
  - «Важлива якість слона … вони все роблять повільно»
  - «Тож ось що Він зробив: Він кладе…»
  - «ваші діти – про все це піклуються вони»
  - «Це Він сказав, є цілий вірш»
  - the unquoted direct speech in ¶16 and ¶32

## Summary

- Language (L): 12 issues found, 10 approved by Critic
- SY Domain (S): 2 issues found, 1 approved by Critic
- Total corrections applied: 11
- Not run: automated spylls spelling check and scripted Latin/Cyrillic scan. The Bash sandbox failed to start, so these checks were done manually.
