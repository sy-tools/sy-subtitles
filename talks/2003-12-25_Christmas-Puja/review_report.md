# Language Review – 2003-12-25_Christmas-Puja, 2026-12-05

## Process

2+1 language review (Reviewer L + Reviewer S + Critic) of `transcript_uk.txt`
against `transcript_en.txt`, `glossary/AGENTS.md` and
`glossary/terms_lookup.yaml`, per `templates/language_review_template.md`.

First pass – no prior review exists for this talk.

Paragraph numbers are `transcript_uk.txt` line numbers (header lines 1–4,
body lines 6–15).

Mechanical pre-checks (script-verified): clean. No Latin letters and no
Latin/Cyrillic mixing; no double spaces, no space before punctuation, no
missing space after punctuation; dash is en-dash ` – ` (U+2013) with spaces
(9×); apostrophe is `’` (U+2019, 9×); ellipsis is `...` with no space before
(1×, ¶11); no quotation marks in the text; the only hyphen is in «будь-які»
(correct). Spell-check against the vendored hunspell dictionary plus
`site/dict/words_uk.txt`: all 452 unique word forms are known.

## Results

### L. Language (Orthography + Grammar + Punctuation)

| # | Paragraph | Error | Context | Fix |
|---|-----------|-------|---------|-----|
| L1 | 15 | Missing sentence-final punctuation – the only body line that ends without a terminal mark | «Нехай Бог благословить **вас**» | «Нехай Бог благословить **вас.**» |
| L2 | 13 | Three «і» in a row with an ambiguous grouping: «і вдень і вночі» without a comma is the spelling of the set phrase, so it attaches to «дати… кожному» and leaves the second infinitive «думати» with no conjunction. EN: “you should try to give Sahaja Yoga to everyone **and** only think day and night who to give…” | «намагатися дати Сахаджа Йоґу кожному **і вдень і вночі** думати лише про те» | «дати Сахаджа Йоґу кожному **та вдень і вночі** думати лише про те» |
| L3 | 7 | Euphony: «і» after a vowel before a consonant (Правопис § 24 recommends «й») | «з такою мужністю **і** такою гідністю» | «мужністю **й** такою гідністю» |
| L4 | 8 | Comma after «Загалом» – possibly an adverb rather than a parenthetical word | «**Загалом,** щоразу, коли ви перебуваєте на цій землі» | «**Загалом** щоразу, коли…» |
| L5 | 13 | Possibly inexact rendering of “Now to speak in Marathi” (She announces the switch of language) | «Тепер, **якщо говорити мовою маратхі**, життя Христа було дуже сумним» | (candidate) «Тепер скажу мовою маратхі: життя Христа…» |
| L6 | 13 | Euphony: clash of two «і» | «тепер нехай **і інші** люди мають таку радість» | (candidate) «нехай **й інші**» |

### S. SY Domain (Capitalization + Terminology + Consistency)

| # | Paragraph | Error | Context | Fix |
|---|-----------|-------|---------|-----|
| S1 | 11 | Relative pronoun referring to an Incarnation written lowercase, while His personal pronouns are uppercase | «був Ісус Христос, **який** багато здобув у духовності» | «Ісус Христос, **Який**…» |
| S2 | 13 | «Шакті» uppercase where the sense may be “power” in general (glossary: lowercase for powers in general) | «Парамешвара дав вам **Шакті** й розум» | «дав вам **шакті** й розум» |
| S3 | 13 | “devotees” rendered with a substantivized adjective; “the twelve” are usually «учні» in the corpus | «мав лише дванадцятьох **відданих**, і ці дванадцятеро **відданих**» | (candidate) «дванадцятьох **учнів**» |

Checked and found correct (no findings):

- **Deity pronouns.** Christ: every personal and possessive pronoun is
  uppercase, although the EN transcript writes most of them lowercase –
  Він / Його / Нього / Йому / Своїм (¶7–11, 13). Shri Mataji: Я (¶11, 13, 14),
  Моїх (¶10). The only lowercase candidates are not Deity references: «свою
  Реалізацію» (the yogis’), «завдяки йому» (духовне життя), «поширювати її»
  (Сахаджа Йоґа).
- **Glossary terms.** «Різдвяна Пуджа», «Ґанапатіпуле», «Парамешвара»,
  «Ісус Христос» all match `terms_lookup.yaml`. «Сахаджа Йоґа» declines
  correctly in every case: Йоґи (gen.), Йозі (dat. «завдяки Сахаджа Йозі»,
  loc. «в Сахаджа Йозі»), Йоґу (acc.). «сахаджа йоґи / йоґів» – lowercase, no
  hyphen, correct plural.
- **Spiritual-term capitalization.** «Реалізацію» uppercase (Self-Realization,
  ¶10); «на цій землі» lowercase (object sense, EN lowercase, ¶8);
  «божественна сила / божественні сили», «духовність», «божественність»,
  «велика душа», «християнство», «на хресті» lowercase by meaning; «Бог»
  uppercase.
- **Language names** lowercase: «англійська», «українська» (line 4), «з маратхі
  на англійську» (¶12), «мовою маратхі» (¶13).
- **Closing blessing.** «Нехай» (not «Хай»); the EN has no “all”, so «вас»
  rather than the fixed «усіх вас» is right.
- **Fidelity to the spoken original** – kept as spoken, not repaired: «цей шлях
  невігластва» (EN “this path of ignorance”, ¶9); the shift «люди нікого не
  катують через вашу духовність» (EN “don’t torture anyone because of your
  spirituality”, ¶9); the comma-joined «завдяки вам, люди, Я одна нічого не
  можу зробити» (¶11); the repeated «Але в нас немає таких зусиль» (¶11). The
  translator’s addition «Він зробив [це] для нас» (¶10) is minimal and
  correctly bracketed.
- **Punctuation checked in detail.** «що, хоча Йому довелося…, Він був» (¶8);
  «що, з одного боку, був… а з іншого боку, ми» (¶11); «безпечним, і мирним,
  і радісним» – commas with the repeated conjunction (¶10); «Тож, щоб подолати
  це, люди» (¶7); «від сьогодні» written separately (Правопис § 41, note).
- **Grammar checked in detail.** «багато людей не розуміє» (singular predicate
  with «багато» is normative); «дванадцятьох відданих» (animate accusative) /
  «дванадцятеро відданих» (collective numeral + genitive plural); «навчитися
  того, що»; «стількох зусиль, скільки»; «у вас» before «в».

### Critic Filter

| Source | # | Verdict | Reason |
|--------|---|---------|--------|
| L | L1 | **Keep** | A sentence without a terminal mark is a punctuation error. The EN line also lacks one, but that is a transcription gap, not something spoken, so adding the mark repairs nothing She said. The glossary says only the exclamation mark follows the original, and the original has none – hence a period. Corpus precedent: the 1982-12-19 Shri Mahakali Puja review approved exactly this fix on the same sentence, and 1998-06-21 Adi Shakti Puja renders the unpunctuated EN “MAY GOD BLESS YOU” as «Нехай Бог благословить вас.». |
| L | L2 | **Keep** | More than a style preference: as written, the comma-less «і вдень і вночі» reads as the set phrase and is taken with «дати… кожному», so the reader reaches «думати» with no conjunction joining it to «дати» and has to re-parse the sentence. Replacing the first «і» with the synonymous conjunction «та» is a one-word change that makes the structure of the EN (“give… to everyone **and** only think day and night”) unambiguous; meaning and word order are untouched. |
| L | L3 | **Remove** | Precedent across earlier reviews: і/й after a vowel is a euphony recommendation, not a spelling error. «і» is also natural here in the parallel «з такою… і такою…». |
| L | L4 | **Remove** | False positive. «Загалом» in the sense “on the whole” (EN “On the whole, whenever…”) is a legitimate parenthetical word and takes the comma; the corpus has both variants. |
| L | L5 | **Remove** | Not an error. «якщо говорити мовою маратхі» is the grammatical Ukrainian rendering of the dangling infinitive “to speak in Marathi”; the proposed rewrite adds a verb She did not say, and a дієприслівниковий зворот («говорячи…») would be a real grammar error with the subject «життя». |
| L | L6 | **Remove** | False positive. «нехай» ends in the consonant «й», so «і» is the normative variant; «нехай й інші» would be worse. |
| S | S1 | **Remove** | The AGENTS.md rule covers personal pronouns (Він/Його/Йому), not relative ones. The corpus is split («Христос, який» 6× vs «Христос, Який» 2×) and earlier reviews changed a relative pronoun only to restore consistency inside one transcript. This is the only relative pronoun for Christ in the talk, so there is nothing to be inconsistent with. |
| S | S2 | **Remove** | Per AGENTS.md, case follows meaning, and where the meaning is ambiguous it follows the EN. Here “the Shakti” given by Parameshwara can be read as the Power itself, and the EN capitalises it. Uppercase is correct. |
| S | S3 | **Remove** | The EN says “devotees”, not “disciples”; substituting «учнів» would put a different word into Her mouth. «віддані» is the corpus’s standard rendering of “devotees” (30+ occurrences). |

### Approved Corrections

| # | Paragraph | Error | Fix |
|---|-----------|-------|-----|
| 1 | 13 | дати Сахаджа Йоґу кожному і вдень і вночі думати лише про те | дати Сахаджа Йоґу кожному та вдень і вночі думати лише про те |
| 2 | 15 | Нехай Бог благословить вас | Нехай Бог благословить вас. |

## Summary

- Language (L): 6 issues found, 2 approved by Critic
- SY Domain (S): 3 issues found, 0 approved by Critic
- Total corrections applied: 2

Both approved corrections have been applied to `transcript_uk.txt` and
verified in the file (¶13 and ¶15).

The translation is of high quality: faithful to the spoken source, including
its rough places, with Deity-pronoun capitalization, sacred-term
capitalization and SY terminology fully in line with the glossary, and with
clean typography throughout. The two fixes are one missing sentence-final
period on the closing blessing and one conjunction swap («і» → «та») that
removes a misleading run of three «і». Everything else the reviewers raised
was a euphony recommendation, a false positive, or a change that would have
altered what was said, and was filtered out by the Critic.
