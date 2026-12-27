# Language Review – 1982-12-25_Christmas-Puja-We-have-to-imbibe-all-His-qualities, 2026-12-21

## Process

Reviewed `transcript_uk.txt` (98 lines) against `transcript_en.txt`, using 2 reviewers (L and S) and 1 critic filter, per `templates/language_review_template.md`, `glossary/AGENTS.md` and `glossary/terms_lookup.yaml`.

"Paragraph" below means the line number in `transcript_uk.txt`.

**Tooling note:** the shell was unavailable for this session. Every Bash command failed with the sandbox error `bwrap: Can't create file at .git/config.lock: Read-only file system`. Because of that, the automated `spylls` spelling check (against `site/dict/uk_UA` + `site/dict/words_uk.txt`) and a scripted check for mixed Latin/Cyrillic characters **could not be run**. Spelling, apostrophes (`’`), dashes, quotation marks and ellipses were checked by reading the text instead. No visible problems were found, but a mixed-script character that looks identical to the Cyrillic one would not be visible this way.

## Results

### L. Language (Orthography + Grammar + Punctuation)
| # | Paragraph | Error | Context | Fix |
|---|-----------|-------|---------|-----|
| 1 | 20 | Missing comma where two conjunctions meet (`що` + `коли`) and no closing `то` follows | «Бо Він знав, що коли прийдуть християни, вони шукатимуть...» | «Бо Він знав, що, коли прийдуть християни, вони шукатимуть...» |
| 2 | 24 | Missing comma where a coordinating and a subordinating conjunction meet (`і` + `щойно`); the subordinate clause can be dropped without rebuilding the sentence | «...чого ми маємо досягти, і щойно ви цього досягнете, ви будете вражені...» | «...чого ми маємо досягти, і, щойно ви цього досягнете, ви будете вражені...» |
| 3 | 13 | Possible calque «мати відношення до» (vs. «мати стосунок до») | «що ми маємо до Нього велике відношення» | «що ми маємо до Нього великий стосунок» |
| 4 | 36 | Name possibly used as a form of address, which would need the vocative | «Ні, ні, Енґлберт. Підходьте.» | «Ні, ні, Енґлберте. Підходьте.» |
| 5 | 91 | Verb and predicative adverb joined as if they were the same kind of sentence part | «Це дуже охолоджує і приємно, гаразд.» | «Це дуже охолоджує, і це приємно, гаразд.» |
| 6 | 8 | Euphony (в/у alternation) after a consonant | «Він вбирає его та суперего» | «Він убирає его та суперего» |

### S. SY Domain (Capitalization + Terminology + Consistency)
| # | Paragraph | Error | Context | Fix |
|---|-----------|-------|---------|-----|
| 1 | 33 | Case of «Sahaja» does not follow the original. `terms_lookup.yaml` (Sahaj / Sahaja): «регістр за оригіналом»; EN: «See what a **S**ahaja system is» | «Подивіться, яка це сахаджа система» | «Подивіться, яка це Сахаджа система» |
| 2 | 61 | Glossary term for Virgin Mary is «Богородиця», and line 59 uses «Богородиці» | «Хотілося б прочитати імена Діви.» | «Хотілося б прочитати імена Богородиці.» |

Checked by S with no errors found:
- **Christ's pronouns:** uppercase throughout (Він / Його / Йому / Нього / Ним / Ньому / Свою / Своє / Себе), 50+ occurrences.
- **Shri Mataji's pronouns:** uppercase throughout (Я / Мені / Мною / Мене / Мої / Вам).
- **Regular people:** lowercase («я прийду» in line 88).
- **Spiritual terms:**
  - «Пуджа»: SY puja to Shri Mataji.
  - «Мої Стопи», «Дух» (Spirit), «Царство Боже».
  - «Мати»: Shri Mataji and Mary.
  - «Богині».
  - «Землю»: EN has «Earth» capitalised consistently in lines 10 and 13.
  - «йоґи»: «country of yoga», lowercase in EN.
- **Glossary terms:**
  - Аґія чакра (в Аґії чакрі), его / суперего, обумовленість, Омкара, вібрації, сприятливість, Кундаліні, колективність.
  - мокша, бхути, Аарті, гхі, Аді Шакті, Деві, Радха, Яшода, Господь Ісус Христос, бхумі, пунья.
  - сахаджа йоґи (lowercase, no hyphen), Сахаджа Йоґа, Різдвяна Пуджа, «Нехай Бог благословить усіх вас».
- **Language names:** lowercase (англійська, маратхі, гінді, латиною, санскритом, англійські імена).
- **Translator's additions:** the square-bracket additions [а], [матеріалісти] and [вона] were left untouched.
- **Mixed styles:** none found. Quotation marks are `«»` throughout, including nested ones; dashes are ` – `; ellipses are `...`.

### Critic Filter
| Source | # | Verdict | Reason |
|--------|---|---------|--------|
| L | 1 | Keep | Standard punctuation rule: when two conjunctions meet and no closing `то`/`так` follows, a comma goes between them. Here no `то` follows. Compare line 19, «що якщо ..., то», which is correctly left without a comma. |
| L | 2 | Keep | Same rule for `і` + a subordinating conjunction. Dropping the subordinate clause leaves «...досягти, і ви будете вражені», which is correct, so the comma after «і» is needed. |
| L | 3 | Remove | Style preference, not an error. СУМ lists «мати відношення до чого» in the sense «бути причетним». |
| L | 4 | Remove | Ambiguous. «No, no, Englebert.» can be read as picking the person («[it should be] Englebert»), not addressing him, so the nominative is defensible. Not a clear error. |
| L | 5 | Remove | The sentence can be parsed («дуже ... і приємно» as adverbs modifying «охолоджує») and mirrors the spoken «very cooling, and nice». The fix adds words. This is style, not a grammar error. |
| L | 6 | Remove | Euphony is a recommendation, not a strict norm. «убирає» is also ambiguous with «убирати» = to dress or adorn. Trivial. |
| S | 1 | Keep | Explicit glossary rule for Sahaj / Sahaja: «регістр за оригіналом». EN capitalises «Sahaja system». (The lowercase «сахаджа йоґи» in line 22 is governed by its own glossary entry and stays as is.) |
| S | 2 | Remove | False positive. EN says «virgin names», not «Virgin Mary». «Діва» is the standard Ukrainian name for the Virgin and is correctly capitalised. Keeping «Діви» preserves the spoken wording. |

No conflicts between L and S.

### Approved Corrections
| # | Paragraph | Error | Fix |
|---|-----------|-------|-----|
| 1 | 20 | «Бо Він знав, що коли прийдуть християни, вони...» – missing comma between conjunctions | «Бо Він знав, що, коли прийдуть християни, вони...» |
| 2 | 24 | «...досягти, і щойно ви цього досягнете, ви будете вражені...» – missing comma between conjunctions | «...досягти, і, щойно ви цього досягнете, ви будете вражені...» |
| 3 | 33 | «яка це сахаджа система» – case does not follow EN «Sahaja system» (glossary: регістр за оригіналом) | «яка це Сахаджа система» |

## Summary

- Language (L): 6 issues found, 2 approved by Critic
- SY Domain (S): 2 issues found, 1 approved by Critic
- Total corrections applied: 3 (all applied to `transcript_uk.txt`)
- Not run: the automated `spylls` spelling check and the scripted mixed-script check, because the shell was unavailable (see Tooling note).
