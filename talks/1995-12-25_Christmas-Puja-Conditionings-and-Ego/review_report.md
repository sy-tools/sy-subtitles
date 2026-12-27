# Language Review – 1995-12-25_Christmas-Puja-Conditionings-and-Ego, 2026-12-21

## Process

Reviewed `transcript_uk.txt` (talk + puja section, 470 lines) against `transcript_en.txt`,
using 2 parallel reviewers (L, S) + 1 critic filter, per `templates/language_review_template.md`.
Paragraph numbers below are line numbers in `transcript_uk.txt`.

**Tooling note:** the Bash sandbox failed to start in this run
(`bwrap: Can't create file at .git/config.lock: Read-only file system`), so the automated
`spylls` hunspell check and a scripted Latin/Cyrillic mixed-character scan could **not** be run.
Orthography was checked manually by reading the full text. The only Latin characters seen are
the intended abbreviations `IQ` / `EQ` (¶26, ¶29).

## Results

### L. Language (Orthography + Grammar + Punctuation)
| # | Paragraph | Error | Context | Fix |
|---|-----------|-------|---------|-----|
| 1 | 8 | Calque with the wrong construction: «є + instrumental» means "is Sanskrit", but the sense is "it's all in Sanskrit" | Усе це є санскритом; Я читала | Усе це – санскритом; Я читала |
| 2 | 31 | Homogeneous predicates with different government share one object: «допомагати» takes the dative, but «Реальність» is accusative | не допомагають, не підтримують і не живлять Реальність | не допомагають Реальності, не підтримують і не живлять її |
| 3 | 38 | Comma before a single «або ж» between predicates | нічого поганого, або ж можу бачити | нічого поганого або ж можу бачити |
| 4 | 52 | Unmatched closing quotation mark (Her reply in ¶51–52 is otherwise unquoted) | спекотною країною?» Але: | спекотною країною? Але: |
| 5 | 54 | Extra period after direct speech ending in «?» | Що з ним сталося?». | Що з ним сталося?» |
| 6 | 56 | Missing opening quotation mark for Her reply (closing » present; ¶57 continues in quotes) | «Це дірчасті штани». Дірчасті?!» | «Це дірчасті штани». «Дірчасті?!» |
| 7 | 58 | Comma before the dash | безглузді люди, – не лише | безглузді люди – не лише |
| 8 | 74 | Extra period after direct speech ending in «?» | «То що ж мені робити?». | «То що ж мені робити?» |
| 9 | 75 | Imperative used inside a relative clause, which is ungrammatical | іншу книжку, в якій скажіть: | іншу книжку, в якій скажете: |
| 10 | 85 | «на івриті» – prepositional construction with a language name | На івриті його теж називають вином. | Івритом його теж називають вином. |
| 11 | 115 | Extra period after direct speech ending in «?» | «Щось із ним негаразд, чи що?». Він | «Щось із ним негаразд, чи що?» Він |
| 12 | 126 | Active participle in -юч- (просвітлюючі) | такі глибокі й такі просвітлюючі | такі глибокі й такі просвітлювальні |
| 13 | 133 | Extra period after direct speech ending in «?» | чому Його розіп’яли?». Тепер | чому Його розіп’яли?» Тепер |
| 14 | 154 | Hyphen-minus used as a dash in broken-off speech | залишили цей -» | залишили цей –» |
| 15 | 155, 193 | Period after a stage note that follows a finished sentence | (Сміх, Шрі Матаджі сміється). Я сказала / (Сміється). Тож | no period after the parenthesis |
| 16 | 211 | Comma before a single «і» between predicates | робить усілякі речі, і робить усе це | робить усілякі речі і робить усе це |
| 17 | 239, 408, 467, 469 | Single-character ellipsis «…» (U+2026); project rule (`glossary/AGENTS.md`) requires `...` | Сім жінок… / чекаємо…» / не… лише / Раджеш… | `...` in all 4 places |

### S. SY Domain (Capitalization + Terminology + Consistency)
| # | Paragraph | Error | Context | Fix |
|---|-----------|-------|---------|-----|
| 1 | 53 | Inconsistent capitalization of a title: «королева» is lowercase earlier in the same paragraph, and in Ukrainian titles are written lowercase | якщо вас запросила королева … прийоми Королеви | прийоми королеви |
| 2 | 155 | Name differs from the glossary entry «Kabir → Кабір» | «Кабіра сказав», – Кабіра був одним із тих | Кабір |
| 3 | 328–329 | Glossary form is «Mahat-ahamkara → Махат-Аханкара»; the translator applied glossary forms to the other names in this list (Хіраньяґарбха, Сат-Чід-Ананда) | Шрі Махат-аханкара | Шрі Махат-Аханкара (both lines) |
| 4 | 352–357 | Glossary: «сахаджа йоґ», no hyphen | Шрі Парі-пурна сахаджа-йоґі | сахаджа йоґі |
| 5 | 82 | «Церква» is capitalized in the name of a denomination | на Католицьку Церкву | на Католицьку церкву |

**Checked by S and found correct:**
- **Shri Mataji's pronouns** are uppercase throughout, including «Моя онука спитала Мене», «Що Ти думаєш» and «(Шрі Матаджі виправляє Себе)».
- **Pronouns for individual Incarnations are uppercase:** Christ, Mahavira, Shri Krishna, Mohammed Sahib, Ganesha, Shiva, and Kundalini (Вона).
- **Incarnations in the plural are lowercase mid-sentence** (¶134–136, ¶153 «ображають їх»).
- **Ordinary people are lowercase:** the king, Khilpil, Muawiya, Freud, Raphael, and people quoted saying «я».
- **Glossary terms match the dictionary:**
  - Аґія / Аґія чакра (declined forms are correct), Набхі чакра, Вішуддхі, Парамчайтанья, Екадаша Рудри
  - Сахаджа Йоґа / у Сахаджа Йозі, сахаджа йоґи / йоґів, сахаджа йоґ і сахаджа йоґиня
  - Шуддха Іччху, бандхан, тапасья / тапасьї, Даттатрейя, Хазрат-Алі, Г’янешвара
  - Ґанеша Атхарва Шірша, Аарті, Махамантра, обумовленість, and умовність (¶186, where the speaker said "condition")
  - блокування (catching), стан свідка, сходження, «Нехай Бог благословить усіх вас»
- **Spiritual terms are capitalized by meaning:**
  - Дух; Істина (Truth) vs істина (Hitler's idea, ¶30)
  - Реалізація; Царство Боже
  - Інкарнація (always uppercase)
  - Пуджа (the puja to Shri Mataji)
  - майя (illusion)
  - ґуру (a false guru)
  - Земля (EN capitalizes "Earth")
- **Language names are lowercase** (санскритом, гінді, маратхі, івриту).
- **Translator's bracketed additions** ([це там, де], [утримання], [підготувати], [увійшов], [причастя], [людина], etc.) are kept as they are.

### Critic Filter
| Source | # | Verdict | Reason |
|--------|---|---------|--------|
| L | 1 | Keep | «Усе це є санскритом» says that the content *is* the Sanskrit language. The dash ellipsis gives the intended "it's all [written] in Sanskrit" without adding words that weren't spoken. |
| L | 2 | Keep | Shared object with conflicting verb government (dat. vs acc.) is a grammatical error in Ukrainian. The fix keeps every spoken element. |
| L | 3 | Remove | «або ж» opens an added, contrasting statement (приєднувальна конструкція), where a comma is acceptable. Not a clear-cut error. |
| L | 4 | Keep | An orphan closing » is a typographic error, not spoken roughness. Removing it makes ¶52 match the unquoted reply in ¶51. |
| L | 5 | Keep | Ukrainian punctuation: no period after » when the quotation ends with «?». The same text does this correctly elsewhere (¶9, ¶56). |
| L | 6 | Keep | The reply has a closing » but no opening «. ¶57 continues the exchange in quotes. Adding « pairs the marks. |
| L | 7 | Remove | The sentence changes course mid-way («люди, – не лише неосвічені…»), so the comma + dash marks spoken roughness. Borderline, not a clear error. |
| L | 8 | Keep | Same rule as L5. |
| L | 9 | Keep | An imperative cannot be the predicate of a relative clause («в якій скажіть»). |
| L | 10 | Remove | «на івриті» is widespread and accepted usage. Changing it is a purist style preference. |
| L | 11 | Keep | Same rule as L5. |
| L | 12 | Remove | Participles in -юч- are discouraged stylistically but not prohibited by Правопис 2019. Style preference. |
| L | 13 | Keep | Same rule as L5. |
| L | 14 | Keep | A hyphen-minus is not a dash. The project requires `–` (U+2013). |
| L | 15 | Remove | These stage notes mirror the EN transcript's typography. Not a language error. |
| L | 16 | Remove | «і робить усе це лише для того…» adds extra information (приєднувальний член), so the comma is permissible. EN also has a pause (semicolon). |
| L | 17 | Keep | Explicit project orthography rule (`glossary/AGENTS.md`: Ellipsis `...`). Objective and consistent. |
| S | 1 | Keep | Same referent written in two cases within one paragraph. Ukrainian writes the title «королева» lowercase. Capital К is an English calque. |
| S | 2 | Remove | The spoken form is "Kabira" (EN transcript). Per "Fidelity to the Spoken Original", a name stays as spoken. It is consistent within the text and declines correctly. |
| S | 3 | Keep | Explicit glossary entry «Махат-Аханкара». The translator already applied glossary forms to other names in the same list. |
| S | 4 | Remove | These are Sanskrit names in the 108 names (sahaja-yogī), not the Ukrainian common noun the glossary rule covers. Mantra-name hyphenation mirrors the EN list. |
| S | 5 | Remove | «Католицька Церква» with a capital is common in religious usage. Not a clear error. |

### Approved Corrections
| # | Paragraph | Error | Fix |
|---|-----------|-------|-----|
| 1 | 8 | Усе це є санскритом; | Усе це – санскритом; |
| 2 | 31 | не допомагають, не підтримують і не живлять Реальність. | не допомагають Реальності, не підтримують і не живлять її. |
| 3 | 52 | спекотною країною?» Але: | спекотною країною? Але: |
| 4 | 53 | прийоми Королеви | прийоми королеви |
| 5 | 54 | Що з ним сталося?». | Що з ним сталося?» |
| 6 | 56 | «Це дірчасті штани». Дірчасті?!» | «Це дірчасті штани». «Дірчасті?!» |
| 7 | 74 | «То що ж мені робити?». | «То що ж мені робити?» |
| 8 | 75 | в якій скажіть: | в якій скажете: |
| 9 | 115 | «Щось із ним негаразд, чи що?». Він | «Щось із ним негаразд, чи що?» Він |
| 10 | 133 | чому Його розіп’яли?». Тепер | чому Його розіп’яли?» Тепер |
| 11 | 154 | залишили цей -» | залишили цей –» |
| 12 | 239, 408, 467, 469 | Сім жінок… / чекаємо…» / не… лише / Раджеш… | Сім жінок... / чекаємо...» / не... лише / Раджеш... |
| 13 | 328, 329 | Шрі Махат-аханкара | Шрі Махат-Аханкара |

## Summary

- Language (L): 17 issues found, 11 approved by Critic
- SY Domain (S): 5 issues found, 2 approved by Critic
- Total corrections applied: 13 (17 individual text changes: ellipsis ×4, Махат-Аханкара ×2, 11 single edits), all applied to `transcript_uk.txt`
- Not performed: automated `spylls` spelling check and scripted Latin/Cyrillic scan, because the Bash sandbox failed to start in this run (see the Tooling note above).
