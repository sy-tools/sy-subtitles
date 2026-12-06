# Language Review – 2001-07-29_Shri-Krishna-Puja-Ananya-Bhakti, 2026-12-06

## Process

2+1 language review (Reviewer L + Reviewer S + Critic) of `transcript_uk.txt`
against `transcript_en.txt`, `glossary/AGENTS.md` and
`glossary/terms_lookup.yaml`, per `templates/language_review_template.md`.

First pass – no prior review exists for this talk.

Paragraph numbers are `transcript_uk.txt` line numbers (header lines 1–4,
body lines 6–129).

Mechanical pre-checks (script-verified): clean. No Latin letters and no
Latin/Cyrillic mixing; no double spaces, no space before punctuation, no
missing space after punctuation, no trailing spaces; dash is en-dash ` – `
(U+2013) with spaces (109×); apostrophe is `’` (U+2019, 16×); ellipsis is
`...` with no space before; quotation marks are «» only, 39 pairs, balanced
(the one quotation that runs across ¶21–22 follows the paragraphing of the EN
transcript). Spell-check against the vendored hunspell dictionary plus
`site/dict/words_uk.txt`: of 1499 unique word forms, the only unknown ones
are Sanskrit terms and names (Бхоктою, Відури, Марґу, Ґньян, Ґньяну,
дасіпутра, кар’ями, шашват, тоям, the Gita quotation in ¶26) and the valid
bookish noun «омовіння». Euphony scan (з/із/зі, у/в, і/й): no hard
violations.

## Results

### L. Language (Orthography + Grammar + Punctuation)

| # | Paragraph | Error | Context | Fix |
|---|-----------|-------|---------|-----|
| L1 | 13 | Missing comma where two subordinating conjunctions meet («що» + «коли»). No correlative «то» follows, and the «коли»-clause can be lifted out without rebuilding the sentence («можна сказати, що… для вас усе марне») | «можна сказати, **що коли** ви – Реалізована Душа й досягли того найвищого становища у своєму усвідомленні, для вас усе марне» | «можна сказати, **що, коли** ви – Реалізована Душа…» |
| L2 | 52 | Missing comma where a coordinating and a subordinating conjunction meet mid-sentence («і» + «якщо»). No «то» follows and the clause is removable («Ви далі молитеся Мені, і… Я візьму»). The same text shows the contrasting case correctly in ¶17 («і якщо заради них…, **то** краще зробіть це» – no comma) | «Ви далі молитеся Мені, **і якщо** ви дасте Мені квіти, Я візьму» | «Ви далі молитеся Мені, **і, якщо** ви дасте Мені квіти, Я візьму» |
| L3 | 82 | Parenthetical «зрештою» set off on one side only: comma after it, none before. Mid-sentence after «але» the parenthetical word takes both commas; the text itself treats sentence-initial «Зрештою,» as parenthetical in ¶62 and ¶63 | «Усе це Він контролює, **але зрештою,** що Він каже?» | «Усе це Він контролює, **але, зрештою,** що Він каже?» |
| L4 | 15 | Same junction as L2 («і» + «якщо», no «то») | «Тож ви маєте їх урятувати, **і якщо** для цього вам доведеться вбивати, – ви нікого не вбиваєте» | (candidate) «**і, якщо** для цього…» |
| L5 | 116 | «певним чином» set off by commas although it is an adverbial, not a parenthetical word; ¶68 writes it without commas («ця країна певним чином перебуває під захистом») | «намагайтеся бути**, певним чином,** просто в центрі» | «намагайтеся бути певним чином просто в центрі» |
| L6 | 48, 83, 97, 125 | Euphony: «і» after a vowel before a consonant, where «й» is recommended | ¶48 «людськими істотами **і** вже знаємо»; ¶83 «був Віратою **і** показав»; ¶97 «з лівого боку **і** Шрі чакра»; ¶125 «як її зберегти **і** як поширити» | «й» in each place |
| L7 | 64 | Detached «крім цього» closed with a comma but not opened after «Але» | «**Але крім цього,** ви отримуєте сили» | (candidate) «Але, крім цього, ви отримуєте сили» |
| L8 | 88 | Relative «хто» after the feminine correlative «та»; the stricter norm pairs «та» with «що / яка» | «Людина, яка усамітнена… – не **та, хто** поклоняється Шрі Крішні» | (candidate) «не та, що поклоняється» |
| L9 | 119 | Tautology «маєте мати» | «Ось такий характер ви **маєте мати**» (EN: “that’s what is the character you should have”) | (candidate) «ви повинні мати» |
| L10 | 124 | Accusative after a negated verb where the genitive is traditionally preferred | «не розуміємо й не цінуємо **нашу Вішуддхі чакру**» | (candidate) «нашої Вішуддхі чакри» |
| L11 | 36 | Loose predicate series: participle + two nominative «те, що…» | «усе, що ви знали, **було написане в книжці, або те, що** казали вам батьки, **або те, що** ви дослідили зовні» | (candidate) rephrase |

### S. SY Domain (Capitalization + Terminology + Consistency)

| # | Paragraph | Error | Context | Fix |
|---|-----------|-------|---------|-----|
| S1 | 55 | Relative pronoun referring to Shri Krishna in lowercase, while the same pronoun with the same referent is uppercase earlier in the very same sentence and everywhere else in the text (¶6 «Тому, Хто… Хто», ¶12 «Той самий, Хто», ¶82, ¶84 ×3) | «Він – Той, **Хто** є єдиним Бхоктою, тобто Він – єдиний, **хто** насолоджується» | «тобто Він – єдиний, **Хто** насолоджується» |
| S2 | 20 | Relative pronoun referring to God in lowercase; every other relative pronoun with a Divine antecedent in this transcript is uppercase (8×) | «присвятити себе Богові, **з яким** ви зовсім не з’єднані?» | «Богові, **з Яким** ви зовсім не з’єднані?» |
| S3 | 55 | Glossary lists «bhokta → бхокта» in lowercase | «Він – Той, Хто є єдиним **Бхоктою**» (EN: “the only Bhokta”) | «єдиним **бхоктою**» |
| S4 | 77 | Glossary lists «Vidur → Відур»; the text has the form in -а | «Він пішов до **Відури**… бо **Відура** був Реалізованою Душею» | «до **Відура**… бо **Відур** був» |
| S5 | 10, 29, 32–41, 66 | «Gnyana / Gnyan» is rendered «Ґньяна / Ґньян», while the glossary’s nearest entry is «Gnyaha / Jnana → Ґньяга / Джняна»; two forms («Ґньяна Марґою» ¶10, 29 vs «Ґньян Марґа» ¶32, 33, 40, 41) coexist in the text | «Він назвав Ґньяна Марґою» / «це і є Ґньян Марґа» | (consider unifying / «Джняна») |
| S6 | 82 | «Вірат» next to the glossary form «Вірата» (¶6, 83) | «Він каже, що Він – **Вірат**. **Вірат** означає…» | «Вірата» |
| S7 | 42 | EN capitalises “a Gnyani”; UK has lowercase | «ви ще не **ґньяні** – людина, яка знає» | (consider «Ґньяні») |

Checked and found correct (no findings):

- **Deity pronouns.** Shri Krishna: every personal, possessive and reflexive
  pronoun is uppercase – Він / Його / Нього / Ним / Йому, «Свою форму» (¶83),
  and His first-person speech inside quotations (Я / Мені / Мене / Мною,
  ¶52–55). Christ: «Його сил» (¶115). Shri Mataji: Я (¶79, 92, 98, 103, 108,
  117, 120), Мені (¶60), Мене (¶97), «виправляє Себе» (¶84). All lowercase
  він / його / вона refer to ordinary referents (the sage ¶9, Duryodhana and
  Vidura ¶77–78, «язик», «погляд», «шлях», «Знання», America, the king ¶117);
  «я є тим» (¶32) is a generic believer’s words inside a «що»-clause.
- **Glossary terms.** Сахаджа Йоґа (у Сахаджа Йозі ¶18, Сахаджа Йоґою ¶71,
  Сахаджа Йоґу ¶72, 126); «Сахадж Йоґу» (¶70) mirrors the EN “Sahaj Yog”;
  сахаджа йоґи / йоґами lowercase, no hyphen; Реалізована Душа / Реалізовані
  Душі; Реалізація; права сторона / правосторонні; Вішуддхі чакра (name
  undeclined, «чакра» declined); Лаліта чакра, Шрі чакра; Шрі Ґанешу / Ґанешу
  (acc.); Йоґешварою; Дурьйодхана; Арджуна; Вірата / Віратою; бхакті, карма,
  чакри, вібрації, колективність, сходження, бхаджани, его – lowercase per
  glossary although the EN capitalises most of them; «прохолодний вітерець»;
  «сприятливі місця»; «Матінко» (vocative); closing «Нехай Бог благословить
  усіх вас.»
- **Spiritual-term capitalization.** Дхарма uppercase throughout (the innate
  Dharma, ¶8, 13, 17, 100, 128); «карма йоґа», «бхакті йоґа», «карма йоґів»
  lowercase as named practices, «після Йоґи, з Йоґешварою» (¶61) uppercase
  as the union, capitalised in the EN; Істина (¶50, 51); Знання / знання and
  всесвіт (¶46) / Всесвіт (¶66) follow the EN case; «Божественною Силою»
  (¶31) and «Океан Знання» (¶65) follow the EN; «Божество Америки» (¶92)
  uppercase by meaning (a specific Deity) although the EN has lowercase;
  «ґуру» (¶8) lowercase – gurus in general; «занепав духом» lowercase (mood).
- **Fidelity.** The translator’s addition «цар, [який] хотів» (¶117) is
  correctly bracketed; «[вічне]» (¶48) translates a bracket of the EN;
  «Пушпам, палам, тоям» (¶55), «кожного… вони» (¶64), «Завжди це ніколи не
  буває…» (¶92) and the broken-off sentences (¶10, 19, 84, 106, 107, 112,
  115, 121, 126) keep the roughness of the spoken original.
- **Header.** Language names lowercase («англійська», «українська»);
  «Нірмал Наґарі, Канаджохарі (США)» matches the other talks from this
  location.

### Critic Filter

| Source | # | Verdict | Reason |
|--------|---|---------|--------|
| L | L1 | **Keep** | Mandatory punctuation, not taste: two subordinating conjunctions meet, no «то» follows, and the «коли»-clause is removable. Earlier reviews in this corpus approved the same «що, коли / що, якщо» fix repeatedly. ¶108 («що якщо ви все терпите, **то** це добре») has the correlative and is rightly left without a comma. |
| L | L2 | **Keep** | Same rule applied to a coordinating + subordinating junction in mid-sentence: the conditional clause can be removed without restructuring and no «то» follows. The transcript’s own ¶17 shows the opposite case (with «то», no comma), so the fix also makes the text internally consistent. Corpus precedent is mostly in favour (kept in the 1985-03-17, 1997-05-25 and 1998-07-12 reviews). |
| L | L3 | **Keep** | A parenthetical word cannot be set off on one side only. After a mid-sentence «але» the opening comma is required («але, зрештою, …»); the translator already treats «зрештою» as parenthetical here (comma after it) and in ¶62, ¶63. One added comma, nothing else changes. |
| L | L4 | **Remove** | Not the same case as L2. Here the «якщо»-clause is closed with «, –», and the dash marks the break of the spoken construction (“and for that, if you have to kill, you don’t kill anybody”); the clause cannot be lifted out cleanly, and the dash does the work of the correlative. No comma is required. |
| L | L5 | **Remove** | Precedent: an earlier Critic rejected exactly this change. In ¶116 «певним чином» is the speaker’s hedge (“try to be, in a way, just in the centre”), intonationally detached, whereas in ¶68 it is a plain adverbial; the corpus writes it both ways. Not a clear error. |
| L | L6 | **Remove** | Precedent across earlier reviews: і/й after a vowel is a euphony recommendation, not a spelling error. |
| L | L7 | **Remove** | At the beginning of a sentence a conjunction is normally not separated from the detached phrase that follows it. Acceptable as written. |
| L | L8 | **Remove** | «та, хто» is established modern usage (and frequent in the corpus). Style preference. |
| L | L9 | **Remove** | Grammatical and faithful to “the character you should have”; «маєте» is the text’s consistent rendering of “have to / should”. Style preference. |
| L | L10 | **Remove** | The accusative after negation is admissible in modern Ukrainian, especially with a concrete, definite object. Not an error. |
| L | L11 | **Remove** | The looseness is carried over from what was spoken (“whatever you have known was written in the book, whatever your parents told you or whatever you have explored outside”). The Ukrainian sentence is intelligible and grammatical; smoothing it would be a silent repair. |
| S | S1 | **Keep** | Internal consistency, the ground on which earlier reviews changed relative pronouns: this transcript writes the relative pronoun for Shri Krishna in uppercase 8 times, including once in this same sentence, and in lowercase only here. The corpus has the identical phrase in uppercase («Він – єдиний, Хто сказав…», 1993-08-15 Shri Krishna Puja). |
| S | S2 | **Keep** | Same convention of this transcript: all other relative pronouns with a Divine antecedent are uppercase, so the lone lowercase «з яким» for God is the outlier. Corpus usage for «Бог…, Який» is also predominantly uppercase (11 clear cases against 3). Case-only change. |
| S | S3 | **Remove** | Per the glossary header and AGENTS.md, case follows meaning. Here “the only Bhokta” is a title of Shri Krishna as the sole Enjoyer, capitalised in the EN; uppercase is the sacred sense. The glossary gives the base form, not a ban on the capital. |
| S | S4 | **Remove** | The glossary entry is for the form “Vidur”; the EN of this talk says “Vidura” three times, and the name stays the one that was spoken (cf. the glossary’s own «Hanumana / Hanuman → Хануман / Ханумана»). «Відура – до Відури» is declined correctly. |
| S | S5 | **Remove** | Faithful transliteration of what the EN has: “Gnyana Marga” (¶10, 29), “the Gnyana”, “Sukshma Gnyana”, and “Gnyan marga” (¶32–41). The two forms alternate in the source and are mirrored exactly; «Ґ» follows the transliteration convention. The glossary has no entry for “Gnyana” as such, and replacing it with «Джняна» would substitute a different spoken form. |
| S | S6 | **Remove** | The EN alternates “Virat” (¶82) and “Virata” (¶6, 83), and the translation follows it word for word. «Вірат» is established in the corpus (13×). |
| S | S7 | **Remove** | Said of the listeners (“you are not yet a Gnyani, a person who knows”) – the same case as «ви – ґуру» about Sahaja Yogis, which AGENTS.md puts in lowercase. Do not copy the EN case. |

### Approved Corrections

| # | Paragraph | Error | Fix |
|---|-----------|-------|-----|
| 1 | 13 | можна сказати, що коли ви – Реалізована Душа | можна сказати, що, коли ви – Реалізована Душа |
| 2 | 20 | присвятити себе Богові, з яким ви зовсім не з’єднані? | присвятити себе Богові, з Яким ви зовсім не з’єднані? |
| 3 | 52 | Ви далі молитеся Мені, і якщо ви дасте Мені квіти, Я візьму | Ви далі молитеся Мені, і, якщо ви дасте Мені квіти, Я візьму |
| 4 | 55 | тобто Він – єдиний, хто насолоджується | тобто Він – єдиний, Хто насолоджується |
| 5 | 82 | Усе це Він контролює, але зрештою, що Він каже? | Усе це Він контролює, але, зрештою, що Він каже? |

All five corrections were applied to `transcript_uk.txt` and verified in the
file (the old wording no longer occurs; line count unchanged at 129).

## Summary

- Language (L): 11 issues found, 3 approved by Critic
- SY Domain (S): 7 issues found, 2 approved by Critic
- Total corrections applied: 5

The translation is of high quality: orthography, typography and spelling are
clean, glossary terms and sacred-term capitalization are consistent, and the
roughness of the spoken original is preserved rather than repaired. The five
applied fixes are three mandatory commas (two junctions of adjoining
conjunctions, one half-set parenthetical «зрештою») and two case-only fixes
that bring the lone lowercase relative pronouns for the Divine in line with
the transcript’s own uppercase convention. Everything else raised by the
reviewers was style preference, a faithful rendering of the source, or
correct as written, and was filtered out by the Critic.

Note for maintainers (outside this review’s scope): the same talk also exists
under `talks/2001-07-29_Shri-Krishna-Puja-New-York/` with a different
translation; it was not touched.
