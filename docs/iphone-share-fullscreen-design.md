# Full screen for a share link on an iPhone — design

Date: 2026-12-05. Status: approved by the owner ("do both A and B").

## Intent

A share link (`s/<token>/`, #2068/#2070) opened on an iPhone shows the video
with Safari's bars around it and no way to get rid of them. The same app added
to the Home Screen opens with no browser bars at all. Viewers receive links in
messengers and we cannot know where they open them (Safari, Telegram's in-app
browser, WhatsApp's), so we support every route we can and check each on a
real phone.

## Constraints

- Safari on an iPhone gives a web page no Fullscreen API (an iPad's does).
  The corner button is hidden there today (`paintShareNative` → `none`).
- The players' own native fullscreen is not an option: our subtitles are an
  overlay the native player does not show; it was withheld on purpose (#2071).
- The share page is a static wrapper (`tools/share_pages.py`) holding the app
  in a full-window iframe with `overflow:hidden` — it cannot scroll, so Safari
  never collapses its bars. `site/404.html` wraps branch-only links the same way.
- No iOS simulator on the owner's Mac (no disk space for Xcode): verification
  is on the owner's iPhone.

## Approaches

- **A — let Safari hide its own bars.** The wrapper becomes just scrollable
  enough for a swipe up (most of all in landscape) to collapse Safari's bars,
  and the video is sized to the large viewport, so once they collapse it fills
  the screen. Where the browser has no fullscreen, the corner shows a short
  tip instead of nothing. Works in place, no install; may leave a thin address
  pill, a tap at the bottom brings the bars back.
- **B — "Add to Home Screen" for the link itself.** The share page declares
  itself a web app, so adding it to the Home Screen gives an icon that opens
  THIS video (its layout, scale, theme, language) with no browser bars — true
  full screen. Costs the viewer a few taps per video; not offered inside a
  messenger's in-app browser.
- Rejected: native player fullscreen (loses our subtitles); `scrollTo(0,1)`
  (iOS ignores it since iOS 7).

Owner's pick: both A and B, built in parallel, as separate PRs.

## Split

- **A owns** the wrapper's scroll/size (`_STYLE`/`_FRAME` in
  `tools/share_pages.py`, `site/404.html`, the app's own `#/s/` route) and ALL
  app UI: the iPhone tip in the corner, its strings (uk + en), its styleguide
  entry. The tip names both ways: hide the bars, or Share → Add to Home Screen.
  No tip when the page already runs as a Home Screen app.
- **B owns** the share page's web-app declaration (`page_html` head and any
  file written per token in `build`), its Home Screen icon and name, and how
  the installed icon starts (the same link, query included).

## Left to the builders

How exactly the page scrolls and which viewport unit the video uses (A);
whether a manifest or the Apple meta tags carry the start URL with its query,
and what 404.html can support (B). Each reports what it could not verify
without a real iPhone.

## Outcome on a real iPhone (2026-12-05, iOS 27.2)

The swipe of approach A never reaches Safari: every part of the share screen
takes it first. On the video the cross-origin player reads it as a seek; below
the video the subtitle-scale handle (`touch-action: none`) reads it as a
resize. Safari's own menu item does what the swipe was for: the page-menu
button left of the address → "Hide Toolbar" («Сховати панель інструментів»),
which in landscape leaves only a thin strip. So the tip names that item
instead of the swipe. Whether the scrollable wrapper (`100lvh`) still earns
its place is to be checked in the iOS simulator before it is kept or removed.
