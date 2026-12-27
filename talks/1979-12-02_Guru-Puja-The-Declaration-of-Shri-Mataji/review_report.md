# Language Review – 1979-12-02_Guru-Puja-The-Declaration-of-Shri-Mataji, 2026-12-14

## Process

Review of `transcript_uk.txt` (full paragraphed Ukrainian text) against `transcript_en.txt`,
`glossary/AGENTS.md` and `glossary/terms_lookup.yaml`, using 2 reviewers (L – Language,
S – SY Domain) + 1 Critic filter, per `templates/language_review_template.md`.

"Paragraph" in the tables below is the line number in `transcript_uk.txt`
(lines 1–4 are the header, the talk starts at line 6).

### Tooling note

The shell could not be started in this run: every command failed during sandbox set-up with
`bwrap: Can't create file at …/.git/config.lock: Read-only file system`. As a result:

- the `spylls` / hunspell spelling pass (`site/dict/uk_UA`, `site/dict/words_uk.txt`) was **not run**;
- no automated scan for mixed Latin/Cyrillic characters, apostrophe/dash code points or double spaces was run.

The review was done by a full close reading of both transcripts. Spelling was checked by eye
(two misspellings found and fixed, see L5–L6). Latin letters that appear in the Ukrainian text are
the intentional ones (names being spelled out letter by letter, `MP3`, `A-B-C-D`, `«get»` / `«jet»`,
the unintelligible fragment `[OKIST AND?]`); look-alike Latin/Cyrillic letters inside Cyrillic words
cannot be told apart by eye, so that check remains open until the automated scan can run.

## Results

### L. Language (Orthography + Grammar + Punctuation)

| # | Paragraph | Error | Context | Fix |
|---|-----------|-------|---------|-----|
| L1 | 25 | Gender agreement: the pronouns are neuter («його», «воно»), the noun in the editorial note is feminine («каблучку») | «Можеш розкрити його. [йдеться про каблучку на палець ноги] Рустом: Марджі, його можна розкрити, воно просто розтискається.» | «[йдеться про кільце на палець ноги]» |
| L2 | 26 | Missing comma at the junction of two conjunctions («і якщо», no «то» follows) | «Тож це одне, і якщо хочете, Я можу записати це для вас» | «Тож це одне, і, якщо хочете, Я можу записати це для вас» |
| L3 | 29 | Missing comma at the junction of two conjunctions («і коли», no «то» follows) | «Таку людину вважали «Вітараґою», і коли така людина піднімала Кундаліні, вона могла.» | «…, і, коли така людина піднімала Кундаліні, вона могла.» |
| L4 | 29 | Extra comma between homogeneous predicates joined by a single «і» | «ви маєте чимало дбати про свого ґуру, і маєте носити якісь фрукти» | «ви маєте чимало дбати про свого ґуру і маєте носити якісь фрукти» |
| L5 | 30 | Spelling: «зверялися» is not a Ukrainian form (verb «звірятися»; the same paragraph has «звіряння») | «а потім вони зверялися, це велика шастра [наука]» | «звірялися» |
| L6 | 32 | Spelling: same misspelling | «Потім вони зверялися з іншим, як-от дивилися, яких друзів ви маєте» | «звірялися» |
| L7 | 36 | Junction of conjunctions «тож коли» without a comma | «тож коли ваше хибне ототожнення починає діяти, ви одразу знаєте!..» | «тож, коли …, ви одразу знаєте!..» |
| L8 | 39 | Verb government: «не вдається» without subject or infinitive | «І це єдине, у чому Мені іноді не вдається, – Я не знаю, як усунути вашу інертність.» | «єдине, що Мені іноді не вдається» |
| L9 | 45 | Missing comma before the subordinate clause («доки…») after the dash-inserted repetition | «Я ніколи не скажу їм: «Ви одержимі», – ніколи – доки вони зовсім не почнуть трясти головами» | «…«Ви одержимі», – ніколи, – доки вони зовсім не почнуть…» |
| L10 | 52 | Missing comma at the junction of two conjunctions («що коли», no «то» follows) | «написано, санскритом, що коли Кундаліні піднімається, Вона стає Кріяваті» | «…, що, коли Кундаліні піднімається, Вона стає Кріяваті» |
| L11 | 53 | Gender agreement: relative «за якої» (fem.) attached to «те» (neuter) | «Тож свобода – це те, за якої ви можете ним маневрувати» | «Тож свобода – це та, за якої ви можете ним маневрувати» |
| L12 | 63 | Missing comma before the subordinate clause («що…») after the dash-inserted phrase | «Я була здивована – завдяки вам – що ваш президент щось зробив із цього приводу» | «Я була здивована – завдяки вам, – що ваш президент…» |
| L13 | 21, 23, 26, 58, 63 | Order of ellipsis and question mark: «...?» instead of «?..» | «Ент...?», «У тебе...?», «...руки...?», «яка повна...?», «з...?» | «?..» |
| L14 | 65 | Stray question mark with a space before it | «Але потім, розумієте, ? В’єтнам? не спрацював.» | «[В’єтнам?]» |
| L15 | 17, 21 | Calque «на деванаґарі» | «Я хотіла б написати на деванаґарі» | «письмом деванаґарі» |
| L16 | 32 | Calque «в порядку» | «скаже: «Очі в порядку»» | «з очима все гаразд» |
| L17 | passim | Euphony alternations у/в, і/й | «Отже, в Шактопаї», «Без впевненості», «колись втратити» | «у Шактопаї», «Без упевненості», «колись утратити» |
| L18 | 70 | Collocation «розповісти приклад» | «Я розповім вам простий приклад» | «наведу вам простий приклад» |

Checked with no findings: quotation marks (`«»` at all levels, nested quotes included), dash ` – ` with
spaces, ellipsis written as `...`, apostrophe form, spaces around punctuation, case forms of declined
names (Ґанеші, Грегуару, Аґії чакри, у Сахаджа Йозі), vocatives (Грегуаре, Гевіне, Рустоме, Маріє, Гесто).

### S. SY Domain (Capitalization + Terminology + Consistency)

| # | Paragraph | Error | Context | Fix |
|---|-----------|-------|---------|-----|
| S1 | 26, 29 | Glossary lists `Chitta → Чітта` (uppercase); the text has lowercase | «їхня чітта повністю очищується»; «Чия чітта настільки очищена» | «Чітта» |
| S2 | 25 | Glossary lists `ego → его` (lowercase); the text has uppercase | «Махат означає первинний, великий, а Аханкара – це Его.» | «его» |
| S3 | 23 | Glossary lists `Buddha → Будда`; the mantra has «Буддхая» | «...Ґаутам Буддхая...» | «Буддая» |
| S4 | 61 | Glossary note «завжди «Нехай» (НЕ «Хай»)» | «і – хай Бог їх береже – Я сказала їм» | «нехай Бог їх береже» |
| S5 | 26 | Inconsistent capitalization of Shri Mataji's hands | «[маратхі, вказівки щодо прикрашання Рук]» vs «Мої руки робитимуть заміжні жінки» | unify the case |
| S6 | 44 | Uppercase «Вас» where EN has lowercase "you" | ««Гаразд, я готовий зробити для Вас те й те»» | «для вас» |

Checked with no findings:

- **Shri Mataji's pronouns** – uppercase throughout (Я/Мені/Мене/Мій/Моя/Свій/Себе/Сама), including where EN has
  lowercase "my love", "my powers", "my sweater"; yogis addressing Her use Ви/Вам/Вами/Ваших.
- **Incarnations, singular** – uppercase (Christ, Rama, Abraham, Dattatreya, Moses, Shri Ganesha, Sai Nath of
  Shirdi: «Його більше немає. Тож вони вірять у Нього. А де Він тепер?»). **Plural mid-sentence** – lowercase
  («що вони є Інкарнаціями», «Усі їхні сили доступні вам», «чому вони гніваються»).
- **Regular people** – lowercase (Rustom, Kuli and other yogis speaking: «за мною», «від мене», «мені», even where
  the EN transcript capitalises by mistake: "repeat this after Me", "feel them from Me", "in My body").
- **Spiritual terms** – Пуджа, Інкарнація, Реалізація/Самореалізація, Дух, Стопи, Божества, Боги, Кундаліні
  (Вона/Неї) uppercase; ґуру lowercase for gurus in general and for Sahaja Yogis as gurus, Ґуру Пуджа uppercase;
  Земля/земля follows EN (line 9 «на цю землю», lines 10, 12, 13 «Землю/Землі»); майя lowercase for illusion;
  раджа йоґа lowercase as a named practice; Сахаджа Йоґа uppercase, сахаджа йоґ/йоґиня/йоґи lowercase.
- **Glossary terms** – блокування/блокується (catching), прохолодний вітерець, бандхан, шубітінг, бхути, ракшаси,
  одержимі, суперего, Калі Юґа, Махат-Аханкара, Мокша Прадайіні, Сахасрара Свамині, Хазрат-Алі, Лао-Цзи,
  Саї Натх із Ширді, Калькі, Вішнумайя, намо намаха – all per `terms_lookup.yaml`.
- **Transliteration** – ґ for Sanskrit g, дх for dh, і for short i throughout the mantras and the sankalpa.
- **Language names** – lowercase (англійська, гінді, маратхі, санскрит, деванаґарі).
- **Blessing formula** – «Нехай Бог благословить вас/тебе» in every occurrence.

### Critic Filter

| Source | # | Verdict | Reason |
|--------|---|---------|--------|
| L | L1 | Keep | Real agreement error: three neuter pronouns point at a feminine noun. Changing the one noun in the editorial note (a translation of EN "[referring to toe-ring]", not spoken words) is the smallest fix and also matches «воно двостороннє» in line 26. |
| L | L2 | Keep | Rule on adjacent conjunctions: the clause «якщо хочете» can be removed and no «то» follows, so the comma is required. |
| L | L3 | Keep | Same rule; the translator applies it elsewhere («бо, коли ви стаєте…», line 37). |
| L | L4 | Keep | Homogeneous predicates with one subject joined by a single «і» take no comma. |
| L | L5 | Keep | Genuine misspelling; correct forms «звіряння», «звірилися» are used in lines 30 and 68. |
| L | L6 | Keep | Same as L5. |
| L | L7 | Remove | «Тож» is a consequential connective; a comma after it is not mandatory and usage varies. Borderline, not a clear error. |
| L | L8 | Remove | Elliptical impersonal use («мені не вдається») is intelligible and acceptable in speech; rewording would be a style change. |
| L | L9 | Keep | The paired dash does not cancel the comma that opens the «доки» clause; the same file writes «, –» in this position elsewhere («Це правда – дуже сумно, – але це так»). |
| L | L10 | Keep | Clearest case of the adjacent-conjunction rule; the translator writes «що, наближаючись…» (line 53) and «що, оскільки…» (line 65). |
| L | L11 | Keep | Real agreement error («те, за якої»). «Та» refers to «свобода» and needs one letter changed. |
| L | L12 | Keep | Same as L9: comma required before «що». |
| L | L13 | Remove | The file uses «?..» where EN has "?…" and «...?» where EN has "…?" – the second marks an utterance that is cut off before the question mark. Consistent, deliberate, mirrors the source. |
| L | L14 | Remove | Transcriber's uncertainty marker carried over from EN ("? Vietnam?"); not a translation error. |
| L | L15 | Remove | Style preference; «на деванаґарі» is used consistently and is understood. |
| L | L16 | Remove | Style preference; «в порядку» is recorded in dictionaries. |
| L | L17 | Remove | Euphony alternations are recommendations with wide tolerance; trivial. |
| L | L18 | Remove | Style preference, not an error. |
| S | S1 | Remove | The glossary header says case follows meaning. Here it is the ordinary attention of seekers, lowercase in EN ("their chitta", "whose chitta"). |
| S | S2 | Remove | EN capitalises "the Ego" for the primordial Mahat-Ahankara; ordinary «его» is lowercase everywhere else in the text. |
| S | S3 | Remove | Sanskrit mantra form (dative «Buddhaya»), transliterated with дх per the convention; «Будда» is the prose form of the name. |
| S | S4 | Remove | The glossary rule covers the blessing "May God bless you (all)", which uses «Нехай» in every occurrence; "God save them" is a different, colloquial aside. |
| S | S5 | Remove | Follows EN ("Hands" in the editorial note, "My hands" in speech); AGENTS.md mandates uppercase only for Стопи. |
| S | S6 | Remove | The quoted speaker is a yogi addressing Shri Mataji (the passage is about being "a load on Mataji"), so «Вас» is correct. |

No conflicts between L and S suggestions.

### Approved Corrections

| # | Paragraph | Error | Fix |
|---|-----------|-------|-----|
| 1 | 25 | «[йдеться про каблучку на палець ноги]» | «[йдеться про кільце на палець ноги]» |
| 2 | 26 | «Тож це одне, і якщо хочете, Я можу записати» | «Тож це одне, і, якщо хочете, Я можу записати» |
| 3 | 29 | «і коли така людина піднімала Кундаліні, вона могла» | «і, коли така людина піднімала Кундаліні, вона могла» |
| 4 | 29 | «дбати про свого ґуру, і маєте носити» | «дбати про свого ґуру і маєте носити» |
| 5 | 30 | «а потім вони зверялися, це велика шастра» | «а потім вони звірялися, це велика шастра» |
| 6 | 32 | «Потім вони зверялися з іншим» | «Потім вони звірялися з іншим» |
| 7 | 45 | ««Ви одержимі», – ніколи – доки» | ««Ви одержимі», – ніколи, – доки» |
| 8 | 52 | «що коли Кундаліні піднімається, Вона стає Кріяваті» | «що, коли Кундаліні піднімається, Вона стає Кріяваті» |
| 9 | 53 | «Тож свобода – це те, за якої ви можете» | «Тож свобода – це та, за якої ви можете» |
| 10 | 63 | «Я була здивована – завдяки вам – що ваш президент» | «Я була здивована – завдяки вам, – що ваш президент» |

All 10 corrections have been applied to `transcript_uk.txt`.

## Summary

- Language (L): 18 issues found, 10 approved by Critic
- SY Domain (S): 6 issues found, 0 approved by Critic
- Total corrections applied: 10
- Not done: automated `spylls` spelling pass and mixed Latin/Cyrillic scan (shell unavailable, see Tooling note)
