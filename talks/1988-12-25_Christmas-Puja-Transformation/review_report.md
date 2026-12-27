# Language Review – 1988-12-25_Christmas-Puja-Transformation, 2026-12-21

## Process

`transcript_uk.txt` was reviewed by two reviewers (L, S) and one critic, as set out in `templates/language_review_template.md`. The English original (`transcript_en.txt`), `glossary/AGENTS.md` and `glossary/terms_lookup.yaml` were used as references.

"Paragraph" means the line number in `transcript_uk.txt`. Lines 1–4 are the header, line 6 is the title line and lines 7–45 are the talk.

**Tooling note:** the Bash tool did not work in this run. Every command failed with a sandbox error (`bwrap: Can't create file at .../.git/config.lock: Read-only file system`), so `spylls` could not be run and there was no automated character scan for Latin/Cyrillic homoglyphs, apostrophes or dashes. Spelling was checked by reading the text. Two doubtful word forms were looked up directly in `site/dict/uk_UA.dic`: `невігластво` (the base form of `невігластва`/`невіглаством`, lines 8 and 13) and `намарно` (line 41). Both are in the dictionary. The apostrophes (’), en dashes ( – ), ellipses (...) and quotation marks («») looked consistent when the text was read.

## Results

### L. Language (Orthography + Grammar + Punctuation)
| # | Paragraph | Error | Context | Fix |
|---|-----------|-------|---------|-----|
| 1 | 27 | Missing comma where a coordinating and a subordinating conjunction meet (`але` + `оскільки`). No `то/так` follows the subordinate clause, so a comma is needed between them | «Хоч він і був політичним лідером, але оскільки він був реалізованою душею, він сказав…» | «…, але, оскільки він був реалізованою душею, він сказав…» |
| 2 | 28 | Missing comma where two subordinating conjunctions meet (`що` + `доки`). The `доки` clause can be removed without rebuilding the sentence, and no `то` follows | «І він знав, що доки Дух не пробуджений, люди робитимуть…» | «І він знав, що, доки Дух не пробуджений, люди робитимуть…» |
| 3 | 42 | Comma before a single `і` joining two `що`-clauses that may be homogeneous | «…таку велику річ, і що ми з нею робитимемо» | «…таку велику річ і що ми з нею робитимемо» |
| 4 | 15 / 25 | Comma after sentence-initial `Тож` before a subordinate clause is inconsistent (`Тож, щоб…` vs `Тож щоб…`) | «Тож, щоб розірвати це, …» / «Тож щоб вивести людей…» | Make consistent |
| 5 | 38 | Comma before `і` joining clauses that share the subordinating `бо` | «бо ви знаєте Істину, ви в радості, і ваша увага просвітлена» | «…ви в радості і ваша увага просвітлена» |

### S. SY Domain (Capitalization + Terminology + Consistency)
| # | Paragraph | Error | Context | Fix |
|---|-----------|-------|---------|-----|
| 1 | 35 | Mixed case `Реалізовані душі`. The glossary allows `Реалізована Душа` or `реалізована душа`, not a mix of the two. The same paragraph (and lines 26–27) uses lowercase `реалізовані душі` in the same sense, and AGENTS.md says case follows meaning, not the EN casing | «Тепер ми Реалізовані душі, посидьмо на дереві…» | «Тепер ми реалізовані душі, посидьмо на дереві…» |
| 2 | 38 | `Істину` is uppercase, but the EN has lowercase *the truth* | «бо ви знаєте Істину» | Check case |
| 3 | 32 | Capitalized relative pronoun `Який` referring to Christ | «день народження Христа, Який був Духом» | Check case |

### Critic Filter
| Source | # | Verdict | Reason |
|--------|---|---------|--------|
| L | 1 | Keep | Standard comma rule for adjacent conjunctions. The `але` stands mid-sentence (it heads the main clause after `Хоч…`), and no `то/так` follows the embedded `оскільки` clause, so the comma is required |
| L | 2 | Keep | Textbook case of `що, доки…`: the `доки` clause can be removed without changing the rest of the sentence («він знав, що люди робитимуть…»), so the comma is required |
| L | 3 | Remove | The two clauses are not clearly homogeneous. The first, after the dash, explains «відповідальність»; the second is an indirect question («what are we going to do about it») that attaches loosely, as in the spoken original. Borderline case, not a clear error |
| L | 4 | Remove | Both are acceptable. A comma after a sentence-initial conjunction before a subordinate clause is optional, so this is style, not an error |
| L | 5 | Remove | Strict application of a minor rule. The comma follows the spoken rhythm, and the sentence is not wrong |
| S | 1 | Keep | A real inconsistency in terminology and capitalization. The hybrid form is not a glossary form, and lowercase matches the identical self-description earlier in the same paragraph |
| S | 2 | Remove | False positive. In the context of «Сат-Чід-Ананда», *truth* is Sat, the absolute Truth, which AGENTS.md says takes uppercase whatever the EN casing |
| S | 3 | Remove | Not an error. Uppercase pronouns for an Incarnation in the singular follow the AGENTS.md rules, and the capitalization is consistent within the text |

### Approved Corrections
| # | Paragraph | Error | Fix |
|---|-----------|-------|-----|
| 1 | 27 | «але оскільки» – missing comma where the conjunctions meet | «але, оскільки» |
| 2 | 28 | «що доки» – missing comma where the conjunctions meet | «що, доки» |
| 3 | 35 | «Реалізовані душі» – mixed capitalization, not a glossary form | «реалізовані душі» |

## Other checks (no issues found)

- **Deity pronouns:** Shri Mataji is always uppercase (Я/Мені/Мене/Тобі in the prayer quote). God is uppercase (Він, line 16). Shivaji, a realised soul and not an Incarnation, is correctly lowercase (він). Regular people are lowercase.
- **Glossary terms** match the glossary: сахаджа йоґ/йоґи/йоґам/йоґа (lowercase, no hyphen), Сахаджа Йоґа / у Сахаджа Йозі, Самореалізація, Калі Юґа, Сат-Чід-Ананда, Атма, обумовленість, его, вібрації, Шакті, Шіваджі, Ґанапатіпуле, Різдвяна Пуджа, Матінко, «Нехай Бог благословить усіх вас».
- **Language names** are lowercase (англійська, маратхі).
- **Spiritual terms:** Дух (Spirit) is uppercase throughout. дхарма is lowercase in «дхарму Духа», which matches the lowercase EN and is allowed by AGENTS.md. Шакті is uppercase, following the EN, where the meaning is the divine power within. Сахадж is uppercase, following the EN.
- **Fidelity:** the translator's additions in brackets (`[і]`, `[цього]`) and the repetitions from the spoken original («які вірять, які вірять», «якщо ви досягли цього стану» ×2) are kept, as AGENTS.md requires.
- **Euphony:** the у/в and і/й alternations are correct throughout.

## Summary

- Language (L): 5 issues found, 2 approved by Critic
- SY Domain (S): 3 issues found, 1 approved by Critic
- Total corrections applied: 3
