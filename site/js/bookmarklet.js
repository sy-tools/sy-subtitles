// Scraper for amruta.org talk pages. The saved bookmark is only a loader that
// injects this file from the deployed site, so a redeploy fixes every user's
// bookmarklet. It runs inside the amruta.org page and must be SELF-CONTAINED:
// no other site module is available there.
(function () {
  // The metadata header line is dropped: the pipeline synthesizes it from meta.
  // No length threshold: it would drop short lines like "May God bless you.".
  function isTranscriptBodyParagraph(pt) {
    return !!pt && pt.indexOf("Talk Language:") < 0;
  }

  // A COPY of URL_SHAPES / PRINTABLE_ASCII_RE in js/vimeo_codec.js: fetching
  // the codec would add a round trip before window.open and put its globals
  // into a page that is not ours. tests/test_bookmarklet.js fails when the two
  // disagree.
  var YT_ID_RE = /^[A-Za-z0-9_-]{11}$/;
  var PRINTABLE_ASCII_RE = /^[!-~]+$/;
  var URL_SHAPES = [
    ["yt", /^(?:https?:\/\/)?(?:www\.|m\.)?youtube\.com\/watch\?(?:[^#]*?&)??v=([A-Za-z0-9_-]{11})(?:[&#].*)?$/i],
    ["yt", /^(?:https?:\/\/)?youtu\.be\/([A-Za-z0-9_-]{11})\/?(?:[?#].*)?$/i],
    ["yt", /^(?:https?:\/\/)?(?:www\.)?youtube(?:-nocookie)?\.com\/embed\/([A-Za-z0-9_-]{11})\/?(?:[?#].*)?$/i],
    ["gd", /^(?:https?:\/\/)?drive\.google\.com\/file\/d\/([A-Za-z0-9_-]{25,64})(?:[/?#].*)?$/i],
    ["gd", /^(?:https?:\/\/)?drive\.google\.com\/open\?(?:[^#]*?&)??id=([A-Za-z0-9_-]{25,64})(?:[&#].*)?$/i],
    ["bn", /^(?:https?:\/\/)?(?:player|iframe)\.mediadelivery\.net\/(?:embed|play)\/([0-9]{1,12}\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/?(?:[?#].*)?$/i],
  ];
  // Copy of CASE_FOLDED in js/vimeo_codec.js.
  var CASE_FOLDED = { bn: true };

  function idFromHref(href, provider) {
    var text = String(href == null ? "" : href).trim();
    if (!PRINTABLE_ASCII_RE.test(text)) return "";
    for (var i = 0; i < URL_SHAPES.length; i++) {
      var m = text.match(URL_SHAPES[i][1]);
      // The first matching shape decides, whatever its provider, as in the codec.
      if (!m) continue;
      if (URL_SHAPES[i][0] !== provider) return "";
      return CASE_FOLDED[provider] ? m[1].toLowerCase() : m[1];
    }
    return "";
  }

  function youtubeIdFromHref(href) {
    return idFromHref(href, "yt");
  }

  function driveFileIdFromHref(href) {
    return idFromHref(href, "gd");
  }

  // Bunny id is "<library>/<guid>".
  function bunnyIdFromHref(href) {
    return idFromHref(href, "bn");
  }

  // Most videos play through a Bunny iframe with no YouTube player element, so
  // the "Watch on YouTube" link and the collapse-<id> block are fallbacks.
  function youtubeIdOfWrapper(w) {
    var player = w.querySelector(".youtube-player[data-id]");
    var id = player ? String(player.getAttribute("data-id") || "").trim() : "";
    if (YT_ID_RE.test(id)) return id;
    var link = w.querySelector('a[title="Watch on YouTube"]');
    id = link ? youtubeIdFromHref(link.getAttribute("href")) : "";
    if (id) return id;
    var collapse = w.querySelector('[id^="collapse-"]');
    id = collapse ? collapse.id.slice("collapse-".length) : "";
    return YT_ID_RE.test(id) ? id : "";
  }

  // The iframe is what plays on the page, so it wins over the link.
  function bunnyIdOfWrapper(w) {
    var iframe = w.querySelector('iframe[src*="mediadelivery.net/"]');
    var id = iframe ? bunnyIdFromHref(iframe.getAttribute("src")) : "";
    if (id) return id;
    var link = w.querySelector('a[title="Watch on Bunny"]');
    return link ? bunnyIdFromHref(link.getAttribute("href")) : "";
  }

  // MP4 links first; MPG (same cut, several times the size) only when there is
  // no MP4, main server before "Server 2". Same reading as tools/download.py
  // _drive_urls_of_wrapper.
  function driveIdsOfWrapper(w) {
    var links = driveLinksTitled(w, "Download MP4");
    if (!links.length) {
      var mpg = driveLinksTitled(w, "Download MPG");
      var isServer2 = function (l) {
        return l.title.indexOf("Server 2") >= 0;
      };
      links = mpg.filter(function (l) {
        return !isServer2(l);
      }).concat(mpg.filter(isServer2));
    }
    return links.map(function (l) {
      return l.id;
    });
  }

  function driveLinksTitled(w, prefix) {
    var links = [];
    w.querySelectorAll('a[href*="drive.google.com/file/d/"]').forEach(function (a) {
      var title = String(a.getAttribute("title") || "");
      if (title.indexOf(prefix) !== 0) return;
      var id = driveFileIdFromHref(a.getAttribute("href"));
      var seen = links.some(function (l) {
        return l.id === id;
      });
      if (id && !seen) links.push({ title: title, id: id });
    });
    return links;
  }

  function extractAmrutaTalk(doc) {
    var titleEl = doc.querySelector("h1.entry-title,h1,.entry-title");
    var t = titleEl ? titleEl.textContent.trim() : doc.title;

    var u = doc.location ? doc.location.origin + doc.location.pathname : "";
    var dm = u.match(/(\d{4})\/(\d{2})\/(\d{2})/);
    var d = dm ? dm[1] + "-" + dm[2] + "-" + dm[3] : "";

    // Location is the text node before "Talk Language:" in the header h4,
    // whose fields are separated by <br>.
    var loc = "";
    var h4 = doc.querySelector(".entry-content h4");
    if (h4) {
      var ln = [];
      h4.childNodes.forEach(function (n) {
        if (n.nodeType === 3) {
          var s = n.textContent.trim();
          if (s) ln.push(s);
        }
      });
      for (var i = 0; i < ln.length; i++) {
        if (ln[i].indexOf("Talk Language:") === 0 && i > 0) {
          loc = ln[i - 1];
          break;
        }
      }
    }

    //   Vimeo    {id, h, l}             — the wrapper holds a Vimeo iframe
    //   YouTube  {p:'yt', id, gd, bn?, l} — anything else an id can be found
    //                                      for; bn only when it has a Bunny copy
    //   no link  {id:'', h:'', l}       — the form shows a row to fill in
    var v = [];
    doc.querySelectorAll(".embedded-video-wrapper").forEach(function (w) {
      var lb = "";
      var mi = w.querySelector(".video-meta-info");
      if (mi) {
        var mt = mi.textContent.trim().replace(/^\d{4}-\d{2}-\d{2}\s+/, "");
        var ps = mt.split(",");
        if (ps.length) lb = ps[0].trim();
      }
      if (!lb) {
        var prev = w.previousElementSibling;
        if (prev && /^H[2-4]$/.test(prev.tagName)) lb = prev.textContent.trim();
      }
      var f = w.querySelector('iframe[src*="vimeo"]');
      if (f) {
        var m = f.src.match(/player\.vimeo\.com\/video\/(\d+)\?h=(\w+)/);
        v.push({ id: m ? m[1] : "", h: m ? m[2] : "", l: lb });
        return;
      }
      var yt = youtubeIdOfWrapper(w);
      if (!yt) {
        v.push({ id: "", h: "", l: lb });
        return;
      }
      var entry = { p: "yt", id: yt, gd: driveIdsOfWrapper(w), l: lb };
      var bn = bunnyIdOfWrapper(w);
      if (bn) entry.bn = bn;
      v.push(entry);
    });
    if (!v.length) {
      doc.querySelectorAll('iframe[src*="vimeo"]').forEach(function (f) {
        var m = f.src.match(/player\.vimeo\.com\/video\/(\d+)\?h=(\w+)/);
        if (m) v.push({ id: m[1], h: m[2], l: "" });
      });
    }

    // One line per <p>. <br> becomes a space first: textContent drops it and
    // would merge "end.Start".
    var c = doc.querySelector(".entry-content,.post-content,article");
    var tx = "";
    if (c) {
      var pp = c.querySelectorAll("p");
      for (var k = 0; k < pp.length; k++) {
        var pc = pp[k].cloneNode(true);
        pc.querySelectorAll("br").forEach(function (b) {
          b.replaceWith(" ");
        });
        var pt = pc.textContent.replace(/\s+/g, " ").trim();
        if (isTranscriptBodyParagraph(pt)) {
          tx += (tx ? "\n" : "") + pt;
        }
      }
    }

    return { t: t, d: d, u: u, loc: loc, v: v, tx: tx };
  }

  if (typeof window !== "undefined") {
    window.extractAmrutaTalk = extractAmrutaTalk;
    window.isTranscriptBodyParagraph = isTranscriptBodyParagraph;
  }

  // The SPA base comes from this script's own URL, so the loader never
  // hardcodes it. document.currentScript is null when a test evals the file.
  if (typeof document !== "undefined" && document.currentScript) {
    var src = document.currentScript.src || "";
    var base = src.replace(/js\/bookmarklet\.js.*$/, "");
    var data = extractAmrutaTalk(document);
    var url = base + "index.html#/add?data=" + encodeURIComponent(JSON.stringify(data));
    window.open(url, "_blank", "noopener");
  }

  if (typeof module !== "undefined" && module.exports) {
    module.exports = {
      extractAmrutaTalk: extractAmrutaTalk,
      isTranscriptBodyParagraph: isTranscriptBodyParagraph,
      youtubeIdFromHref: youtubeIdFromHref,
      driveFileIdFromHref: driveFileIdFromHref,
      bunnyIdFromHref: bunnyIdFromHref,
    };
  }
})();
