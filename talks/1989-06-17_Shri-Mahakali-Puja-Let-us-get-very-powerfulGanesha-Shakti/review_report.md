# Language Review – 1989-06-17 Shri Mahakali Puja: Let us get very powerful Ganesha Shakti

## Process

Reviewed `transcript_uk.txt` (full paragraphed Ukrainian text) against the English
original (`transcript_en.txt`), the glossary (`terms_lookup.yaml`,
`terms_context.yaml`) and the orthography/capitalization rules in
`glossary/AGENTS.md`, using 2 reviewers (L + S) + 1 Critic filter, per
`templates/language_review_template.md`.

Paragraph numbers (¶) below are line numbers in `transcript_uk.txt`
(¶1–4 = header, ¶6–11 = the talk, ¶12–31 = the conversation after the Puja).

Automated character-level checks run across the whole file found nothing to
correct on these axes, so they produced no findings:

- No Latin letters anywhere in the text; no Russian-only letters (`ы э ъ ё`). ✓
- Quotation marks: only `«»` (8 pairs, all balanced); no `""` or `„“`. ✓
- Apostrophe: only `’` (U+2019, 5×); no straight `'`. ✓
- Dashes: only en-dash `–` (U+2013, 30×) with spaces; hyphens occur only inside
  words (`як-от`, `пліч-о-пліч`, `будь-хто`, `А-а-а`). ✓
- Ellipsis: `...` with no space before (¶22, ¶29). ✓
- No double spaces, no space before `, . ; : ? !`, no missing space after them,
  no trailing whitespace; brackets `()` and `[]` balanced. ✓
- First-person pronoun of Shri Mataji: no lowercase `я` anywhere. ✓
- Language names lowercase (`англійська`, `українська`, `гінді`). ✓
- Mandatory euphony (`у` before `в-/ф-`, `в` between consonants, `й` after a
  consonant): no violations. ✓

## Results

### L. Language (Orthography + Grammar + Punctuation)

| # | Paragraph | Error | Context | Fix |
|---|-----------|-------|---------|-----|
| L1 | ¶10 | Extra comma: `тепер` is an adverb, not a parenthetical word, and is not set off. The other four sentence-initial `Тепер` in this text (¶8, ¶10 ×3) have no comma; the English has none either (`Now Shri Ganesha has aspects`) | `**Тепер, у** Шрі Ґанеші є аспекти, як Я їм розповідала…` | `**Тепер у** Шрі Ґанеші є аспекти…` |
| L2 | ¶10 | Missing comma where two conjunctions meet (`що` + `хоч би що`): the inner clause can be lifted out and no `то/тоді` follows, so it is set off on both sides | `страждань так багато, **що хоч би що** ви пробували, страждання є` | `…так багато, **що, хоч би що** ви пробували, страждання є` |
| L3 | ¶10 | Same rule (`хоча` + `щоб`): the purpose clause is embedded and must be set off on both sides | `**Хоча щоб** справити враження на людей, можливо, це могло б допомогти, але все ж…` | `**Хоча, щоб** справити враження на людей, можливо, це могло б допомогти…` |
| L4 | ¶10 | Same rule (`бо` + `навіть якщо`), mid-sentence, no `то/тоді` after the inner clause | `…не слід засмучуватися, **бо навіть якщо** ви одна людина, ви – Святий` | `…засмучуватися, **бо, навіть якщо** ви одна людина, ви – Святий` |
| L5 | ¶11 | Unpaired comma separates the subject group from its predicate: the restating phrase `чи всі ці проблеми негативності` is opened with a comma but never closed | `Усі ці проблеми колективності, чи всі ці проблеми **негативності мають** бути знищені…` | `…колективності, чи всі ці проблеми **негативності, мають** бути знищені…` |
| L6 | ¶28 | Missing sentence-final period on a dialogue line (every other spoken line ends with terminal punctuation) | `Йоґиня: **Кедр**` | `Йоґиня: **Кедр.**` |
| L7 | ¶10 | Two colons in one sentence | `Тож це ще одна проблема **его: вони думають: «**О, вони дуже прославлені…»` | `…проблема его – вони думають: «…»` |
| L8 | ¶10 | Comma between two subordinate clauses under one `що`, joined by a single `і` | `не така, що ви просто вселяєте в когось якогось **духа, і людина** якийсь час почувається…` | `…якогось духа і людина якийсь час…` |
| L9 | ¶8 | Accusative instead of genitive after negation; also differs from the parallel sentence just before it (`не прийняв такого чоловіка`) | `Фрейд – ніхто б не прийняв **таку людину**.` | `…не прийняв **такої людини**.` |
| L10 | ¶7 | Euphony: `із` preferred before a sibilant | `але **з самого** початку` | `але **із самого** початку` |
| L11 | ¶6 | Euphony: `й` preferred after a vowel | `як Махакалі **і** створила`, `температуру **і** все таке` | `Махакалі **й** створила`, `температуру **й** усе таке` |
| L12 | ¶8–10 | Correlate `якщо…, тоді` instead of the standard `якщо…, то` | `якщо в нас сильна Муладхара, **тоді** Сила Махакалі…` (and 6 more) | `якщо…, **то**…` |
| L13 | ¶10 | Mixed predicative case within one sentence (nominative, then instrumental) | `маємо бути дуже **задоволені** собою і маємо бути **впевненими**` | `…задоволеними… впевненими` |

### S. SY Domain (Capitalization + Terminology + Consistency)

| # | Paragraph | Error | Context | Fix |
|---|-----------|-------|---------|-----|
| S1 | ¶6–11 | Mixed capitalization of the same concept: `сила Махакалі` (¶6 ×2, ¶10) vs `Сила Махакалі` (¶7, ¶9, ¶11) | `першою на цю Землю прийшла **сила** Махакалі` / `цю Муладхару створила **Сила** Махакалі` | unify casing |
| S2 | ¶14–31 | Dialogue label written in full, while the glossary gives `ШМ` for `Shri Mataji (dialogue label)` | `**Шрі Матаджі:** Я завжди обожнювала кедр.` | `**ШМ:** …` |
| S3 | ¶6 | Word order differs from the glossary entry `Devi Puja → Деві Пуджа` | `така сама, як і **Пуджа Деві**, яку ви проводите` | `…як і **Деві Пуджа**…` |
| S4 | ¶10 | Capitalized noun for ordinary people (`Святий` said of the yogis) | `ви – **Святий**, а **Святий** приносить усю удачу` | `святий` |
| S5 | ¶10 | `Дух` is an always-uppercase spiritual term, here lowercase | `ви просто вселяєте в когось якогось **духа**` | `Духа` |
| S6 | ¶9 | `чайтанью` lowercase, while the glossary's related entries are uppercase (`Парамчайтанья`, `Чайтанья Лахарі`) | `світло Махакалі має сяйво – **чайтанью**` | `Чайтанью` |
| S7 | ¶10 | `свастика` lowercase although the English capitalizes `Swastika`, alongside uppercase `Омкара` | `ви бачите його як **свастику**` | `Свастику` |
| S8 | ¶6, ¶10 | `Пуджа Махакалі` in the body vs `Махакалі Пуджа` in the title (¶2) | `«Проведімо **Пуджу Махакалі**»` | unify word order |

Checked by S and found correct (no finding): all Shri Mataji pronouns uppercase
(`Я`, 20+ occurrences); Adi Shakti / Mahakali pronouns uppercase (`Вона`, `Нею`,
`Її` – including `all her powers` → `всі Її сили`, where the English is
lowercase); `Істину/Істини` ×3, `Реалізацію`, `Пуджа` (all 8 forms) uppercase;
`Шрі Ґанеша` declined per `terms_context.yaml` (`Ґанешу`, `Ґанеші`, `Ґанешею`);
`Сахаджа Йоґа/Йоґи/Йоґу` with `ґ`; `сахаджа йоґів` lowercase; `Муладхара чакра`,
`Кундаліні`, `Омкара`, `бхутів`, `блокуватися` (catching), `сприятливість`
(auspiciousness), `его`, `колективність`, `ґуру`, `ґотра` – all per glossary;
closing blessing `Нехай Бог благословить вас.` matches `May God bless you.`

### Critic Filter

| Source | # | Verdict | Reason |
|--------|---|---------|--------|
| L | L1 | **Keep** | Genuine punctuation error: `тепер` is never parenthetical. Corpus practice agrees – a comma after sentence-initial `Тепер` appears almost only before a subordinate clause (`Тепер, якщо…`, `Тепер, коли…`), which is not the case here. Removing it also makes the text consistent with its own four other `Тепер`. |
| L | L2 | **Keep** | Clear-cut rule on adjacent conjunctions (Правопис, comma in a complex sentence): comma between them when the inner clause is removable and no `то/тоді` follows. Contrast ¶9 `що якщо…, тоді…`, correctly left without one. |
| L | L3 | **Keep** | Same rule as L2; `Хоча, можливо, це могло б допомогти, але…` stands without the purpose clause, so the clause is embedded and needs both commas. |
| L | L4 | **Keep** | Same rule as L2/L3; kept for consistency with them. The sentence-initial `Бо навіть якщо…` in ¶11 is a different case (no comma after an opening conjunction) and is left alone. |
| L | L5 | **Keep** | A single comma between subject and predicate is an error either way. The phrase restates the subject (`collectivity problems, or all these negativity problems`), so the pair is closed rather than the comma dropped – this keeps the spoken pause the translator marked. |
| L | L6 | **Keep** | Genuine punctuation omission. The English line also lacks the period, but that is a typo in the source, not content – fidelity to the spoken original concerns words, not a dropped full stop. |
| L | L7 | **Remove** | Two colons in a row are discouraged, not wrong; each one is correctly placed on its own (explanation, then direct speech). Style preference. |
| L | L8 | **Remove** | Borderline: the second clause has its own subject and reads as a consequence in a three-part chain (`…, і людина…, а потім усе скінчено`). The comma is defensible; not a clear error. |
| L | L9 | **Remove** | Both genitive and accusative are standard after negation in modern Ukrainian. Not an error. |
| L | L10 | **Remove** | `із` before a single sibilant + vowel is a preference, not a requirement; `з самого початку` is the normal form. |
| L | L11 | **Remove** | Optional euphony; `і` after a vowel is permitted. Trivial. |
| L | L12 | **Remove** | Mirrors the spoken `if… then`; the same correlate is used throughout the corpus. Style, not error. |
| L | L13 | **Remove** | Both cases are grammatical in the compound predicate. Style preference. |
| S | S1 | **Remove** | False positive. The casing follows the source exactly: `the Mahakali force` / `this force of Mahakali` → `сила`; `Mahakali Power` / `Her Power` / `Shri Ganesh Power` → `Сила`. A deliberate, consistent mapping – flattening it would lose the source's distinction. |
| S | S2 | **Remove** | False positive. The glossary's `ШМ` is for subtitles (`В субтитрах діалогів…`). Transcripts across the corpus use the full `Шрі Матаджі:` label (1100+ lines). |
| S | S3 | **Remove** | False positive. The source is a possessive (`the Devi's puja`), not the fixed name `Devi Puja`; the glossary itself allows both orders for the parallel `Пуджа Ґуру / Ґуру Пуджа`. |
| S | S4 | **Remove** | False positive. Mirrors the English (`you are a Saint, and a Saint brings…`). The lowercase rule for regular people is about pronouns. |
| S | S5 | **Remove** | False positive. Here `spirit` is a possessing entity put into a person, not the Spirit (Atma); lowercase is correct and matches the lowercase English. |
| S | S6 | **Remove** | Mirrors the lowercase `chaitanya` of the source; lowercase is also the majority form in the corpus. |
| S | S7 | **Remove** | `свастика` is a common noun in Ukrainian and lowercase in every other transcript in the corpus; `хрест` beside it is lowercase too. |
| S | S8 | **Remove** | The title follows the published talk title (`Shri Mahakali Puja`); the body renders `the puja for Mahakali` / `Mahakali puja` in natural genitive order. Both orders are established in the corpus. |

### Approved Corrections

| # | Paragraph | Error | Fix |
|---|-----------|-------|-----|
| 1 | ¶10 | `Тепер, у Шрі Ґанеші є аспекти` (extra comma) | `Тепер у Шрі Ґанеші є аспекти` |
| 2 | ¶10 | `так багато, що хоч би що ви пробували, страждання є` (missing comma) | `так багато, що, хоч би що ви пробували, страждання є` |
| 3 | ¶10 | `Хоча щоб справити враження на людей, можливо,` (missing comma) | `Хоча, щоб справити враження на людей, можливо,` |
| 4 | ¶10 | `бо навіть якщо ви одна людина, ви – Святий` (missing comma) | `бо, навіть якщо ви одна людина, ви – Святий` |
| 5 | ¶11 | `проблеми колективності, чи всі ці проблеми негативності мають бути` (unpaired comma) | `проблеми колективності, чи всі ці проблеми негативності, мають бути` |
| 6 | ¶28 | `Йоґиня: Кедр` (missing period) | `Йоґиня: Кедр.` |

## Summary

- Language (L): 13 issues found, 6 approved by Critic
- SY Domain (S): 8 issues found, 0 approved by Critic
- Total corrections applied: 6 (all punctuation; 4 in ¶10, 1 in ¶11, 1 in ¶28)

The translation is terminologically clean: every glossary term, deity pronoun and
spiritual-term capitalization checked out, and the translator's bracketed
additions (`[які]`, `[між собою]`, `[негативні сили]`) and the roughness carried
over from the spoken original were left untouched.
