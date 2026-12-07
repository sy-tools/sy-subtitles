const { describe, it } = require('node:test');
const assert = require('node:assert');
const { talkActionVisibility, previewRedirect } = require('../site/js/talk_actions');

const VIMEO = { provider: 'vimeo', id: '1/a', watchUrl: 'https://vimeo.com/1/a' };
const YT = { provider: 'yt', id: 'AbCdEfGhIjK', watchUrl: 'https://www.youtube.com/watch?v=AbCdEfGhIjK' };
const GD = { provider: 'gd', id: '1AbCdEfGhIjKlMnOpQrStUvWxYz012345', watchUrl: 'https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrStUvWxYz012345/view' };
const video = (over) => Object.assign({ slug: 'v1', hasSrt: true, source: VIMEO }, over || {});

describe('talkActionVisibility', () => {
  it('shows both when there are playable subtitles AND EN+UK transcripts', () => {
    const v = talkActionVisibility({ hasEn: true, hasUk: true, videos: [video()] });
    assert.deepStrictEqual(v, { preview: true, review: true, take: true });
  });

  it('shows Review (not View) when there is only a transcript, no subtitles', () => {
    // The requested behaviour: a translated talk not yet built into subtitles.
    const v = talkActionVisibility({ hasEn: true, hasUk: true, videos: [] });
    assert.deepStrictEqual(v, { preview: false, review: true, take: true });
  });

  it('still shows Review when transcripts exist but the video has no SRT', () => {
    const v = talkActionVisibility({ hasEn: true, hasUk: true, videos: [video({ hasSrt: false })] });
    assert.deepStrictEqual(v, { preview: false, review: true, take: true });
  });

  it('shows Review for a talk with only subtitles', () => {
    const v = talkActionVisibility({ hasEn: false, hasUk: false, videos: [video()] });
    assert.deepStrictEqual(v, { preview: true, review: true, take: false });
  });

  it('review shows for a talk with only an EN transcript', () => {
    const v = talkActionVisibility({ hasEn: true, videos: [] });
    assert.strictEqual(v.review, true);
    assert.strictEqual(v.take, false);
  });

  it('review shows for a talk with only a UK transcript', () => {
    assert.strictEqual(talkActionVisibility({ hasUk: true, videos: [] }).review, true);
  });

  it('review shows for subtitles on a video nobody can play', () => {
    assert.strictEqual(talkActionVisibility({ videos: [video({ source: null })] }).review, true);
  });

  it('review hidden for a talk with nothing', () => {
    assert.strictEqual(talkActionVisibility({}).review, false);
    assert.strictEqual(talkActionVisibility({ videos: [video({ hasSrt: false })] }).review, false);
  });

  it('take keeps the both-transcripts rule', () => {
    assert.strictEqual(talkActionVisibility({ hasEn: true, hasUk: true }).take, true);
    assert.strictEqual(talkActionVisibility({ hasUk: true }).take, false);
    assert.strictEqual(talkActionVisibility({ hasEn: true }).take, false);
  });

  it('requires a source (not just an SRT) for View', () => {
    const v = talkActionVisibility({ videos: [video({ source: null })] });
    assert.strictEqual(v.preview, false);
  });

  it('shows View for a YouTube video with subtitles', () => {
    assert.strictEqual(talkActionVisibility({ videos: [video({ source: YT })] }).preview, true);
  });

  it('does not show View for a video whose only source is a Drive mirror', () => {
    assert.strictEqual(talkActionVisibility({ videos: [video({ source: GD })] }).preview, false);
  });

  it('shows nothing for an empty / missing talk', () => {
    assert.deepStrictEqual(talkActionVisibility({}), { preview: false, review: false, take: false });
    assert.deepStrictEqual(talkActionVisibility(null), { preview: false, review: false, take: false });
  });
});

describe('reviewColumnLangs', () => {
  const { reviewColumnLangs } = require('../site/js/talk_actions');

  it('keeps the pair when both transcripts exist', () => {
    assert.deepStrictEqual(reviewColumnLangs({ left: 'en', right: 'uk' }, ['en', 'uk']), { left: 'en', right: 'uk' });
  });

  it('puts English in the right column when there is no Ukrainian transcript', () => {
    assert.deepStrictEqual(reviewColumnLangs({ left: 'en', right: 'uk' }, ['en']), { left: 'en', right: 'en' });
  });

  it('puts Ukrainian in the left column when there is no English transcript', () => {
    assert.deepStrictEqual(reviewColumnLangs({ left: 'en', right: 'uk' }, ['uk']), { left: 'uk', right: 'uk' });
  });

  it('keeps a chosen language that exists and replaces only the missing one', () => {
    assert.deepStrictEqual(reviewColumnLangs({ left: 'hi', right: 'uk' }, ['en', 'hi']), { left: 'hi', right: 'en' });
  });

  it('leaves the pair alone when the talk lists no transcripts', () => {
    assert.deepStrictEqual(reviewColumnLangs({ left: 'en', right: 'uk' }, []), { left: 'en', right: 'uk' });
    assert.deepStrictEqual(reviewColumnLangs({ left: 'en', right: 'uk' }, undefined), { left: 'en', right: 'uk' });
  });

  it('keeps a language code the manifest cannot vouch for', () => {
    assert.deepStrictEqual(reviewColumnLangs({ left: 'hi', right: 'en' }, []), { left: 'hi', right: 'en' });
  });

  it('replaces anything that is not a language code with the default pair', () => {
    const crafted = 'uk/../../pulls/1/merge?x=';
    assert.deepStrictEqual(reviewColumnLangs({ left: 'en', right: crafted }, []), { left: 'en', right: 'uk' });
    assert.deepStrictEqual(reviewColumnLangs({ left: crafted, right: 'uk' }, undefined), { left: 'en', right: 'uk' });
    assert.deepStrictEqual(reviewColumnLangs({ left: 'EN', right: 'ukrainian' }, []), { left: 'en', right: 'uk' });
    assert.deepStrictEqual(reviewColumnLangs({ left: 'en', right: crafted }, ['en', 'uk']), { left: 'en', right: 'uk' });
  });

  it('never lets a crafted language reach a GitHub request', async () => {
    const { transcriptSyncTarget } = require('../site/js/edit_sync');
    const gh = require('../site/js/github_api');
    const urls = [];
    const f = async (url) => { urls.push(url); return new Response('{"sha":"s"}', { status: 200 }); };
    const langs = reviewColumnLangs({ left: 'en', right: 'uk/../../pulls/1/merge?x=' }, []);
    const path = transcriptSyncTarget('1990-01-01_Talk', langs.right).filePath;
    await gh.getFileSha('https://api.github.com/repos/o/r', 'gho_x', path, 'main', f);
    await gh.putFile('https://api.github.com/repos/o/r', 'gho_x', { path, branch: 'b', message: 'm', content: 'x' }, f);
    assert.deepStrictEqual(urls, [
      'https://api.github.com/repos/o/r/contents/talks/1990-01-01_Talk/transcript_uk.txt?ref=main',
      'https://api.github.com/repos/o/r/contents/talks/1990-01-01_Talk/transcript_uk.txt',
    ]);
  });
});

describe('subtitlesOnlyReviewVideo', () => {
  const { subtitlesOnlyReviewVideo } = require('../site/js/talk_actions');

  it('names the first video with subtitles when the talk has no transcript', () => {
    const tk = { transcripts: [], videos: [video({ slug: 'a', hasSrt: false }), video({ slug: 'b' })] };
    assert.strictEqual(subtitlesOnlyReviewVideo(tk), 'b');
  });

  it('is null when the talk has a transcript', () => {
    assert.strictEqual(subtitlesOnlyReviewVideo({ transcripts: ['en'], videos: [video()] }), null);
  });

  it('is null when no video has subtitles', () => {
    assert.strictEqual(subtitlesOnlyReviewVideo({ transcripts: [], videos: [video({ hasSrt: false })] }), null);
    assert.strictEqual(subtitlesOnlyReviewVideo(null), null);
  });
});

// A preview link to a text-only talk has no player to open: it
// goes to the transcript review instead of a blank page.
describe('previewRedirect', () => {
  it('sends a talk without videos to its review', () => {
    assert.strictEqual(previewRedirect({ id: '2001-02-03_Text-Only-Talk', title: 'Text-only talk' }), '#/review/2001-02-03_Text-Only-Talk');
    assert.strictEqual(previewRedirect({ id: '2001-02-03_Text-Only-Talk', title: 'Text-only talk', videos: [] }), '#/review/2001-02-03_Text-Only-Talk');
  });

  it('sends a talk whose every video is ignored to its review', () => {
    var tk = { id: 'T', title: 'T', videos: [video({ sync: 'ignored' })] };
    assert.strictEqual(previewRedirect(tk), '#/review/T');
  });

  it('leaves a talk with a video alone, and an unknown talk too', () => {
    assert.strictEqual(previewRedirect({ id: 'T', videos: [video()] }), null);
    assert.strictEqual(previewRedirect(null), null);
  });

  it('leaves a talk whose meta.yaml has not loaded alone', () => {
    assert.strictEqual(previewRedirect({ id: 'T', videos: [] }), null);
  });
});

describe('previewTargetVideo', () => {
  const { previewTargetVideo } = require('../site/js/talk_actions');
  const tk = { videos: [video({ slug: 'a', hasSrt: false }), video({ slug: 'b' }), video({ slug: 'c' })] };

  it('picks the last-viewed video while it can still be previewed', () => {
    assert.strictEqual(previewTargetVideo(tk, 'c').slug, 'c');
  });

  it('falls back to the first previewable video', () => {
    assert.strictEqual(previewTargetVideo(tk, null).slug, 'b');
    assert.strictEqual(previewTargetVideo(tk, 'a').slug, 'b');
    assert.strictEqual(previewTargetVideo(tk, 'gone').slug, 'b');
  });

  it('is null when no video can be previewed', () => {
    assert.strictEqual(previewTargetVideo({ videos: [video({ source: GD })] }, null), null);
    assert.strictEqual(previewTargetVideo(null, null), null);
  });
});

describe('screenSwitchTargets', () => {
  const { screenSwitchTargets } = require('../site/js/talk_actions');
  const tk = { id: 'T', hasEn: true, videos: [video({ slug: 'a' }), video({ slug: 'b' })] };

  it('offers both screens of a talk the card offers both for', () => {
    assert.deepStrictEqual(screenSwitchTargets(tk, null, null), { preview: '#/preview/T/a', review: '#/review/T' });
  });

  it('previews the video the screen is on, before the last-viewed one', () => {
    assert.strictEqual(screenSwitchTargets(tk, 'b', 'a').preview, '#/preview/T/b');
    assert.strictEqual(screenSwitchTargets(tk, null, 'b').preview, '#/preview/T/b');
  });

  it('ignores a current video that cannot be previewed', () => {
    const mixed = { id: 'T', videos: [video({ slug: 'a' }), video({ slug: 'g', source: GD })] };
    assert.strictEqual(screenSwitchTargets(mixed, 'g', null).preview, '#/preview/T/a');
  });

  it('offers no preview for a talk without previewable subtitles', () => {
    assert.deepStrictEqual(screenSwitchTargets({ id: 'T', hasEn: true, videos: [] }, null, null),
      { preview: null, review: '#/review/T' });
  });

  it('offers nothing for an unknown talk', () => {
    assert.deepStrictEqual(screenSwitchTargets(null, null, null), { preview: null, review: null });
  });
});

describe('talkAmrutaHref', () => {
  const { talkAmrutaHref } = require('../site/js/talk_actions');

  it('is the talk page on amruta.org, unescaped for an href property', () => {
    assert.strictEqual(talkAmrutaHref({ amrutaUrl: 'https://www.amruta.org/a/?p=1&q=2' }),
      'https://www.amruta.org/a/?p=1&q=2');
  });

  it('is empty for a missing or non-http link', () => {
    assert.strictEqual(talkAmrutaHref({}), '');
    assert.strictEqual(talkAmrutaHref(null), '');
    assert.strictEqual(talkAmrutaHref({ amrutaUrl: 'javascript:alert(1)' }), '');
  });
});

describe('makeScreenHandoff', () => {
  const { makeScreenHandoff } = require('../site/js/talk_actions');

  it('hands the time over once, to the same talk', () => {
    const h = makeScreenHandoff();
    h.give('T', 'a', 12.5);
    assert.deepStrictEqual(h.take('T'), { videoSlug: 'a', sec: 12.5 });
    assert.strictEqual(h.take('T'), null);
  });

  it('drops a handoff another talk takes', () => {
    const h = makeScreenHandoff();
    h.give('T', 'a', 12.5);
    assert.strictEqual(h.take('U'), null);
    assert.strictEqual(h.take('T'), null);
  });

  it('holds nothing for a time that is not a position', () => {
    const h = makeScreenHandoff();
    [undefined, null, NaN, -1, Infinity].forEach((sec) => {
      h.give('T', 'a', sec);
      assert.strictEqual(h.take('T'), null, String(sec));
    });
  });
});
