# Language Review – 1990-12-25_Christmas-Puja-and-Evening-Program, 2026-12-21

## Process

The review checked `transcript_uk.txt` (full paragraphed Ukrainian text) with 2 reviewers (L and S) and 1 critic filter, comparing it against `transcript_en.txt`, `glossary/AGENTS.md` and `glossary/terms_lookup.yaml`.

Paragraph numbering: ¶1 is the first body paragraph (line 7 of the file), so ¶N is line N+6. Line numbers are also given.

**Tooling note:** every shell command failed in this run because of a sandbox error (`bwrap: Can't create file at .git/config.lock: Read-only file system`). So the `spylls` spell check against `site/dict/uk_UA` and the automated scan for mixed Latin/Cyrillic characters did **not** run. All checks below were done by reading the full text manually.

**Convention kept:** the translation copies the pause commas from the EN transcript (e.g. `out of, Her own, vibrations` → `зі, Своїх власних, вібрацій`). These mark hesitations in the spoken original. Under "Fidelity to the Spoken Original" they are not treated as errors (see L8). The reviewers only added commas that Ukrainian grammar requires, or removed commas copied from English serial-comma style.

## Results

### L. Language (Orthography + Grammar + Punctuation)
| # | Paragraph | Error | Context | Fix |
|---|-----------|-------|---------|-----|
| 1 | ¶8 (l.14) | Unbalanced quotation marks: the man's speech closes with `»` but never opens | `Ось це – ментальне. Як це можливо, щоб верблюд пройшов … і не намагайся мене одурити».` | `Ось це – ментальне. «Як це можливо, щоб верблюд …` |
| 2 | ¶26 (l.32) | Missing comma between two adjacent conjunctions (`що коли`) when no `то/так` follows | `ви можете бачити, що коли це світло падає на очі, яке воно сліпуче` | `що, коли це світло падає` |
| 3 | ¶35 (l.41) | Missing comma between adjacent conjunctions (`що якщо`); the main clause has no `то` | `Я не казала вам раніше, що якщо у вас усередині є інші інтереси, … – такі почуття є міфом` | `що, якщо у вас` |
| 4 | ¶37 (l.43) | Missing comma between adjacent conjunctions (`що коли`); the main clause has no `то` | `Бо ми кажемо Шрі Ґанеші, що коли настане наш час для мокші, Ти, будь ласка, захисти нас.` | `що, коли настане` |
| 5 | ¶27 (l.33) | Extra comma before a single `і` joining homogeneous predicates (copied from the English serial comma) | `застрягають у кастах і віросповіданнях, і думають` | `застрягають у кастах і віросповіданнях і думають` |
| 6 | ¶28 (l.34) | Extra comma before a single `і` before the last list item (English serial comma) | `ця каста, віросповідання, те, се, і все інше` | `те, се і все інше` |
| 7 | ¶49 (l.55) | Sentence after a period starts with a lowercase letter | `…із безмірною любов’ю.` / `і Мої думки завжди зосереджені…` | `І Мої думки` |
| 8 | ¶1, ¶4, ¶11, ¶17, ¶24, ¶26 (passim) | Commas splitting word groups | `хибним, викривленим, шляхом`; `абсолютно, неможливе`; `зі, Своїх власних, вібрацій`; `пішов, до Бога, і, яку справу`; `в, абсолютно в багні`; `звуженої, чакри`; `що, ми хочемо … щоб, ми стали`; `У тому світлі, ви можете бачити` | Remove the commas |
| 9 | ¶9 (l.15) | Comma before a single `і` | `найтонші з найтонших речей, і такі речі, яких наш мозок…` | `речей і такі речі` |
| 10 | ¶46 (l.52) | Comma before a manner phrase with `як` | `не жити, як імператор` | `жити як імператор` |
| 11 | ¶9, ¶14, ¶30 | Euphony (у/в alternation) | `Бог всемогутній`; `Він втілився`; `потрапив в автомобільну аварію` | `усемогутній`; `утілився`; `у автомобільну` |
| 12 | ¶41 (l.47) | Future forms used instead of 1st-person-plural imperative | `тож ходімо, просто розслабимося й насолоджуватимемося` | `розслабмося й насолоджуймося` |

### S. SY Domain (Capitalization + Terminology + Consistency)
| # | Paragraph | Error | Context | Fix |
|---|-----------|-------|---------|-----|
| 1 | ¶14 (l.20) | A divine principle in lowercase, inconsistent with `Інкарнацією Принципу Ґанеші` (¶13) and all `Принцип Махалакшмі/Лакшмі` | `але Махалакшмі прийняла принцип Шрі Ґанеші` | `Принцип Шрі Ґанеші` |
| 2 | ¶24 (l.30) | Atma = the Spirit; the glossary gives `Атма`, and the gloss in the same phrase is `(Дусі)` in uppercase | `І в атмі (Дусі) панівна сила` | `І в Атмі (Дусі)` |
| 3 | ¶44 (l.50) | Plural Deity pronoun mid-sentence must be lowercase (AGENTS.md); EN capital `“They”` copied (2×) | `що «Вони» тут, … але «Вони» мають одне очікування` | `«вони»` (2×; the quotation marks keep the emphasis) |
| 4 | ¶45 (l.51) | Same as S3 (2×) | `Але, «Вони» мають очікування, … тоді «Вони» візьмуться за вас` | `«вони»` (2×) |
| 5 | ¶46 (l.52) | The glossary gives `bhakti → бхакті` in lowercase, as in `(бхакті)` in the same paragraph; EN capital copied | `Є лише Бхакті.` | `Є лише бхакті.` |
| 6 | ¶47 (l.53) vs ¶44 (l.50) | Inconsistent `мати` / `Матері` for Shri Mataji's self-reference | `Бо мати завжди відчуває` vs `з погляду Матері` | `Бо Мати` |
| 7 | ¶13 (l.19) vs ¶42 (l.48) | Inconsistent forms of Sita's name | `як Сітаджі` vs `життя Сіти Джі` | Unify |
| 8 | ¶27 (l.33) | `істина` in lowercase | `що є істиною, а що – неістиною` | `Істиною` |
| 9 | ¶29 (l.35) | `Епоха` in uppercase | `ми в тій Епосі, яку ми називаємо Кріта Юґа` | `епосі` |
| 10 | ¶29 (l.35) | `ґуру` in lowercase while EN has `Guru` | `через те що ви ходили до якогось ґуру` | `Ґуру` |

### Critic Filter
| Source | # | Verdict | Reason |
|--------|---|---------|--------|
| L | 1 | Keep | Real punctuation defect: the closing `»` has no opening mark. The passage is clearly the doubter's speech (`подивись`, `ти просто розповідаєш мені казки`), so the opening `«` goes before `Як це можливо`. The wording is unchanged. |
| L | 2 | Keep | Ukrainian rule: when conjunctions meet (`що коли`, `що якщо`), a comma goes between them unless the second part of a double conjunction (`то`, `так`) follows. None follows here. The EN has no pause comma, so this is not a fidelity issue. |
| L | 3 | Keep | Same rule as L2. The main clause `такі почуття є міфом` has no `то`. |
| L | 4 | Keep | Same rule as L2. The main clause `Ти, будь ласка, захисти нас` has no `то`. |
| L | 5 | Keep | A comma before a single `і` between homogeneous predicates is a punctuation error in Ukrainian. It is an English serial comma, not a pause mark. |
| L | 6 | Keep | Same as L5: a single `і` before the last item of a list takes no comma. |
| L | 7 | Keep | Orthography: a new sentence after a period starts with a capital letter. |
| L | 8 | Remove | These commas copy hesitation pauses marked in the EN transcript (`Her own, vibrations`, `absolutely, not possible`…). The translation uses this convention consistently. Removing the commas would erase marks of the spoken original (template: roughness carried over from what was spoken is not an error). |
| L | 9 | Remove | `і такі речі, яких…` can be read as an added, intensifying member (приєднувальний член), and a comma is allowed there. Not a clear error. |
| L | 10 | Remove | Borderline: either a comparison or a manner reading is possible. Not a clear error. |
| L | 11 | Remove | У/в alternation is a euphony recommendation, and `всемогутній`, `втілився` are standard dictionary forms. Style preference. |
| L | 12 | Remove | The future forms are acceptable as the people's imagined line ("let's go, we'll just relax and enjoy"). Not a grammatical error. |
| S | 1 | Keep | AGENTS.md: `Принцип` is uppercase for a higher, divine principle. The principle of Shri Ganesha is one, and ¶13 in the same passage already has `Принципу Ґанеші`. |
| S | 2 | Keep | AGENTS.md: `Дух` is uppercase for "the Spirit, Atma". The glossary entry is `Атма`. The lowercase is inconsistent with its own gloss `(Дусі)`. |
| S | 3 | Keep | AGENTS.md: plural Incarnation/Deity pronouns mid-sentence are lowercase, and the EN case must not be copied. The pronoun means Jesus and Ganesha. The quotation marks from the EN are kept, so the emphasis stays. |
| S | 4 | Keep | Same as S3. |
| S | 5 | Keep | Glossary form is lowercase `бхакті`. The same paragraph already uses `(бхакті)`. The capital only copies the EN case, which AGENTS.md says not to do. |
| S | 6 | Remove | EN `a mother always feels` is a generic statement, so lowercase is allowed for human mothers in general. The meaning is ambiguous, so the EN case is followed. |
| S | 7 | Remove | Copies the two EN forms (`Sitaji` / `Seeta Ji`). Both are valid honorific spellings, and neither is a glossary violation. |
| S | 8 | Remove | Telling truth from untruth by vibrations is the ordinary sense. AGENTS.md: lowercase for "one truth among others". It is correctly uppercase in ¶42 (`шукати Істину`). |
| S | 9 | Remove | `Епоха` is not a glossary term. The capital follows the EN `Era` and does not break any rule. |
| S | 10 | Remove | False positive: it refers to false or ordinary gurus, which AGENTS.md says are always lowercase (`ґуру`), whatever the EN case. |

### Approved Corrections
| # | Paragraph | Error | Fix |
|---|-----------|-------|-----|
| 1 | ¶8 (l.14) | `Ось це – ментальне. Як це можливо, щоб верблюд` (unbalanced quotation marks) | `Ось це – ментальне. «Як це можливо, щоб верблюд` |
| 2 | ¶14 (l.20) | `прийняла принцип Шрі Ґанеші` | `прийняла Принцип Шрі Ґанеші` |
| 3 | ¶24 (l.30) | `І в атмі (Дусі)` | `І в Атмі (Дусі)` |
| 4 | ¶26 (l.32) | `що коли це світло падає на очі` | `що, коли це світло падає на очі` |
| 5 | ¶27 (l.33) | `у кастах і віросповіданнях, і думають` | `у кастах і віросповіданнях і думають` |
| 6 | ¶28 (l.34) | `те, се, і все інше` | `те, се і все інше` |
| 7 | ¶35 (l.41) | `Я не казала вам раніше, що якщо у вас` | `Я не казала вам раніше, що, якщо у вас` |
| 8 | ¶37 (l.43) | `кажемо Шрі Ґанеші, що коли настане` | `кажемо Шрі Ґанеші, що, коли настане` |
| 9 | ¶44 (l.50) | `«Вони» тут …, але «Вони» мають` | `«вони» тут …, але «вони» мають` |
| 10 | ¶45 (l.51) | `Але, «Вони» мають очікування … тоді «Вони» візьмуться` | `Але, «вони» мають очікування … тоді «вони» візьмуться` |
| 11 | ¶46 (l.52) | `Є лише Бхакті.` | `Є лише бхакті.` |
| 12 | ¶49 (l.55) | `і Мої думки завжди зосереджені` | `І Мої думки завжди зосереджені` |

## Summary

- Language (L): 12 issues found, 7 approved by Critic
- SY Domain (S): 10 issues found, 5 approved by Critic
- Total corrections applied: 12 (14 text changes: S3 and S4 each fix 2 occurrences)

Other checks that found no problems:
- Every Shri Mataji pronoun is uppercase, and so are all singular pronouns for God, Christ and Ganesha.
- Plural Deity pronouns are lowercase, apart from the cases fixed above.
- Glossary terms are rendered correctly: Ґанеша and its case forms, Аґія чакра, Муладхара, Сахасрара, Сахаджа Йоґа / у Сахаджа Йозі, сахаджа йоґи, бадхи, ґани, мокша, Кріта Юґа, Вішва Нірмала Дхарма, Інкарнація, Пуджа, Дух / Святий Дух, Істина, Мати Земля, Господь Ісус Христос, сприятливість.
- Language names are lowercase (англійською, арабською).
- All quotation marks are `«»`, including nested ones.
- The text uses ` – ` dashes, `...` ellipses and typographic apostrophes `’`.
- The translator's addition `[такі люди]` (¶44) and the spoken anomalies, such as `зачала Його в Собі` and `народився Йому`, were left as they are.

Not done: the spylls dictionary spell check and the automated mixed-script scan, because the shell was unavailable (see the tooling note above).
