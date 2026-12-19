# Language Review – 1986-12-25_Christmas-Puja, 2026-12-04

## Process

2+1 review (Reviewer L + Reviewer S + Critic) of `transcript_uk.txt` against
`transcript_en.txt`, `glossary/AGENTS.md` and `glossary/terms_lookup.yaml`,
per `templates/language_review_template.md`.

First pass – no prior review exists for this talk.

Paragraph numbers are `transcript_uk.txt` line numbers (header lines 1–4,
body starts at line 6). ¶7–32 are the English talk; ¶33 is the bracketed
note; ¶34 is the single long paragraph translating the Marathi part.

Mechanical pre-checks: clean. No Latin letters or mixed Latin/Cyrillic words.
All 31 dashes are en-dash ` – ` (U+2013) with spaces. The range «40–45» uses an
unspaced en-dash, which is correct for ranges. Apostrophes are all `’` (U+2019).
Quotes are all `«»`, with no `„"`, `""` or `‘’`. There are no ellipses, no
double spaces, no spaces before punctuation, no missing spaces after
punctuation and no trailing whitespace. Hyphenated words (як-от, будь-де,
будь-ким, по-друге, будь-яке) are all correct.

## Results

### L. Language (Orthography + Grammar + Punctuation)

| # | Paragraph | Error | Context | Fix |
|---|-----------|-------|---------|-----|
| L1 | 34 | Missing comma between two adjacent conjunctions «що» + «коли». The «коли» clause is not followed by a correlative «то», so a comma is required between the conjunctions | «Люди сказали Мені, **що коли** вони просили гроші, щоб оплатити рахунки…, ніхто не відгукнувся» | «Люди сказали Мені, **що, коли** вони просили гроші…» |
| L2 | 34 | Same rule: «що» + «якщо» with no «то» after the conditional clause | «Я відчуваю, **що якщо** цього не виправити, це триватиме й триватиме» | «Я відчуваю, **що, якщо** цього не виправити, це триватиме й триватиме» |
| L3 | 34 | The exclamation mark of the direct speech is placed outside the closing quotes. When direct speech follows the author's words, `!`, `?` and `...` go before the closing `»` (the EN `”!` was copied literally) | «вони подумають: «Яка користь від практики Сахаджа Йоґи? Ці люди такі самі, **як ми»!**» | «…Ці люди такі самі, **як ми!»**» |
| L4 | 34 | Direct speech that is an interrogative («Наскільки…, чого…») ends without a question mark and with a period outside the quotes. The parallel quote two sentences later («Що в нас є такого…?») correctly has `?` | «а натомість дивитися: «Наскільки мій син зріс з погляду Духу, чого він набув у **Дусі».**» | «…чого він набув у **Дусі?»**» (no period after) |
| L5 | 34 | Missing comma before «і» joining independent clauses of a compound sentence. None of the no-comma exceptions applies (no shared secondary member or subordinate clause, and the clauses are not interrogative or exclamatory) | «Ми мусимо мати бранзолетки, ми мусимо мати **браслети і ми** мусимо мати нарукавні браслети.» | «…мусимо мати **браслети, і ми** мусимо мати нарукавні браслети.» |
| L6 | 34 (×2) | Verb government: «продовжувати» is transitive and needs an object or an infinitive. Its only intransitive use is “to go on speaking”. «Продовжувати в Сахаджа Йозі» is a calque of “continue in” | «вам не слід **продовжувати** в Сахаджа Йозі»; «їм узагалі не слід **продовжувати** в Сахаджа Йозі» | «вам не слід **залишатися** в Сахаджа Йозі»; «їм узагалі не слід **залишатися** в Сахаджа Йозі» |
| L7 | 17 | «як-от» normally introduces a list of examples (nouns), not a full clause | «**як-от** Ісус Христос народився в маленьких яслах» | «**як, наприклад,** Ісус Христос народився…» |
| L8 | 34 | «відношення» in the sense “respect, aspect” may be a Russism | «У деяких **відношеннях** вони обізнаніші за нас» | «У **дечому** вони обізнаніші за нас» |
| L9 | 34 | Government of «обізнаний»: the dictionary norm is «з чим / у чому» | «Якщо ви не будете **обізнані про них**» | «…**обізнані щодо них**» |

### S. SY Domain (Capitalization + Terminology + Consistency)

| # | Paragraph | Error | Context | Fix |
|---|-----------|-------|---------|-----|
| S1 | 11 | Chakra name not declined. Per `glossary/AGENTS.md` (Transliteration Conventions), in “chakra name + чакра” both words decline. The accusative of «Аґія» is «Аґію». The corpus agrees: 18× «Аґію чакру» vs 7× «Аґія чакру» | «щоб утвердити **Аґія** чакру» | «щоб утвердити **Аґію** чакру» |
| S2 | 12 | EN has “Realized souls” with a capital R. The glossary lists «Реалізована Душа» as an uppercase variant | «лише якщо ви **реалізовані душі**» | «…ви **Реалізовані душі**» |
| S3 | 17 | The pronoun referring to «Божественність» (Divinity, the incarnated Divine) is lowercase | «Божественності не обов’язково народжуватися…, **вона** може народитися в яслах» | «…, **Вона** може народитися в яслах» |

Checked and found correct (no findings):

- **Shri Mataji pronouns.** Every first-person reference is uppercase:
  Я / Мені / Мене / Моя / Моє / Мою, including «Вони посадили **Мене**» (EN
  lowercase “me”) and «**Моя** мати» (¶34, with the human mother lowercase).
  Lowercase «мій син», «мого чоловіка», «мого брата» belong to generic
  speakers inside quotes and examples, which is correct.
- **Christ, God and Mary.** Pronouns are uppercase throughout: Він / Його /
  Свого / Своїм, Вона / Її / Своїм Сином. «Його Мати» (¶8), «Матір’ю Христа»
  and «Його Матері» (¶34) are uppercase because Mary is Shri Mahalakshmi.
  «ми прийняли Його як **свого** старшого брата» correctly has lowercase
  «свого» because it refers to «ми».
- **Plural Incarnations.** «Божественні Інкарнації…, і про роботу, яку
  **вони** тут виконали» uses lowercase plural «вони», per the rules.
  «Інкарнації» is uppercase.
- **Дух.** All 15 occurrences are in the Spirit sense and uppercase. The
  genitive «Духу» is used consistently.
- **Пуджа.** «Різдвяна Пуджа» matches the glossary. «Сьогоднішню Пуджу»,
  «відвідало Пуджу», «не відвідаємо Пуджу» refer to Sahaja Yoga pujas and are
  uppercase.
- **Ґуру.** «Сат Ґуру» (Satgurus) is uppercase. «коли… ви станете **ґуру**»,
  about Sahaja Yogis, is lowercase per `AGENTS.md` («ви – ґуру»).
- **сахаджа йоґ.** All forms are lowercase, use «ґ», have no hyphen and use
  correct plurals (йоґи / йоґів / йоґам / йоґами / йоґові). The locative
  «у Сахаджа Йозі» is correct.
- **Other glossary terms.** Ґіта (locative «Ґіті»), Шрі Махалакшмі,
  Мохаммед, Брахма (EN “the Brahma”, kept faithfully), Ґанапатіпуле, пунья,
  обумовленість / обумовленості (conditioning), Царство Боже, вібрації,
  увага, сприятливий (auspicious), Божественність, Земля (¶11, EN “Earth”
  capitalised).
- **Language names.** All lowercase: «англійська», «англійською мовою»,
  «мовою маратхі».
- **Closing blessing.** «Нехай Бог благословить вас.» renders EN “May God
  bless you.” EN has no “all”, so the fixed «усіх вас» formula does not apply.
- **Translator's additions.** The bracketed additions «вони [інженери]»
  (¶12), «оцінити [їх]» (¶22), «дивитимуться [на вас]», «коли [люди]
  переїжджають», «[Ви] повинні» (¶34) follow the fidelity rule.

### Critic Filter

| Source | # | Verdict | Reason |
|--------|---|---------|--------|
| L | L1 | **Keep** | Codified punctuation rule: a comma is required between adjacent subordinating conjunctions unless the inner clause is closed by a correlative «то / так». The same text applies it correctly elsewhere («Люди думають, що коли бувають сварки…, **то** немає…» has «то» and no comma). Genuine error. |
| L | L2 | **Keep** | Same rule, same reasoning. The main clause «це триватиме» has no «то». |
| L | L3 | **Keep** | Ukrainian norm for direct speech after the author's words is that `!` goes inside the closing quotes and a period goes outside. The exclamation belongs to the imagined thought, not to the narrative frame «вони подумають:». This is the EN transcriber's punctuation, not the speaker's words, so fixing it changes nothing that was spoken. |
| L | L4 | **Keep** | The UK renders the clause as direct speech after a colon. Its content is a question («Наскільки…, чого…»), so it needs `?`. This also matches the parallel quote («Що в нас є такого…?») in the same passage. The period after `»` is dropped because `?` already ends the sentence. |
| L | L5 | **Keep** | Compound sentence with independent clauses. None of the exceptions that allow omitting the comma before «і» applies. The rest of the text consistently places this comma (¶7, ¶11, ¶15, ¶18, ¶26 and elsewhere in ¶34). |
| L | L6 | **Keep** | Genuine government error rather than a preference. «Продовжувати» without an object or infinitive is ungrammatical in this sense (СУМ: перех.), and the phrase occurs in no other transcript. «Залишатися в Сахаджа Йозі» renders “continue in Sahaja Yoga” exactly without altering content. Both occurrences are fixed for consistency. |
| L | L7 | **Remove** | Stylistic. «як-от» before a clause is colloquial but understandable and not a codified error. The meaning (“like Jesus Christ was born…”) is fully preserved. |
| L | L8 | **Remove** | «в усіх / багатьох / деяких відношеннях» (“in … respects”) is registered in СУМ and in common use. This is a preference, not an error. |
| L | L9 | **Remove** | «обізнаний про» is widespread and unambiguous. Changing it would be a style edit. |
| S | S1 | **Keep** | Explicit glossary rule (`AGENTS.md`: chakra name + чакра, both decline) and corpus majority (18 vs 7). «Аґія» is a declinable first-declension noun (cf. «в Аґії чакрі»). Genuine error. |
| S | S2 | **Remove** | False positive. The glossary gives both «Реалізована Душа» and «реалізована душа», and EN capitalization here is mixed (“Realized souls”). The corpus overwhelmingly uses lowercase (70× «реалізовані душі» vs 9× capitalised forms). |
| S | S3 | **Remove** | False positive. The capitalization rules cover pronouns for Shri Mataji and for individual Incarnations. «Божественність» is an abstract noun (Divinity as a quality), and the pronoun is the translator's grammatical subject (EN has no pronoun: “can be born in a manger”). Lowercase «вона» is correct. |

No conflicts between L and S: the approved items touch different spots.

### Approved Corrections

| # | Paragraph | Error | Fix |
|---|-----------|-------|-----|
| 1 | 11 | «утвердити Аґія чакру» – chakra name not declined | «утвердити Аґію чакру» |
| 2 | 34 | «Люди сказали Мені, що коли вони просили гроші» – missing comma between conjunctions | «Люди сказали Мені, що, коли вони просили гроші» |
| 3 | 34 | «Я відчуваю, що якщо цього не виправити» – missing comma between conjunctions | «Я відчуваю, що, якщо цього не виправити» |
| 4 | 34 | «Ці люди такі самі, як ми»!» – `!` outside the quotes | «Ці люди такі самі, як ми!»» |
| 5 | 34 | «чого він набув у Дусі».» – interrogative direct speech without `?` | «чого він набув у Дусі?»» |
| 6 | 34 | «ми мусимо мати браслети і ми мусимо мати» – missing comma in compound sentence | «ми мусимо мати браслети, і ми мусимо мати» |
| 7 | 34 | «вам не слід продовжувати в Сахаджа Йозі» – verb government | «вам не слід залишатися в Сахаджа Йозі» |
| 8 | 34 | «їм узагалі не слід продовжувати в Сахаджа Йозі» – verb government | «їм узагалі не слід залишатися в Сахаджа Йозі» |

## Summary

- Language (L): 9 issues found, 6 approved by Critic (L6 covers 2 occurrences)
- SY Domain (S): 3 issues found, 1 approved by Critic
- Total corrections applied: 8 (7 approved findings; L6 applied at both occurrences)
