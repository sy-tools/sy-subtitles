const { describe, it } = require('node:test');
const assert = require('node:assert');
global.HelpVideos = require('../site/js/help_videos');
const { subtitleTracks, showChosenTrack } = require('../site/js/help_sheet');

const R = 'sy-tools/sy-help';
const base = 'https://sy-tools.github.io/sy-help/subs/';

describe('subtitleTracks', () => {
  it('offers every language the video has, Ukrainian first', () => {
    const tracks = subtitleTracks(R, 'intro', ['en', 'uk'], 'uk');
    assert.deepStrictEqual(tracks.map((t) => [t.lang, t.label, t.src]), [
      ['uk', 'Українська', base + 'intro.uk.vtt'],
      ['en', 'English', base + 'intro.en.vtt'],
    ]);
  });

  it('turns English on for an English interface', () => {
    const tracks = subtitleTracks(R, 'x', ['uk', 'en'], 'en');
    assert.deepStrictEqual(tracks.map((t) => [t.lang, t.default]), [['uk', false], ['en', true]]);
  });

  it('leaves subtitles off for a Ukrainian interface', () => {
    assert.ok(subtitleTracks(R, 'x', ['uk', 'en'], 'uk').every((t) => !t.default));
  });

  it('offers nothing for a video without subtitles, and skips languages it cannot label', () => {
    assert.deepStrictEqual(subtitleTracks(R, 'x', undefined, 'en'), []);
    assert.deepStrictEqual(subtitleTracks(R, 'x', ['de', 'uk'], 'uk').map((t) => t.lang), ['uk']);
  });
});

function fakeVideo(langs) {
  const listeners = {};
  return {
    textTracks: langs.map((language) => ({ language, mode: 'disabled' })),
    addEventListener(type, fn) { (listeners[type] = listeners[type] || []).push(fn); },
    removeEventListener(type, fn) { listeners[type] = (listeners[type] || []).filter((f) => f !== fn); },
    fire(type) { (listeners[type] || []).slice().forEach((fn) => fn({ type })); },
    modes() { return Object.fromEntries(this.textTracks.map((t) => [t.language, t.mode])); },
    listening() { return Object.values(listeners).reduce((n, fns) => n + fns.length, 0); },
  };
}

describe('showChosenTrack', () => {
  const english = subtitleTracks(R, 'x', ['uk', 'en'], 'en');

  for (const event of ['loadedmetadata', 'error']) {
    it(`turns the chosen track on, and the others off, once the video fires ${event}`, () => {
      const video = fakeVideo(['uk', 'en']);
      showChosenTrack(video, english);
      assert.deepStrictEqual(video.modes(), { uk: 'disabled', en: 'disabled' }, 'set before the engine picked');
      video.textTracks[0].mode = 'showing';
      video.fire(event);
      assert.deepStrictEqual(video.modes(), { uk: 'disabled', en: 'showing' });
    });
  }

  it('chooses once, and leaves the choice to the viewer after that', () => {
    const video = fakeVideo(['uk', 'en']);
    showChosenTrack(video, english);
    video.fire('loadedmetadata');
    video.textTracks[1].mode = 'disabled';
    video.fire('error');
    video.fire('loadedmetadata');
    assert.deepStrictEqual(video.modes(), { uk: 'disabled', en: 'disabled' });
    assert.strictEqual(video.listening(), 0);
  });

  it('leaves every track as the engine set it when none is chosen', () => {
    const video = fakeVideo(['uk', 'en']);
    showChosenTrack(video, subtitleTracks(R, 'x', ['uk', 'en'], 'uk'));
    assert.strictEqual(video.listening(), 0);
  });
});
