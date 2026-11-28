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
