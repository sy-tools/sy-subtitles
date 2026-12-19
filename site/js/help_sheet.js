// The tutorials of the help catalog (help_videos.js), drawn into the sheet the
// settings menu opens over the app.
//
// A sheet, not a page of its own: a portal installed on an iPhone's home screen
// opens a link in Safari, which shares none of its storage, so a separate page
// would find the passphrase gate locked and the chosen theme gone.

(function () {
  var SUBTITLE_LABELS = { uk: 'Українська', en: 'English' };

  // The speakers are Ukrainian, so a Ukrainian reader starts with subtitles
  // off and an English one with English on; either can switch in the player.
  function subtitleTracks(repo, file, langs, uiLang) {
    return Object.keys(SUBTITLE_LABELS)
      .filter(function (lang) { return (langs || []).indexOf(lang) !== -1; })
      .map(function (lang) {
        return {
          lang: lang,
          label: SUBTITLE_LABELS[lang],
          src: HelpVideos.subtitleUrl(repo, file, lang),
          default: lang === 'en' && uiLang === 'en',
        };
      });
  }

  // WebKit (Safari, every iPhone browser) honours `default` only when the
  // system caption setting asks for subtitles, and the selection it runs once
  // the tracks are added turns off a mode set before it — Chromium's turns a
  // second track on. So the chosen track is turned on by hand once the video
  // has its metadata, or has failed to load: every engine has made its own
  // pick by then. Once only; after that the choice is the viewer's.
  function showChosenTrack(video, tracks) {
    var chosen = tracks.filter(function (t) { return t.default; })[0];
    if (!chosen) return;
    function choose() {
      video.removeEventListener('loadedmetadata', choose);
      video.removeEventListener('error', choose);
      Array.prototype.forEach.call(video.textTracks, function (track) {
        track.mode = track.language === chosen.lang ? 'showing' : 'disabled';
      });
    }
    video.addEventListener('loadedmetadata', choose);
    video.addEventListener('error', choose);
  }

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  var LINK_ICON = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/></svg>';

  // The card's share link (help_videos.js shareUrl), copied by the portal.
  // `label` is an i18n message, painted with its key so a language switch
  // redraws it, or plain text.
  function linkButton(video, label) {
    var btn = el('button', 'btn btn--ghost btn--sm btn--icon help-video__link');
    btn.type = 'button';
    btn.setAttribute('data-help-link', video.file);
    if (typeof label.paintAttr === 'function') {
      label.paintAttr(btn, 'aria-label');
      label.paintAttr(btn, 'title');
    } else {
      btn.setAttribute('aria-label', label);
      btn.title = label;
    }
    btn.innerHTML = LINK_ICON;
    return btn;
  }

  function renderVideo(repo, video, uiLang, linkLabel) {
    var card = el('article', 'help-video');
    card.setAttribute('data-file', video.file);
    var head = el('header', 'help-video__head');
    var title = el('h3', 'help-video__title');
    title.appendChild(el('span', 'help-video__number', video.number));
    title.appendChild(document.createTextNode(' ' + HelpVideos.localized(video.displayTitle, uiLang)));
    head.appendChild(title);
    var aside = el('span', 'help-video__aside');
    aside.appendChild(el('span', 'help-video__duration', HelpVideos.formatDuration(video.duration)));
    aside.appendChild(linkButton(video, linkLabel || 'Copy link'));
    head.appendChild(aside);
    card.appendChild(head);

    var description = HelpVideos.localized(video.description, uiLang);
    if (description) card.appendChild(el('p', 'help-video__description', description));

    var player = el('video', 'help-video__player');
    player.controls = true;
    player.preload = 'metadata';
    player.setAttribute('playsinline', '');
    // Tracks from another origin load only into a CORS-mode video (a local
    // portal on localhost); on Pages it is the same origin and costs nothing.
    player.setAttribute('crossorigin', 'anonymous');
    player.src = HelpVideos.videoUrl(repo, video.file);
    var tracks = subtitleTracks(repo, video.file, video.subtitles, uiLang);
    tracks.forEach(function (t) {
      var track = document.createElement('track');
      track.kind = 'subtitles';
      track.srclang = t.lang;
      track.label = t.label;
      track.src = t.src;
      track.default = t.default;
      player.appendChild(track);
    });
    showChosenTrack(player, tracks);
    card.appendChild(player);

    var notes = HelpVideos.localized(video.notes, uiLang);
    if (notes && notes.length) {
      var list = el('ul', 'help-video__notes');
      notes.forEach(function (note) { list.appendChild(el('li', null, note)); });
      card.appendChild(list);
    }
    return card;
  }

  function render(root, repo, catalog, uiLang, linkLabel) {
    root.textContent = '';
    HelpVideos.orderedSections(catalog).forEach(function (section) {
      var block = el('section', 'help-section');
      block.setAttribute('data-section', section.id);
      block.appendChild(el('h2', 'help-section__title', section.number + '. ' + HelpVideos.localized(section.title, uiLang)));
      var list = el('div', 'help-section__list');
      section.videos.forEach(function (video) { list.appendChild(renderVideo(repo, video, uiLang, linkLabel)); });
      block.appendChild(list);
      root.appendChild(block);
    });
  }

  var api = { render: render, subtitleTracks: subtitleTracks, showChosenTrack: showChosenTrack };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else window.HelpSheet = api;
})();
