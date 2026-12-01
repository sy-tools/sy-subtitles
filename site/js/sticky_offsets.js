// The two measured heights the sticky stack is laid out from:
//   --freshness-h    the app bar
//   --view-header-h  the header of the view that is showing
//
// One writer for both. A view's own measurer answers while its view is hidden
// too, and then writes 0 over the offset of the view that shows — so a header
// is never measured by the view it belongs to.
//
// One ResizeObserver over the bar and every view header: a route change hides
// one header (its box collapses) and shows another, and both are size changes,
// so the router does not have to call in.
//
// deps: document, window — the page; the window gives ResizeObserver.
function createStickyOffsets(deps) {
  const doc = deps.document;
  const win = deps.window;

  function sync() {
    const root = doc.documentElement;
    const bar = doc.getElementById('freshness-bar');
    const header = doc.querySelector('.view.active > .header');
    if (bar) root.style.setProperty('--freshness-h', bar.offsetHeight + 'px');
    root.style.setProperty('--view-header-h', (header ? header.offsetHeight : 0) + 'px');
  }

  function start() {
    sync();
    const observer = new win.ResizeObserver(sync);
    const bar = doc.getElementById('freshness-bar');
    if (bar) observer.observe(bar);
    doc.querySelectorAll('.view > .header').forEach((header) => observer.observe(header));
  }

  return { start };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { createStickyOffsets };
}
