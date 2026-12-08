// The styleguide's own navigation: a contents column, a filter and folding
// sections. All of it is read off the <details class="sg-section"> elements
// the page holds, so a section is listed by being there and there is no second
// list to keep in step. Loaded by styleguide.html only — never by the app.
(function (root) {
  'use strict';

  var CLOSED_KEY = 'sg-closed';
  var READING_LINE_UNDER_BAR_PX = 24;

  function list(arrayLike) {
    return Array.prototype.slice.call(arrayLike);
  }

  function contentsOf(groupEls) {
    return list(groupEls).map(function (group) {
      return {
        label: group.getAttribute('aria-label'),
        sections: list(group.querySelectorAll('.sg-section')).map(function (section) {
          return { id: section.id, heading: section.querySelector('summary h2') };
        }),
      };
    });
  }

  // A section answers to its address, its text and the class names its
  // examples carry: "where is .export-item shown" is asked by class.
  function haystack(section) {
    return (section.id + ' ' + section.text + ' ' + section.classes.join(' ')).toLowerCase();
  }

  function terms(query) {
    return query.toLowerCase().split(/\s+/).filter(Boolean);
  }

  function matches(hay, query) {
    return terms(query).every(function (term) { return hay.indexOf(term) !== -1; });
  }

  function filterCount(shown, total, query) {
    if (!terms(query).length) return '';
    return shown ? shown + ' of ' + total + ' sections' : 'No section has that';
  }

  // Which sections are folded is the reader's own arrangement, kept in their
  // browser. Only the folded ones are kept, so a section added later is not in
  // the list and shows open.
  function readClosed(storage) {
    try {
      var kept = JSON.parse(storage.getItem(CLOSED_KEY));
      return Array.isArray(kept) ? kept.filter(function (id) { return typeof id === 'string'; }) : [];
    } catch (e) {
      return [];
    }
  }

  function writeClosed(storage, sections) {
    var closed = sections.filter(function (s) { return !s.open; }).map(function (s) { return s.id; });
    try {
      storage.setItem(CLOSED_KEY, JSON.stringify(closed));
    } catch (e) {
      // A private window keeps nothing; the folding then lasts for the visit.
    }
  }

  function hashId(hash) {
    try {
      return decodeURIComponent(String(hash || '').replace(/^#/, ''));
    } catch (e) {
      return '';
    }
  }

  function sectionFor(doc, hash) {
    var id = hashId(hash);
    var target = id ? doc.getElementById(id) : null;
    var section = target && target.closest('.sg-section');
    return section ? { target: target, section: section } : null;
  }

  // `tops` are the sections' heading offsets in page order, null for one the
  // filter has hidden.
  function currentIndex(tops, line) {
    var hit = -1;
    for (var i = 0; i < tops.length; i++) {
      if (tops[i] === null) continue;
      if (tops[i] > line) break;
      hit = i;
    }
    return hit;
  }

  function init(win) {
    var doc = win.document;
    var nav = doc.getElementById('sg-nav'), toc = doc.getElementById('sg-toc');
    var filter = doc.getElementById('sg-filter'), count = doc.getElementById('sg-filter-count');
    var bar = doc.querySelector('.sg-toolbar'), tools = nav.querySelector('.sg-nav__tools');
    var groups = list(doc.querySelectorAll('.sg-group'));
    var sections = list(doc.querySelectorAll('.sg-section'));
    var links = {}, current = null, hays = null;

    function storage() {
      // Reading the property itself throws where storage is blocked.
      try { return win.localStorage; } catch (e) { return null; }
    }

    var boxes = contentsOf(groups).map(function (group) {
      var box = doc.createElement('div'), label = doc.createElement('p'), items = doc.createElement('ul');
      label.className = 'sg-nav__label';
      label.textContent = group.label;
      group.sections.forEach(function (section) {
        var item = doc.createElement('li'), link = doc.createElement('a');
        link.href = '#' + section.id;
        // A copy of the heading's own nodes, so its <code> comes along.
        list(section.heading.childNodes).forEach(function (node) { link.appendChild(node.cloneNode(true)); });
        links[section.id] = link;
        item.appendChild(link);
        items.appendChild(item);
      });
      box.appendChild(label);
      box.appendChild(items);
      toc.appendChild(box);
      return box;
    });

    function remember() {
      var store = storage();
      if (store) writeClosed(store, sections);
    }

    function measureBar() {
      doc.documentElement.style.setProperty('--sg-bar', bar.offsetHeight + 'px');
    }

    function spy() {
      var tops = sections.map(function (s) { return s.hidden ? null : s.getBoundingClientRect().top; });
      var hit = sections[currentIndex(tops, bar.offsetHeight + READING_LINE_UNDER_BAR_PX)] || null;
      if (hit === current) return;
      if (current) links[current.id].removeAttribute('aria-current');
      current = hit;
      if (!hit) { nav.scrollTop = 0; return; }
      var link = links[hit.id];
      link.setAttribute('aria-current', 'location');
      // Keep the lit entry in sight inside the column's own scroll, clear of
      // the tools pinned over its top.
      var box = nav.getBoundingClientRect(), at = link.getBoundingClientRect();
      if (!box.height) return;
      var top = box.top + tools.offsetHeight + 32;
      if (at.top < top) nav.scrollTop -= top - at.top;
      else if (at.bottom > box.bottom - 24) nav.scrollTop += at.bottom - box.bottom + 24;
    }

    function haystacks() {
      return sections.map(function (s) {
        var classes = list(s.querySelectorAll('[class]')).map(function (el) { return el.getAttribute('class'); });
        return haystack({ id: s.id, text: s.textContent, classes: classes });
      });
    }

    function applyFilter() {
      var query = filter.value, shown = 0;
      if (!hays) hays = haystacks();
      sections.forEach(function (s, i) {
        var match = matches(hays[i], query);
        s.hidden = !match;
        links[s.id].parentNode.hidden = !match;
        if (match) shown++;
      });
      groups.forEach(function (group, i) {
        var empty = !group.querySelector('.sg-section:not([hidden])');
        group.hidden = empty;
        boxes[i].hidden = empty;
      });
      count.textContent = filterCount(shown, sections.length, query);
      spy();
    }

    function closeSheet() {
      try { nav.hidePopover(); } catch (e) { /* not open, or no popover support */ }
    }

    // A link opens the section it names: a fragment alone scrolls to a folded
    // <details> without unfolding it.
    function reveal() {
      var found = sectionFor(doc, win.location.hash);
      if (!found) return;
      if (found.section.hidden) { filter.value = ''; applyFilter(); }
      found.section.open = true;
      found.target.scrollIntoView();
    }

    // The examples are drawn by scripts that run after this one, so what a
    // section says is read when the box is entered, not when the page starts.
    filter.addEventListener('focus', function () { hays = null; });
    filter.addEventListener('input', applyFilter);
    filter.addEventListener('keydown', function (e) {
      if (e.key !== 'Escape' || !filter.value) return;
      filter.value = '';
      applyFilter();
      e.preventDefault();
    });

    toc.addEventListener('click', function (e) {
      var link = e.target.closest('a');
      if (!link) return;
      // A click on the link the address bar already shows changes no hash, so
      // nothing else would unfold its section.
      doc.getElementById(link.hash.slice(1)).open = true;
      closeSheet();
    });
    nav.addEventListener('click', function (e) {
      var button = e.target.closest('[data-sg-fold]');
      if (!button) return;
      var open = button.getAttribute('data-sg-fold') === 'open', reading = current;
      sections.forEach(function (s) { s.open = open; });
      // `toggle` arrives a task later, and a reload can come first.
      remember();
      closeSheet();
      // The page has just changed height by tens of screens: stay with the
      // section that was being read.
      if (reading) reading.scrollIntoView(); else win.scrollTo(0, 0);
    });
    // `toggle` does not bubble; capture hears every section's.
    doc.addEventListener('toggle', function (e) {
      if (!e.target.classList || !e.target.classList.contains('sg-section')) return;
      remember();
      spy();
    }, true);

    var queued = false;
    win.addEventListener('scroll', function () {
      if (queued) return;
      queued = true;
      win.requestAnimationFrame(function () { queued = false; spy(); });
    }, { passive: true });
    win.addEventListener('resize', function () { measureBar(); spy(); });
    win.addEventListener('hashchange', reveal);
    // The examples drawn after this script push a linked section down the
    // page, so the link is followed again once they are all in.
    win.addEventListener('load', function () { measureBar(); reveal(); spy(); });
    doc.addEventListener('keydown', function (e) {
      var el = doc.activeElement;
      if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey) return;
      if (/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || el.isContentEditable) return;
      e.preventDefault();
      try { nav.showPopover(); } catch (err) { /* already in sight as the column */ }
      filter.focus();
    });

    var store = storage();
    (store ? readClosed(store) : []).forEach(function (id) {
      if (links[id]) doc.getElementById(id).open = false;
    });
    measureBar();
    reveal();
    spy();
  }

  var api = {
    CLOSED_KEY: CLOSED_KEY,
    contentsOf: contentsOf,
    haystack: haystack,
    matches: matches,
    filterCount: filterCount,
    readClosed: readClosed,
    writeClosed: writeClosed,
    hashId: hashId,
    sectionFor: sectionFor,
    currentIndex: currentIndex,
    init: init,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.StyleguideNav = api;
})(typeof window !== 'undefined' ? window : this);
