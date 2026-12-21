# Language Review – 1981-12-25_Christmas-Puja-You-Have-To-Be-Peaceful, 2026-12-21

## Process

`transcript_uk.txt` was reviewed by 2 reviewers (L and S) and then filtered by 1 Critic, following `templates/language_review_template.md`. The references were `transcript_en.txt`, `glossary/AGENTS.md` and `glossary/terms_lookup.yaml`.

**Paragraph numbering:** "Paragraph" means the line number in `transcript_uk.txt`. Each paragraph is one line, so the numbers match the file.

**Tooling note:** the shell sandbox failed on every command (`bwrap: Can't create file at .git/config.lock: Read-only file system`). Because of this, the automated spylls/hunspell check and a byte-level scan for Latin/Cyrillic homoglyphs **could not be run**. The spelling review was done by hand. Unusual words were checked against `site/dict/words_uk.txt` (for example, `еволюціонованими`, `бадшах`, `челшем` and `раулбаї` are listed there). Apostrophes (’), en-dashes ( – ), «» quotation marks and `...` ellipses were checked by eye only.

## Results

### L. Language (Orthography + Grammar + Punctuation)
| # | Paragraph | Error | Context | Fix |
|---|-----------|-------|---------|-----|
| L1 | 38 | Missing comma between the conjunction «що» and the adverbial-participle phrase it introduces. The phrase is closed by «, –» but never opened. The same text gets this right elsewhere: ¶26 «що, роблячи…», ¶53 «що, святкуючи…» | Ви думаєте, що виправдовуючи свої его, … | Ви думаєте, що, виправдовуючи свої его, … |
| L2 | 111 | The degree adverb «занадто» cannot quantify a noun. The quantity needs «забагато» (EN *too much softening* is grammatical, so the error is in the translation) | Це вже занадто пом’якшення [сміх]. | Це вже забагато пом’якшення [сміх]. |
| L3 | 23 | Transliteration: final English *-s* in *Gardens* is conventionally rendered «-с» in Ukrainian (Кью-Ґарденс, Кенсінгтон-Ґарденс). «Ґарденз» is non-standard and would fail the dictionary check, while the project vocabulary lists «ґарденс» | Брамгем-Ґарденз | Брамгем-Ґарденс |
| L4 | 11 | «слідувати» + dative is often called a calque. Suggested replacement: «дотримувалися їхніх методів» | І тому вони слідували їхнім методам | дотримувалися їхніх методів |
| L5 | 28 | Euphony (у/в): after the consonant «ж» and before the cluster «вб-», the expected form is «у-» | Тож вбирайте якість смирення | Тож убирайте |
| L6 | 26 | Comma before a single «і» joining homogeneous predicates | ви стаєте багатими, і стаєте навіть гіршими | ви стаєте багатими і стаєте навіть гіршими |
| L7 | 64 | Comma before the opening dash of a parenthetical insertion | в товаристві своїх, – більше жодних відпусток, – сахаджа йоґів | своїх – більше жодних відпусток, – |
| L8 | 50 | Quoted utterance after a colon starts in lowercase | що ходить: «хе, хе, хе», ось так | «Хе, хе, хе» |

### S. SY Domain (Capitalization + Terminology + Consistency)
| # | Paragraph | Error | Context | Fix |
|---|-----------|-------|---------|-----|
| S1 | 111 | Inconsistent capitalization of Shri Mataji's Hands as the object of the puja offering. The other stage directions for the same washing ritual use «Руки»: ¶94 «омиванням Рук», ¶96 «[Руки омивають]», ¶97 «омивали Її Руки», ¶113 «На Її Руки подають йогурт» | [Гхі ллють на руки Шрі Матаджі] | [Гхі ллють на Руки Шрі Матаджі] |
| S2 | 114 | Same inconsistency, in the line right after ¶113 «На Її Руки подають йогурт» | [На Її руки ллють мед] | [На Її Руки ллють мед] |
| S3 | 53 | EN capitalizes *a martyr Spirit, a Spirit in which…* | дух мученика, дух, у якому ви віддані | Дух мученика, Дух |
| S4 | 15 | EN has *‘Peace on Earth.’* with a capital E | це «Мир на землі» | «Мир на Землі» |
| S5 | 76 | The glossary entry is *Kshama → Кшама* (uppercase) | Ось чому Христос – це кшама | Кшама |
| S6 | 23, 32 | Pronoun for the Christ child is in lowercase, but the rule for individual Incarnations is uppercase | і її поклали в ясла; її поклали в ясла | Її |
| S7 | 61 | EN capitalizes *They* (Brahma, Vishnu, Mahesha) | Бо лише вони можуть розпізнати… Тож вони прийшли. | Вони |
| S8 | 35 | Generic «you» is capitalized | ніхто не скручує Вам шлунок | вам |
| S9 | 158–162 | «Г’юґо» differs from the project vocabulary form «г’юго» | Її написав Г’юґо | Г’юго |

### Critic Filter
| Source | # | Verdict | Reason |
|--------|---|---------|--------|
| L | L1 | **Keep** | Genuine punctuation error. A subordinate conjunction is always separated by a comma from a following adverbial-participle phrase, and the translator applies this rule correctly in ¶26 and ¶53. |
| L | L2 | **Keep** | Genuine grammar error. «занадто» is an adverb of degree («занадто м’який», «це вже занадто») and cannot stand in for a quantity before a noun. The minimal fix is «забагато». The English is grammatical, so this is not spoken roughness. |
| L | L3 | **Keep** | Standard Ukrainian practice renders final English *-s* as «с» (Кью-Ґарденс). The project dictionary has «ґарденс», and «ґарденз» would fail the spelling check. |
| L | L4 | Remove | СУМ lists «слідувати» in the sense «дотримуватися чогось; наслідувати» (*слідувати порадам*). This is a style preference, not an error. |
| L | L5 | Remove | Euphony rules allow exceptions to avoid ambiguity. «убирати» also means *to dress, to adorn*, so «вбирайте» (*absorb*) is the clearer choice and matches «вбирати» in ¶10 and ¶27. |
| L | L6 | Remove | A comma before a single «і» is allowed when the second part has an additive, emphatic sense, which «навіть» marks here. |
| L | L7 | Remove | The «, – … , –» framing of a spoken parenthetical is common in Ukrainian editorial practice, and the translator uses it consistently (¶18). This is debatable, not a clear error. |
| L | L8 | Remove | «хе, хе, хе» imitates a sound, not a quoted sentence. EN is lowercase too. Trivial. |
| S | S1 | **Keep** | Case follows meaning (AGENTS.md). Shri Mataji's Hands as the object of the puja washing are capitalized everywhere else in the stage directions (¶94, ¶96, ¶97, ¶113), by analogy with «Стопи». AGENTS.md says not to copy the EN's inconsistent case. Her own speech (¶83–84 «омити Мої руки», ¶144 «на Мою руку») and her ordinary hand actions (¶97 «опускає руку», ¶142) correctly stay lowercase. |
| S | S2 | **Keep** | Same reason as S1. The mismatch with ¶113, one line earlier, is clearly visible. |
| S | S3 | Remove | False positive. Here *martyr spirit* means an attitude or ethos, and AGENTS.md puts «дух» in that sense in lowercase («командний дух»). AGENTS.md also says not to copy the EN case. |
| S | S4 | Remove | False positive. The EN is inconsistent within the same paragraph (*Peace on Earth* / *peace on earth*). Here the earth means the world as an object, so lowercase is right (cf. the Biblical «на землі мир»). |
| S | S5 | Remove | False positive. Here «кшама» is a Sanskrit word inside a mantra or naming a quality (forgiveness), and EN has it in lowercase. AGENTS.md uses lowercase for Sanskrit quotes. |
| S | S6 | Remove | The pronoun refers grammatically to the noun «дитина». An uppercase «Її» would read as Shri Mataji and confuse the reader. The uppercase rule covers Він/Його/Йому, and the EN has no pronoun at this point. |
| S | S7 | Remove | False positive. AGENTS.md says Incarnations in the plural, mid-sentence, take lowercase (вони/їм/їх). The translation already does this. |
| S | S8 | Remove | The EN capitalizes *Your* on purpose. It refers to Shri Mataji's own stomach (cf. ¶37 «в Мене аж скручує шлунок»). Where the meaning is ambiguous, follow the EN. |
| S | S9 | Remove | Правопис 2019 §122 allows ґ for [g] in personal names. The spelling is consistent within the transcript (4×) and matches «Ґевін». Not an error. |

### Approved Corrections
| # | Paragraph | Error | Fix |
|---|-----------|-------|-----|
| 1 | 38 | Missing comma after «що» before the adverbial-participle phrase | Ви думаєте, що, виправдовуючи свої его, … |
| 2 | 111 | «занадто» + noun | Це вже забагато пом’якшення [сміх]. |
| 3 | 23 | Non-standard transliteration «Ґарденз» | Брамгем-Ґарденс |
| 4 | 111 | «руки» → «Руки» (puja offering stage direction, consistent with ¶94/96/97/113) | [Гхі ллють на Руки Шрі Матаджі] |
| 5 | 114 | «руки» → «Руки» (puja offering stage direction, consistent with ¶113) | [На Її Руки ллють мед] |

## Checked and found correct (no change needed)

- **Shri Mataji's pronouns:** uppercase throughout, including Я/Мене/Мені/Мій/Вона/Її/Їй, the reflexive Свій/Своє/Собі and the relative Яка. Yogis quoted in direct speech correctly have lowercase «я» (¶42, ¶43, ¶56). The ¶54 letter has «чи можете Ви допомогти мені».
- **Christ:** singular uppercase (Він/Його/Йому/Сам/Своїй, Який/Якого). Brahma, Vishnu, Mahesha in the plural are lowercase mid-sentence (¶61).
- **Glossary terms:** all match `terms_lookup.yaml`:
  - Аґія (в Аґії чакрі), Войд, Набхі, Вішуддхі, Кундаліні, підйом Кундаліні
  - блокування / блокує (catching)
  - стан усвідомлення без думок, стан акарми
  - Реалізація, колективність, его / суперего, вібрації
  - сахаджа йоґ(и) (lowercase, no hyphen), Сахаджа Йоґа and the locative «на Сахаджа Йозі»
  - Ґанешу, Махалакшмі / Лакшмі, гхі, Аарті, бінді, Темза, Ґанґа, намо намаха
  - Різдвяна Пуджа; «Нехай Бог благословить вас» (EN has no *all*)
- **Spiritual capitalization:** Дух (Spirit) and «духів» (spirits, wordplay) are handled correctly. Also correct: Пуджа, Царство Боже, Цар Небесний, Утішитель / Викупитель / Спаситель (lowercase «спасителі» / «утішитель» for people), and Землю (¶67, following EN *Earth*).
- **Language names:** lowercase («в англійській мові», header «англійська»).
- **Translator's square-bracket additions:** kept as they are ([так сталося, що], [жити], [робота], [ви], [над вами], [спиртного], [відпустка]), per AGENTS.md "Fidelity to the Spoken Original".

## Summary

- Language (L): 8 issues found, 3 approved by Critic
- SY Domain (S): 9 issues found, 2 approved by Critic
- Total corrections applied: 5 (all applied to `transcript_uk.txt` before this report was written)
- Not performed: the automated spylls/hunspell spelling check and the Latin/Cyrillic homoglyph scan, because the shell sandbox was unavailable. Running them is recommended in a later CI step.
