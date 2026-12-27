# Language Review – 1999-12-25_Christmas-Puja, 2026-12-21

## Process

`transcript_uk.txt` was reviewed with 2 reviewers (L – Language, S – SY Domain) + 1 Critic filter, following `templates/language_review_template.md`. The reference files were `transcript_en.txt`, `glossary/AGENTS.md` and `glossary/terms_lookup.yaml`.

"Paragraph" below means the line number in `transcript_uk.txt`. The body runs from line 7 to line 51, and each line matches the same line in `transcript_en.txt`.

**Tooling note:** every Bash call in this run failed with a sandbox error (`bwrap: Can't create file at .../.git/config.lock: Read-only file system`), so the automated checks could not run: the `spylls` spelling pass and the mixed Latin/Cyrillic scan. Instead, the text was checked by reading it closely. Doubtful words were looked up by hand in the vendored hunspell dictionary `site/dict/uk_UA.dic`:
- *броджений*: absent; *зброджений* is present.
- *священник*: present.
- *раболіпний*: absent.

## Results

### L. Language (Orthography + Grammar + Punctuation)
| # | Paragraph | Error | Context | Fix |
|---|-----------|-------|---------|-----|
| 1 | 15 | Common noun capitalised mid-sentence; the same sentence and line 35 have lowercase *день народження* | «Насправді День народження Христа не святкували 347 років… святкувати Його день народження» | «Насправді день народження Христа…» |
| 2 | 16 | Comma before a single «і» joining homogeneous subordinate clauses (both depend on «зрозуміти») | «зрозуміти, що в ньому є Істина, і що нам більше не слід чіплятися» | «…є Істина і що нам більше не слід…» |
| 3 | 22 | Unbalanced quotation marks: a stray closing «»» after *мерзоту* closes the quote that opens at «Бо французи…», but the quote closes again after *іслам* | «…хто весь час п’є і чинить усяку мерзоту», то як нам від цього стане краще? Тож ми прийняли іслам».» | «…чинить усяку мерзоту, то як нам від цього стане краще? Тож ми прийняли іслам».» |
| 4 | 25 | Missing comma between the conjunctions «що» and «коли». A comma is needed because the «коли» clause has no correlative «то» after it | «Але найкраще в цьому те, що коли через ураган, який налетів, сталося… – усі в безпеці.» | «…те, що, коли через ураган…» |
| 5 | 32 | Comma before a single «і» joining homogeneous subordinate clauses (the English serial comma carried over) | «Якою дорогою вам треба йти, куди вам треба йти, і що є правильним.» | «…куди вам треба йти і що є правильним.» |
| 6 | 36 | Grammar: the negative pronoun «нічого» needs the particle «не» with the verb | «а досягають вони нічого, крім навернення» | «а нічого, крім навернення, вони не досягають» |
| 7 | 39 | Unjustified comma before the dash: no subordinate clause or parenthetical closes there | «Стільки темряви й невігластва, стільки жорстокості, – те, що Він народився…» | «…стільки жорстокості – те, що Він народився…» |
| 8 | 47 | Non-existent word form. *бродити* is intransitive, so it has no passive participle. The correct participle is *зброджений*, from *зброджувати*, which the next sentence uses («Його треба зброджувати»). *броджений* is absent from `uk_UA.dic` | «Не вино, яке є бродженим.» | «Не вино, яке є збродженим.» |
| 9 | 14 | Comma before «і» joining homogeneous predicates | «обманювала людей, і принесла що?» | «обманювала людей і принесла що?» |
| 10 | 14 | Possible calque; *раболіпний* is absent from `uk_UA.dic` | «а люди абсолютно раболіпні щодо цього» | «рабськи покірні» |
| 11 | 25 | Period after the stage direction when the sentence already ended with a period | «– усі в безпеці. (Оплески). Усі їхні будинки вціліли.» | «(Оплески) Усі…» |
| 12 | 35 | Possibly homogeneous attributes without a comma; line 38 has «владні, зарозумілі люди» | «чи владний зарозумілий християнин» | «владний, зарозумілий» |
| 13 | 38 | «тобто» is a conjunction, so there should be no comma after it | «це велика, тобто, політична річ, тобто, відбуваються всякі речі» | «велика, тобто політична річ, тобто відбуваються…» |
| 14 | 45 | Missing dash between a noun subject and a noun predicate | «Навіть ці банкіри всі католики.» | «Навіть ці банкіри – всі католики.» |
| 15 | 46 | Feminine «її» has no feminine antecedent; the nearest candidate is masculine *католицизм* | «І в Італії її теж багато» | «його» |

### S. SY Domain (Capitalization + Terminology + Consistency)
| # | Paragraph | Error | Context | Fix |
|---|-----------|-------|---------|-----|
| 1 | 19 | Name form differs from the glossary («Shri Sai Baba of Shirdi / Sai Nath» → «Шрі Саї Натх із Ширді») | «у нас був Шрі Ширді Саї Натх» | «Шрі Саї Натх із Ширді» |
| 2 | 19, 28 | Name forms differ from the glossary (Nanak → Нанак, Kabir → Кабір) | «Ґуру Нанака сказав це, Кабіра сказав це» | «Нанак», «Кабір» |
| 3 | 36 | Title form differs from the glossary («Devi Mahatmayam» → «Деві Махатм’ям») | «як описано в Деві Махатм’ї», «пов’язати Деві Махатм’ю» | «Деві Махатм’ям» |
| 4 | 45 | Same word capitalised differently in one paragraph | «яка каже: «Це Тисячоліття»» vs «а тепер ви кажете: «Це тисячоліття»» | «тисячоліття» |
| 5 | 13–46 vs 29 | Mixed case: «католицька церква» lowercase throughout, but «Церква» capitalised in line 29 | «цією католицькою церквою» … «священники, і Церква, і все таке» | unify the case |

Checked with no issues found:
- Pronoun capitalisation:
  - Shri Mataji (Я/Мене/Мені/Мною/Моя) is uppercase everywhere.
  - Christ, God, Mohammed as Incarnation, and the Holy Spirit (Він/Його/Йому/Свій/Себе/Вона) are uppercase everywhere.
  - Peter, Paul, Shankaracharya, kings and people are lowercase.
- Glossary terms are consistent throughout: Шрі Ґанеша / Ґанеші, Аґія чакра and its declined forms (Аґією чакрою, на Аґії чакрі), блокування, Сахаджа Йоґа / у Сахаджа Йозі, сахаджа йоґ(и), Сахадж, Калі Юґа, Калькі, Г’янешвара, Аді Шанкарачар’я, Лао-Цзи, Маха Ґанапаті, Мати Земля, Святий Дух, Господь Ісус Христос, Різдвяна Пуджа.
- Language names are lowercase (англійська, санскритом, мовою іврит).
- Spiritual terms follow the case-by-meaning rules:
  - Істина is uppercase for the absolute Truth and lowercase for «не є істиною» and «істину про себе».
  - дхармічний / адхармічний are lowercase.
  - Інкарнація is lowercase only for false claimants (line 43).
- The closing line «Нехай Бог благословить вас» uses «Нехай» and matches the English «May God bless you», which has no «all».
- Quotation marks are «», the dashes are spaced ` – `, apostrophes are ’, and every ellipsis is `...` with no space before it.

### Critic Filter
| Source | # | Verdict | Reason |
|--------|---|---------|--------|
| L | 1 | Keep | Ukrainian writes *день народження* lowercase. The same sentence and line 35 use lowercase, and AGENTS.md says not to copy English case. |
| L | 2 | Keep | Clear punctuation rule: homogeneous subordinate clauses joined by a single «і» take no comma. |
| L | 3 | Keep | Quotation marks must balance. This is a transcription artifact, not spoken roughness, so fixing it changes no content. |
| L | 4 | Keep | Rule on adjacent conjunctions: the comma is required when no «то/так» follows. |
| L | 5 | Keep | Same rule as L2. |
| L | 6 | Keep | Real grammar error: «досягають нічого» without «не» is ungrammatical in Ukrainian. The fix keeps the meaning («nothing but conversion»). |
| L | 7 | Keep | Nothing in the structure calls for the comma, so the comma+dash is wrong. |
| L | 8 | Keep | Spelling / word-form error, confirmed against the dictionary. It also aligns with «зброджувати» in the next sentence. |
| L | 9 | Remove | The comma marks the intonational break before the rhetorical question «і принесла що? Нічого…». This is acceptable and not a clear error. |
| L | 10 | Remove | *раболіпний* is attested in СУМ-11 with exactly this meaning. Replacing it is a lexical preference. |
| L | 11 | Remove | Stage-direction punctuation copies the English «(Applause).». It is a typographic convention, not a language error. |
| L | 12 | Remove | The adjectives can be read as non-homogeneous («владний» + «зарозумілий християнин»). This copies the English; borderline. |
| L | 13 | Remove | Here «тобто» is a spoken filler («I mean»). The commas mark hesitation, which is legitimate in a speech transcript. |
| L | 14 | Remove | The pronoun «всі» between subject and predicate makes the dash optional. |
| L | 15 | Remove | The English «it» is ambiguous (Catholicism / the Church / poverty). Changing the pronoun would be an interpretive repair of the original, which the Critic must not approve. |
| S | 1 | Remove | Faithful transliteration of the spoken name «Shri Shirdi Sainath», in its spoken word order. The glossary components (Шрі, Саї Натх, Ширді) are used, and the person is identifiable. |
| S | 2 | Remove | The spoken forms are «Nanaka» and «Kabira». They are transliterated faithfully and used consistently in the text. |
| S | 3 | Remove | The spoken title here is «Devi Mahatmya», not «Mahatmayam». «Деві Махатм’я» is its correct transliteration and declension. |
| S | 4 | Remove | In the English the capital is deliberate, marking the Church's own term «the Millennium»; the lowercase instances are the general noun. The meaning is ambiguous, so the English case is followed. |
| S | 5 | Remove | «ця католицька церква» is a descriptive phrase, and lowercase is acceptable and consistent. «Церква» in line 29 means the Church as an institution in general, and the English capitalises it. Not an error. |

### Approved Corrections
| # | Paragraph | Error | Fix |
|---|-----------|-------|-----|
| 1 | 15 | «Насправді День народження Христа» | «Насправді день народження Христа» |
| 2 | 16 | «що в ньому є Істина, і що нам більше не слід» | «що в ньому є Істина і що нам більше не слід» |
| 3 | 22 | «чинить усяку мерзоту», то як нам від цього стане краще?» | «чинить усяку мерзоту, то як нам від цього стане краще?» |
| 4 | 25 | «Але найкраще в цьому те, що коли через ураган» | «Але найкраще в цьому те, що, коли через ураган» |
| 5 | 32 | «куди вам треба йти, і що є правильним.» | «куди вам треба йти і що є правильним.» |
| 6 | 36 | «а досягають вони нічого, крім навернення» | «а нічого, крім навернення, вони не досягають» |
| 7 | 39 | «стільки жорстокості, – те, що Він народився» | «стільки жорстокості – те, що Він народився» |
| 8 | 47 | «Не вино, яке є бродженим.» | «Не вино, яке є збродженим.» |

## Summary

- Language (L): 15 issues found, 8 approved by Critic
- SY Domain (S): 5 issues found, 0 approved by Critic
- Total corrections applied: 8 (all applied to `transcript_uk.txt` before this report was written)
- Not run: the automated `spylls` spelling pass and the mixed Latin/Cyrillic scan, because Bash was unavailable (sandbox `.git/config.lock` error). Dictionary checks were done by hand for the doubtful words only.
