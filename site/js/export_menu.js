// The preview header's download control: the subtitle file, the offer to burn
// a video (which is also its progress readout), and the already created videos.
(function (root) {
  'use strict';

  // 24x24 to match the sync cloud; aria-hidden because the control carries
  // the name.
  function exportIconSvg() {
    return '<svg viewBox="0 0 24 24" width="18" height="18" fill="none"'
      + ' stroke="currentColor" stroke-width="1.7" stroke-linecap="round"'
      + ' stroke-linejoin="round" aria-hidden="true" focusable="false">'
      + '<path d="M12 3.5V15"/>'
      + '<polyline points="7.5 10.5 12 15 16.5 10.5"/>'
      + '<path d="M4.5 17.5V19a1.5 1.5 0 0 0 1.5 1.5h12a1.5 1.5 0 0 0 1.5-1.5v-1.5"/>'
      + '</svg>';
  }

  //   writeUser      the session can dispatch a workflow run at all
  //   langMismatch   the preview shows subtitles the render would not burn
  //   following      a run is in flight and being polled
  //
  // No face is a download: a finished render is downloaded from the history
  // list, so the offer to build (e.g. a fragment) is never hidden.
  //
  // `writeUser` goes first, ahead of a run in flight: the page hides the whole
  // control on the same condition, so 'working' would describe an unseen row.
  function videoItemState(o) {
    o = o || {};
    if (!o.writeUser) return { state: 'hidden', disabled: true, reasonKey: '' };
    if (o.following) return { state: 'working', disabled: true, reasonKey: '' };
    return {
      state: 'start',
      disabled: !!o.langMismatch,
      reasonKey: o.langMismatch ? 'burn.wrong_lang' : ''
    };
  }

  //   downloading  the row's file is transferring to disk right now
  //   downloaded   the file landed and the menu has not been closed since
  //
  // Saved through the save dialog's file handle, the video appears in no
  // browser downloads list, so this face is the only progress and arrival
  // signal. 'downloaded' stays pressable (wrong folder, second copy). Only the
  // row's own transfer disables it: a second transfer of the same file would
  // rebrand the first one's chunks.
  //
  // No language guard: the file already exists.
  function historyRowState(o) {
    o = o || {};
    if (o.downloading) return { state: 'downloading', disabled: true };
    if (o.downloaded) return { state: 'downloaded', disabled: false };
    return { state: 'download', disabled: false };
  }

  // How the list writes when a video was made: the Intl options the i18n
  // layer formats a date with, in the interface language's locale. No year:
  // nothing outlives the seven-day artifact retention. A 24-hour clock in
  // every locale: the row has no room for a day period. No `timeZone` from
  // the page means the viewer's own.
  // Day before month in English as in Ukrainian: the list read that way before
  // it was drawn by the i18n layer, whose English default is en-US.
  var HISTORY_WHEN_LOCALES = { uk: 'uk-UA', en: 'en-GB' };

  function historyWhenOptions(timeZone) {
    var options = { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' };
    if (timeZone) options.timeZone = timeZone;
    return options;
  }

  // null when the response carried no length: an invented bar would read as a
  // real position.
  function downloadFraction(loaded, total) {
    var size = Number(total);
    if (!size || !isFinite(size) || size <= 0) return null;
    return Math.min(1, Math.max(0, Number(loaded) / size));
  }

  // Whole MB: a burned talk runs 100 MB to 2 GB.
  function megabytes(bytes) {
    return Math.round(Number(bytes || 0) / (1024 * 1024));
  }

  // The same file the render reads, so the two downloads never disagree.
  function exportSrtPath(talkId, videoSlug, lang) {
    return 'talks/' + talkId + '/' + videoSlug + '/final/' + lang + '.srt';
  }

  function exportSrtName(talkId, videoSlug, lang) {
    return talkId + '__' + videoSlug + '__' + lang + '.srt';
  }

  // HH-MM-SS, plus -mmm only for a bound between whole seconds: flooring made
  // two different fragments share a name and the second overwrote the first.
  // The padding keeps 2.050 and 2.500 apart. The rounding keeps a decimal
  // point out of the name.
  function fileClock(ms) {
    var total = Math.max(0, Math.round(ms));
    var frac = total % 1000;
    var s = Math.floor(total / 1000);
    var clock = [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60].map(function (n) {
      return n < 10 ? '0' + n : String(n);
    }).join('-');
    return frac === 0 ? clock : clock + '-' + ('00' + frac).slice(-3);
  }

  // A fragment adds its span, in dashes: a colon is illegal in Windows file
  // names and in macOS Finder. A render with the subtitles below the picture
  // (`below` = {frame, theme}) adds that, or it would save over the overlay
  // render of the same video.
  function burnedVideoName(talkId, videoSlug, clip, below) {
    var name = talkId + '__' + videoSlug + '__uk';
    if (clip) name += '__' + fileClock(clip.startMs) + '_' + fileClock(clip.endMs);
    if (below) name += '__below-' + String(below.frame).replace(':', 'x') + '-' + below.theme;
    return name + '.mp4';
  }

  // Pixels to move a menu sideways so it lies between `edge` and `screen - edge`;
  // positive is rightwards. The menu hangs leftwards from its icon (right: 0),
  // and where the icon stands in the header depends on how the row wraps at
  // this width, in this language, for this session — so no CSS anchoring
  // keeps it on a phone's screen; only measuring does.
  function menuShift(left, right, screen, edge) {
    if (right - left <= 0) return 0;
    if (left < edge) return edge - left;
    if (right > screen - edge) return screen - edge - right;
    return 0;
  }

  // Measured with the shift cleared, so a menu re-placed (on resize) is
  // measured where it hangs and not where it was last moved to. The shift
  // also moves the caret back over the icon (components.css .export-menu).
  function keepMenuOnScreen(menu) {
    if (!menu || !menu.getBoundingClientRect || !menu.ownerDocument) return;
    var doc = menu.ownerDocument;
    var view = doc.defaultView;
    menu.style.setProperty('--menu-shift', '0px');
    var box = menu.getBoundingClientRect();
    var edge = parseFloat(view.getComputedStyle(menu).getPropertyValue('--menu-edge')) || 0;
    var shift = menuShift(box.left, box.right, doc.documentElement.clientWidth, edge);
    menu.style.setProperty('--menu-shift', shift + 'px');
  }

  var api = {
    menuShift: menuShift,
    keepMenuOnScreen: keepMenuOnScreen,
    exportIconSvg: exportIconSvg,
    videoItemState: videoItemState,
    historyRowState: historyRowState,
    historyWhenOptions: historyWhenOptions,
    HISTORY_WHEN_LOCALES: HISTORY_WHEN_LOCALES,
    downloadFraction: downloadFraction,
    megabytes: megabytes,
    exportSrtPath: exportSrtPath,
    exportSrtName: exportSrtName,
    burnedVideoName: burnedVideoName
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else Object.keys(api).forEach(function (k) { root[k] = api[k]; });
})(typeof window !== 'undefined' ? window : this);
