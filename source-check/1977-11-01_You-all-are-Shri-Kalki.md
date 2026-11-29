# EN source check: 1977-11-01_You-all-are-Shri-Kalki

**attention** — 17 findings need a person: 17 not in video.

## Sources read

- `transcript_en.txt`
- `Workshop-Part-1`: no EN subtitles — checked against whisper alone, so speech missing from the transcript and passages missing from the subtitles cannot be judged
- `Workshop-Part-2`: no EN subtitles — checked against whisper alone, so speech missing from the transcript and passages missing from the subtitles cannot be judged
- `Workshop-Part-3`: no EN subtitles — checked against whisper alone, so speech missing from the transcript and passages missing from the subtitles cannot be judged
- `Workshop-Part-4`: no EN subtitles — checked against whisper alone, so speech missing from the transcript and passages missing from the subtitles cannot be judged

## Not in video (17)

A passage of the transcript that no video of the talk carries.

Ways out:

- The transcript is wrong: correct `transcript_en.txt` in place.
- Whisper is wrong, where it is the only witness: re-run whisper for the video (`whisper.yml` has `force`).
- The difference is legitimate, such as an editorial line: declare it in `meta.yaml` with the fragment under the finding, and give the reason.

**Lines 12–15** · looked for in `Workshop-Part-1` at 1:38 · witness: whisper

> Now I am feeling better on the right. Shri Mataji: Left Nabhi is upset you see. Very upset, ambitious. Put your attention to God, all right? Put your attention to your heart where He resides. Hm.…

Whisper is the only witness here, and it does not hear everything that is spoken.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: 'Now I am feeling better on the right. Shri Mataji: Left Nabhi is upset you see. Very upset, ambitious. Put your attention to God, all right? Put your attention to your heart where He resides. Hm.…'
    reason: ''
```

</details>

**Line 20** · looked for in `Workshop-Part-1` at 7:43 · witness: whisper

> that? Sahaja Yogi: What is it? Shri Mataji: Skin problem. [Inaudible] It’s terrible what he has. Instead of improving it, you see, they gave him on a mantra. And that mantra that he would die with…

Whisper is the only witness here, and it does not hear everything that is spoken.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: 'that? Sahaja Yogi: What is it? Shri Mataji: Skin problem. [Inaudible] It’s terrible what he has. Instead of improving it, you see, they gave him on a mantra. And that mantra that he would die with…'
    reason: ''
```

</details>

**Lines 38–39** · looked for in `Workshop-Part-1` at 21:54 · witness: whisper

> You give her a “limbu” [lemon], it will be a better idea, I think. You can give it in her hand for some time. All right, sit now for a while, I’ll see that. Sahaja Yogini: Thank you. Sahaja Yogi:…

Whisper is the only witness here, and it does not hear everything that is spoken.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: 'You give her a “limbu” [lemon], it will be a better idea, I think. You can give it in her hand for some time. All right, sit now for a while, I’ll see that. Sahaja Yogini: Thank you. Sahaja Yogi:…'
    reason: ''
```

</details>

**Lines 52–55** · looked for in `Workshop-Part-1` at 37:04 · witness: whisper

> four hundred pounds”. [UNCLEAR]. Said in front of everyone, “See my son is asking for money. What is a son for? Why doesn’t Ravi come himself?” Shri Mataji: All right, what happened was good. Sahaja…

Whisper is the only witness here, and it does not hear everything that is spoken.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: 'four hundred pounds”. [UNCLEAR]. Said in front of everyone, “See my son is asking for money. What is a son for? Why doesn’t Ravi come himself?” Shri Mataji: All right, what happened was good. Sahaja…'
    reason: ''
```

</details>

**Lines 118–125** · looked for in `Workshop-Part-1` at 53:01 · witness: whisper

> How much more [UNCLEAR] these [UNCLEAR/type]? Shri Mataji: All right. Sahaja Yogi: We have the aarti recorded of the Ganesha one? Shri Mataji: Taped? Sahaja Yogi: Yes. Shri Mataji: Is there? Sahaja…

Whisper is the only witness here, and it does not hear everything that is spoken.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: 'How much more [UNCLEAR] these [UNCLEAR/type]? Shri Mataji: All right. Sahaja Yogi: We have the aarti recorded of the Ganesha one? Shri Mataji: Taped? Sahaja Yogi: Yes. Shri Mataji: Is there? Sahaja…'
    reason: ''
```

</details>

**Lines 127–129** · looked for in `Workshop-Part-1` at 53:56 · witness: whisper

> You people never felt the heaviness in the head or anything? Never. Thank God David at least felt a headache. Sahaja Yogi: Put on the Ganesha? The Ganesha. Shri Mataji: Yes, Ganesha you put.

Whisper is the only witness here, and it does not hear everything that is spoken.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: 'You people never felt the heaviness in the head or anything? Never. Thank God David at least felt a headache. Sahaja Yogi: Put on the Ganesha? The Ganesha. Shri Mataji: Yes, Ganesha you put.'
    reason: ''
```

</details>

**Lines 153–156** · looked for in `Workshop-Part-2` at 3:50 · witness: whisper

> But he isn’t. He is Indian. [UNCLEAR/He is Brahmin]. Other Sahaja Yogi: I thought he came from South Africa. Sahaja Yogi: [He lives in/UNCLEAR]. Shri Mataji: Ambium? Am-bi-yum it can be. Am-bi-yum.…

Whisper is the only witness here, and it does not hear everything that is spoken.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: 'But he isn’t. He is Indian. [UNCLEAR/He is Brahmin]. Other Sahaja Yogi: I thought he came from South Africa. Sahaja Yogi: [He lives in/UNCLEAR]. Shri Mataji: Ambium? Am-bi-yum it can be. Am-bi-yum.…'
    reason: ''
```

</details>

**Lines 156–163** · looked for in `Workshop-Part-2` at 5:17 · witness: whisper

> feel insecure. Sahaja Yogi: Not terribly unsure. Uncertain. Shri Mataji: That’s it. That is what it is. Just see him. Sahaja Yogi: Mostly on the left side. Shri Mataji: Left side is catching? Left…

Whisper is the only witness here, and it does not hear everything that is spoken.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: 'feel insecure. Sahaja Yogi: Not terribly unsure. Uncertain. Shri Mataji: That’s it. That is what it is. Just see him. Sahaja Yogi: Mostly on the left side. Shri Mataji: Left side is catching? Left…'
    reason: ''
```

</details>

**Lines 194–206** · looked for in `Workshop-Part-2` at 9:41 · witness: whisper

> it out. Sprinkle water. It is gold? Sahaja Yogi: [UNCLEAR]. Shri Mataji: He is better now. Bring some water. “Subramaniam” you sing. It is a very good thing. For Agnya, ideal. He will improve in no…

Whisper is the only witness here, and it does not hear everything that is spoken.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: 'it out. Sprinkle water. It is gold? Sahaja Yogi: [UNCLEAR]. Shri Mataji: He is better now. Bring some water. “Subramaniam” you sing. It is a very good thing. For Agnya, ideal. He will improve in no…'
    reason: ''
```

</details>

**Lines 208–213** · looked for in `Workshop-Part-2` at 18:56 · witness: whisper

> I don’t know Shri Mataji. Shri Mataji: How are you feeling? How are you feeling? Sahaja Yogi: I feel good. Shri Mataji: Feeling lighter? Cooler in the hands? Better? Another Sahaja Yogi: It is a…

Whisper is the only witness here, and it does not hear everything that is spoken.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: 'I don’t know Shri Mataji. Shri Mataji: How are you feeling? How are you feeling? Sahaja Yogi: I feel good. Shri Mataji: Feeling lighter? Cooler in the hands? Better? Another Sahaja Yogi: It is a…'
    reason: ''
```

</details>

**Lines 216–223** · looked for in `Workshop-Part-2` at 19:50 · witness: whisper

> it. Come along. [Everyone recites The Lord’s Prayer three times]. Shri Mataji: How are you feeling now? Better? Sahaja Yogi: Yes. Shri Mataji: Good. You got it. Now very good. May God bless you.…

Whisper is the only witness here, and it does not hear everything that is spoken.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: 'it. Come along. [Everyone recites The Lord’s Prayer three times]. Shri Mataji: How are you feeling now? Better? Sahaja Yogi: Yes. Shri Mataji: Good. You got it. Now very good. May God bless you.…'
    reason: ''
```

</details>

**Lines 236–239** · looked for in `Workshop-Part-2` at 24:10 · witness: whisper

> Let us see. Which is the one? Sahaja Yogini: This is my aunt and this is my mother. Shri Mataji: And who is this one? Sahaja Yogini: This is my aunt who is the sister of my mother.

Whisper is the only witness here, and it does not hear everything that is spoken.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: 'Let us see. Which is the one? Sahaja Yogini: This is my aunt and this is my mother. Shri Mataji: And who is this one? Sahaja Yogini: This is my aunt who is the sister of my mother.'
    reason: ''
```

</details>

**Lines 302–308** · looked for in `Workshop-Part-2` at 34:00 · witness: whisper

> block Another Sahaja Yogini: That reminds, is it? Another Sahaja Yogini: Yes. It reminds you – you have to telephone to somebody. Sahaja Yogi: It is an order. It is an order. Sahaja Yogini: Funny,…

Whisper is the only witness here, and it does not hear everything that is spoken.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: 'block Another Sahaja Yogini: That reminds, is it? Another Sahaja Yogini: Yes. It reminds you – you have to telephone to somebody. Sahaja Yogi: It is an order. It is an order. Sahaja Yogini: Funny,…'
    reason: ''
```

</details>

**Lines 368–369** · looked for in `Workshop-Part-3` at 5:28 · witness: whisper

> Om Twameva Sakshat Shri Mahalaxmi, Mahasaraswati, Mahakali Trigunatmika, Adi Kundalini Sakshat Shri Adishakti Sakshat Shri Bhagwati Sakshat Shri Adishakti Mataji Shri Nirmala Devi Namo Namaha. Shri…

Whisper is the only witness here, and it does not hear everything that is spoken.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: Om Twameva Sakshat Shri Mahalaxmi, Mahasaraswati, Mahakali Trigunatmika, Adi Kundalini Sakshat Shri Adishakti Sakshat Shri Bhagwati Sakshat Shri Adishakti Mataji Shri Nirmala Devi Namo Namaha. Shri…
    reason: ''
```

</details>

**Line 536** · looked for in `Workshop-Part-4` at 39:00 · witness: whisper

> What else? She is saying the same, Swadishthana. This is a serious problem. It is here. Now you see, you put these thumbs in your ears. It will be better. Let us see.

Whisper is the only witness here, and it does not hear everything that is spoken.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: What else? She is saying the same, Swadishthana. This is a serious problem. It is here. Now you see, you put these thumbs in your ears. It will be better. Let us see.
    reason: ''
```

</details>

**Lines 544–552** · looked for in `Workshop-Part-4` at 42:11 · witness: whisper

> you last night again? Newcomer: No. I was there. Shri Mataji: I did not see you. That is why I thought that; but still. Now, what about your father? Don’t write to him? Newcomer: Sometimes. Shri…

Whisper is the only witness here, and it does not hear everything that is spoken.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: 'you last night again? Newcomer: No. I was there. Shri Mataji: I did not see you. That is why I thought that; but still. Now, what about your father? Don’t write to him? Newcomer: Sometimes. Shri…'
    reason: ''
```

</details>

**Lines 563–571** · looked for in `Workshop-Part-4` at 44:13 · witness: whisper

> A little. Shri Mataji: Are you feeling, both the hands? Vishuddhi is good. Sahaja Yogis: No. Sahaja Yogi: Taking the Left Vishuddhi. Shri Mataji: Left? Other Sahaja Yogis: Right. Shri Mataji: Both…

Whisper is the only witness here, and it does not hear everything that is spoken.

<details>
<summary>Declare as known</summary>

```yaml
source_check:
  accept:
  - kind: not_in_video
    text: 'A little. Shri Mataji: Are you feeling, both the hands? Vishuddhi is good. Sahaja Yogis: No. Sahaja Yogi: Taking the Left Vishuddhi. Shri Mataji: Left? Other Sahaja Yogis: Right. Shri Mataji: Both…'
    reason: ''
```

</details>
