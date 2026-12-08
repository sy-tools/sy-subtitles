# Language Review – 1981-07-03_The-Search-for-Truth, 2026-12-08

## Process

Review of `transcript_uk.txt` (full paragraphed Ukrainian text) against `transcript_en.txt`,
using 2 reviewers (L – Language, S – SY Domain) + 1 Critic filter, per
`templates/language_review_template.md`, `glossary/AGENTS.md` and `glossary/terms_lookup.yaml`.

"Paragraph" = line number in `transcript_uk.txt` (the same line holds the same paragraph in
`transcript_en.txt`).

### Tooling note – spelling check NOT run

The shell could not start in this run (sandbox error: `bwrap: Can't create file at
.git/config.lock: Read-only file system`), so:

- the `spylls` / hunspell spelling pass against `site/dict/uk_UA` and `site/dict/words_uk.txt`
  was **not** run; spelling was checked by reading only;
- no scripted scan for mixed Latin/Cyrillic characters inside words was possible.

What could be checked without the shell (exact-string probes with the editor): no em-dashes,
no spaced hyphens used as dashes, no single-character ellipses, no double spaces, no U+02BC
apostrophes, no stand-alone Latin `i` / `a`. Apostrophes read as `’` in all 38 places.

Two spellings were left untouched because they look plausible but could not be confirmed
against the dictionary: «всепрощенна» (99) and «звапнене» (24). Worth a glance when the
spelling pass is re-run.

## Results

### L. Language (Orthography + Grammar + Punctuation)
| # | Paragraph | Error | Context | Fix |
|---|-----------|-------|---------|-----|
| 1 | 10 | Missing comma where two conjunctions meet (no «то» follows) | «…в коконі, і хоч би що ми робили, це повертається до нас» | «…і, хоч би що ми робили, це…» |
| 2 | 13 | Direct question ends with a period | «І якщо так, то чи усвідомлюємо ми це.» | «…ми це?» |
| 3 | 16 | Euphony у/в | «Бог вмістив усередині нас» | «Бог умістив» |
| 4 | 19, 22, 28, 29, 31, 81 | Comma after «Тепер», which is not a parenthetical word | «Тепер, ніхто не знає…», «Тепер, усередині нас є…» | drop the comma |
| 5 | 22 | Analytic imperative «давайте» + 1st person plural | «Давайте, будь ласка, покажемо їм зараз.» | «Покажімо їм зараз, будь ласка.» |
| 6 | 28 | Quoted question without «?» | «він не зрозуміє: «Що це за невинність».» | «…: «Що це за невинність?»» |
| 7 | 38 | Missing comma where two conjunctions meet | «…залежності, бо якщо ви так чи інакше відкриваєте себе, свою реальність, ви просто стаєте…» | «…бо, якщо ви…» |
| 8 | 39, 42, 112, 196 | Euphony і/й between vowels | «спрацювало і як», «вада і ось», «агресії і не терпить», «побували і які» | «й» |
| 9 | 46 | Missing comma where two conjunctions meet | «…утримується, але щойно ви її досягли, ви маєте…» | «…але, щойно ви її досягли, …» |
| 10 | 49 | Direct question ends with a period | «Що означає Нірвана, яка є суттєвим пунктом буддійської думки.» | «…думки?» |
| 11 | 58 | Missing comma where two conjunctions meet | «…запитання, бо коли Я поїду, вони просто виринуть» | «…бо, коли Я поїду, …» |
| 12 | 59, 63, 114, 118, 164 | Unclosed parenthesis / no closing punctuation | «(Можете підійти ближче, будь ласка,», «…релігій очікують», «…сказали щось таке», «Так» | close / add punctuation |
| 13 | 63 | Verb number with «більшість» | «більшість цих релігій очікують» | «очікує» |
| 14 | 73 | Direct question ends with a period | «Чи правильно я думаю, … як всесвітню релігію.» | «…релігію?» |
| 15 | 73 | Direct question ends with a period | «…чи Ви все ще вважаєте Христа … ба навіть останнім пророком.» | «…пророком?» |
| 16 | 80 | Missing comma where two conjunctions meet | «…аспектами, тож хай що ви робите, ви робите це цілим» | «…тож, хай що ви робите, …» |
| 17 | 84 | Direct question ends with a period | «То чи скажете ви, що досягнення станції – це останнє [слово?].» | «…[слово?]?» |
| 18 | 88 | Double end punctuation | «…робить?.» | «…робить?» |
| 19 | 99 | Gender shift between noun and pronoun | «одна людина прийшла до Мене, і він отримав» | «і вона отримала» |
| 20 | 99 | Direct question ends with a period | «хіба ми збираємося давати Реалізацію курям чи комахам.» | «…комахам?» |
| 21 | 100 | Direct question ends with a period | «Але хіба людина – не тварина теж.» | «…теж?» |
| 22 | 105 | Extra comma between two conjunctions when «то» follows | «що, якщо робитиме оце, то досягне Бога» | «що якщо робитиме оце, то…» |
| 23 | 106 | Question without «?» | «То яка ж користь знову робити те саме, краще отримайте це всередині себе.» | «…те саме? Краще…» |
| 24 | 153 | Direct question ends with a period | «Передусім, як ці люди можуть бути нещасними.» | «…нещасними?» |
| 25 | 154 | Proper-name spelling | «книга називається «Мільтон»» | ««Мілтон»» |
| 26 | 154, 180, 185 | Accusative after negation | «не отримуєте Реалізацію», «не було дано Реалізацію», «не отримали Реалізацію» | «Реалізації» |
| 27 | 163 | Direct question ends with a period | «Хіба не можна пробудити Кундаліні передчасно.» | «…передчасно?» |
| 28 | 163 | Extra comma between two conjunctions when «то» follows | «мене вчили, що, якщо людина недостатньо духовно розвинена, то ця сила…» | «…що якщо людина…, то…» |
| 29 | 186 | Concessive «хто б … не» | «Хто б із сахаджа йоґів до мене не приходив» | «Хай хто із сахаджа йоґів до мене приходить» |
| 30 | 196 | Quoted question without «?» | «…запитала його: «У скількох ґуру ви побували і які книжки прочитали», – він дав» | «…прочитали?» – він дав» |
| 31 | 196 | Direct question ends with a period | «то навіщо ж приймати хоч когось.» | «…когось?» |
| 32 | 197 | Missing space after ellipsis | «заплющені...[мікрофон зачепили.]» | «заплющені... [мікрофон зачепили.]» |
| 33 | 198 | Direct question ends with a period | «Тобто які гріхи ви можете вчинити порівняно з Океаном Любові Бога.» | «…Бога?» |
| 34 | 199 | Double period | «…даючи Реалізацію.].» | «…даючи Реалізацію.]» |

### S. SY Domain (Capitalization + Terminology + Consistency)
| # | Paragraph | Error | Context | Fix |
|---|-----------|-------|---------|-----|
| 1 | 18, 161 | Kundalini pronoun lowercase, while uppercase in 22 and 36 | «як вона піднімається», «в її існуванні», «коли вона пробивається» | «Вона», «Її» |
| 2 | 22 | Case of the Kundalini pronoun flips inside one sentence | «Ось чому Вона створює…, Вона створює… – і все ж вона ще не проявила себе. … Вона ще не виразила Себе.» | «і все ж Вона ще не проявила Себе» |
| 3 | 27 | Pronouns of the Spirit lowercase | «Бо він задоволений сам собою; його не турбує…» | «Він», «Його» |
| 4 | 29 | Reflexive lowercase with a Deity as subject | «Божество невинності виражає себе, проявляє себе» | «Себе» |
| 5 | 47, 53, 105 | «Прохолодний Вітерець» uppercase; glossary has «прохолодний вітерець», and 40, 155, 161, 197 are lowercase | «відчути Прохолодний Вітерець, що струменить…» | lowercase |
| 6 | 52 | «істота» lowercase against «Первозданна Істота» (34, 46) | «для нас Він – всесвітня істота» | «Всесвітня Істота» |
| 7 | 65, 71, 76 | «друге пришестя» lowercase | «ідеться про друге пришестя» | «Друге пришестя» |
| 8 | 112 | «Реалізована» uppercase against «реалізована душа», «реалізовані» elsewhere | «Коли людина Реалізована» | «реалізована» |
| 9 | 144 | Deity pronoun (Shri Ganesha) lowercase | «адже це той, хто захищає передміхурову залозу» | «Той, Хто» |
| 10 | 144 | Deity pronoun (Shri Ganesha) lowercase | «і я розумію його значення» | «Його значення» |
| 11 | 154 | Uppercase «Він» mid-sentence for William Blake, lowercase «його» later in the paragraph | «– Він говорив про Сахаджа Йоґу…, Він навіть сказав»; «його, Я думаю, не люблять» | «він» (twice) |

### Critic Filter
| Source | # | Verdict | Reason |
|--------|---|---------|--------|
| L | 1 | Keep | Rule: a comma separates two adjacent conjunctions when no «то/так» follows and the subordinate clause can be lifted out. The translator applies it elsewhere (84: «бо, думаючи так, …»). |
| L | 2 | Keep | A direct question. The translator marks questions with «?» even where the EN has a period (22, 111), so this is an oversight. Punctuation only; what was said is untouched. |
| L | 3 | Remove | Euphony is a recommendation, not an error. |
| L | 4 | Remove | «Тепер,» consistently renders the spoken discourse marker "Now,"; without the comma it reads as "nowadays" and changes the meaning. |
| L | 5 | Remove | «Давайте» as a hortative particle is dictionary-attested (colloquial) and sits in a spoken aside; style preference. |
| L | 6 | Keep | A quoted direct question needs «?». |
| L | 7 | Keep | Same rule as L1. |
| L | 8 | Remove | Euphony, optional. |
| L | 9 | Keep | Same rule as L1. |
| L | 10 | Keep | Same as L2. |
| L | 11 | Keep | Same rule as L1. |
| L | 12 | Remove | Carried over from the original: speech interrupted or broken off, the EN has the same. |
| L | 13 | Remove | Both singular and plural agreement are admissible with «більшість» + genitive plural. |
| L | 14 | Keep | Same as L2 («Чи правильно я думаю…»). |
| L | 15 | Keep | Same as L2. |
| L | 16 | Keep | Same rule as L1. |
| L | 17 | Keep | The sentence is a direct question; «[слово?]» is the transcriber's uncertainty mark, not the end punctuation of the sentence. |
| L | 18 | Keep | «?.» is not valid punctuation (typo copied from the EN). |
| L | 19 | Remove | The shift "a person … he" is in the spoken original; repairing it is not allowed. |
| L | 20 | Keep | Same as L2. |
| L | 21 | Keep | Same as L2; the next line answers it as a question. |
| L | 22 | Keep | Rule: no comma between two conjunctions when «то» follows. |
| L | 23 | Remove | The sentence ends in an imperative clause, so a period is defensible; splitting it would restructure what was said. |
| L | 24 | Keep | Same as L2. |
| L | 25 | Remove | Both «Мільтон» and «Мілтон» are attested; not an error. |
| L | 26 | Remove | Accusative after negation is admissible. |
| L | 27 | Keep | Same as L2. |
| L | 28 | Keep | Same rule as L22. |
| L | 29 | Remove | Widespread, admissible construction; style preference. |
| L | 30 | Keep | A quoted direct question needs «?»; the comma before the dash then drops. |
| L | 31 | Keep | Same as L2. |
| L | 32 | Keep | Missing space after punctuation. |
| L | 33 | Keep | Same as L2. |
| L | 34 | Keep | Double period; the other bracketed remarks (56, 61, 119) carry no trailing period. |
| S | 1 | Remove | `AGENTS.md` has no rule for Kundalini pronouns; both passages are internally consistent and describe the mechanism ("it" in the EN). |
| S | 2 | Keep | Same referent in the same sentence; six of the seven pronouns in the passage are already uppercase. |
| S | 3 | Remove | No rule for pronouns of the Spirit; consistent within the passage; EN "it". |
| S | 4 | Remove | Reflexive with the noun «Божество», no personal pronoun; no rule covers it; EN "itself". |
| S | 5 | Remove | The glossary fixes the wording, not the case; uppercase follows the EN where the Breeze is named as that of the Holy Ghost. Unifying six places would be a preference. |
| S | 6 | Remove | Descriptive phrase, not a title; EN lowercase. |
| S | 7 | Remove | Used generically («будь-яке друге пришестя»); EN lowercase; no glossary rule. |
| S | 8 | Remove | The glossary lists both cases for Realized / realized; the case follows the EN ("Realized" here). |
| S | 9 | Keep | Deity pronoun rule; same pattern as «Тим, Хто» (30) and «Той, Кого» (31); Shri Ganesha is «Він / Його» in 149. |
| S | 10 | Keep | Deity pronoun rule, same referent as S9. |
| S | 11 | Remove | Follows the EN ("He" twice, "him" once). Blake's standing is ambiguous for the pronoun rule, so the EN case stays. |

### Approved Corrections
| # | Paragraph | Error | Fix |
|---|-----------|-------|-----|
| 1 | 10 | «…в коконі, і хоч би що ми робили, це…» | «…в коконі, і, хоч би що ми робили, це…» |
| 2 | 13 | «…чи усвідомлюємо ми це.» | «…чи усвідомлюємо ми це?» |
| 3 | 22 | «…і все ж вона ще не проявила себе.» | «…і все ж Вона ще не проявила Себе.» |
| 4 | 28 | ««Що це за невинність».» | ««Що це за невинність?»» |
| 5 | 38 | «…залежності, бо якщо ви так чи інакше…» | «…залежності, бо, якщо ви так чи інакше…» |
| 6 | 46 | «…утримується, але щойно ви її досягли, …» | «…утримується, але, щойно ви її досягли, …» |
| 7 | 49 | «…буддійської думки.» | «…буддійської думки?» |
| 8 | 58 | «…запитання, бо коли Я поїду, …» | «…запитання, бо, коли Я поїду, …» |
| 9 | 73 | «…як всесвітню релігію.» | «…як всесвітню релігію?» |
| 10 | 73 | «…ба навіть останнім пророком.» | «…ба навіть останнім пророком?» |
| 11 | 80 | «…аспектами, тож хай що ви робите, …» | «…аспектами, тож, хай що ви робите, …» |
| 12 | 84 | «…це останнє [слово?].» | «…це останнє [слово?]?» |
| 13 | 88 | «…робить?.» | «…робить?» |
| 14 | 99 | «…курям чи комахам.» | «…курям чи комахам?» |
| 15 | 100 | «Але хіба людина – не тварина теж.» | «Але хіба людина – не тварина теж?» |
| 16 | 105 | «…що, якщо робитиме оце, то…» | «…що якщо робитиме оце, то…» |
| 17 | 144 | «…адже це той, хто захищає…» | «…адже це Той, Хто захищає…» |
| 18 | 144 | «…і я розумію його значення.» | «…і я розумію Його значення.» |
| 19 | 153 | «…як ці люди можуть бути нещасними.» | «…як ці люди можуть бути нещасними?» |
| 20 | 163 | «…Кундаліні передчасно.» | «…Кундаліні передчасно?» |
| 21 | 163 | «…вчили, що, якщо людина…, то…» | «…вчили, що якщо людина…, то…» |
| 22 | 196 | «…які книжки прочитали», – він дав…» | «…які книжки прочитали?» – він дав…» |
| 23 | 196 | «…приймати хоч когось.» | «…приймати хоч когось?» |
| 24 | 197 | «…не заплющені...[мікрофон зачепили.]» | «…не заплющені... [мікрофон зачепили.]» |
| 25 | 198 | «…з Океаном Любові Бога.» | «…з Океаном Любові Бога?» |
| 26 | 199 | «…даючи Реалізацію.].» | «…даючи Реалізацію.]» |

## Summary

- Language (L): 34 issues found, 23 approved by Critic
- SY Domain (S): 11 issues found, 3 approved by Critic
- Total corrections applied: 26 (all verified in `transcript_uk.txt` by re-reading the file after the edits)
- Not done: `spylls` spelling pass and scripted mixed-script scan (shell unavailable, see Tooling note)

Checked and found in order: Shri Mataji's pronouns (always uppercase), pronouns of Christ,
Mohammed, Krishna and the Goddess, lowercase plural for the Incarnations, glossary terms
(Сахаджа Йоґа / у Сахаджа Йозі, сахаджа йоґ, Аґія, Муладхара чакра, Вішуддхі, Сахасрара,
обумовленість, блокується, віддача на милість, Нірвана, Нірвічара самадхі, Реалізація,
Царство Боже, Мати Земля, Інкарнації, Божество), lowercase language name, quotation marks «»
at both levels, en-dashes with spaces, three-dot ellipses.
