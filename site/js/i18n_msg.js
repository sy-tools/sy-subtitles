// A translated message is a value, not a string.
//
// t(key, args) returns a Msg. The only ways to put it on screen — paint(),
// paintAttr(), html(), attr(), setTitle() — write its key and args onto the
// node beside the text, so repaint() can redraw every one of them in another
// language with nothing re-run: no view is rendered again, no input, focus,
// player or poll is touched. A plain string cannot carry its key, so a text
// built from one could not be redrawn without re-running what built it.
//
// So a Msg refuses to become a string. Concatenating it, `${m}`, esc(m) or
// m.replace(...) is a leak: in strict mode (the test suites) it throws, naming
// the key; in production it reads as the text, as before, and is reported to
// onLeak. plainText() is the deliberate way out, for what leaves the DOM: the
// clipboard, an issue body, a thrown Error.

var I18nMsg = (function () {
  var HTML_TAG = /<\/?[a-z][a-z0-9]*\b[^>]*>/i;
  var ATTRS = ['title', 'aria-label', 'aria-valuetext', 'placeholder'];
  var LOCALES = { uk: 'uk-UA', en: 'en-US' };
  // What code that still takes a message for a string would call on it.
  var STRING_USES = ['replace', 'replaceAll', 'split', 'trim', 'slice', 'substring', 'indexOf', 'includes',
    'startsWith', 'endsWith', 'toLowerCase', 'toUpperCase', 'charAt', 'concat', 'match', 'padStart',
    'padEnd', 'localeCompare', 'repeat'];
  var BRAND = '__i18nMsg';
  var SAFE_HREF = /^(https?:\/\/|#|mailto:|\/(?!\/))/i;

  function esc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function isMsg(v) { return !!(v && v[BRAND]); }

  function pluralWord(lang, n, forms) {
    if (lang === 'uk') {
      var mod10 = n % 10, mod100 = n % 100;
      if (mod10 === 1 && mod100 !== 11) return forms.one;
      if (mod10 >= 2 && mod10 <= 4 && !(mod100 >= 12 && mod100 <= 14)) return forms.few || forms.many;
      return forms.many;
    }
    return n === 1 ? forms.one : (forms.many || forms.one);
  }

  function create(opts) {
    var dict = opts.dict;
    var plurals = opts.plurals || {};
    var lang = opts.lang;
    var strict = !!opts.strict;
    var onLeak = opts.onLeak || null;
    var doc = opts.document || (typeof document !== 'undefined' ? document : null);
    var titleMsg = null;

    // Only the dictionary is markup: a key it lacks (one built from data,
    // say) reads as text, never as a template.
    function lookup(key) {
      var d = dict[lang] || dict.en;
      if (Object.prototype.hasOwnProperty.call(d, key)) return d[key];
      return Object.prototype.hasOwnProperty.call(dict.en, key) ? dict.en[key] : null;
    }
    function template(key) { var v = lookup(key); return v === null ? key : v; }

    // Plurals and dates are known by identity to the layer that made them: an
    // object from data that looks like one, marker field and all, is text.
    var madeArgs = new WeakSet();
    function made(obj) {
      madeArgs.add(obj);
      return obj;
    }

    function leak(key, use) {
      if (strict) {
        throw new Error('i18n: message "' + key + '" was used as a string (' + use + '). '
          + 'Put it on screen with paint()/paintAttr()/html()/attr()/setTitle(), or take .plainText() on purpose.');
      }
      if (onLeak) onLeak(key, use);
    }

    function resolve(v, asHtml) {
      if (isMsg(v)) return asHtml ? v.inner() : v.plainText();
      var s;
      var ours = !!(v && typeof v === 'object' && madeArgs.has(v));
      if (ours && v.$p !== undefined) {
        var forms = (plurals[lang] && plurals[lang][v.$p]) || (plurals.en && plurals.en[v.$p]) || { one: v.$p, many: v.$p };
        s = pluralWord(lang, v.n, forms);
      } else if (ours && v.$d !== undefined) {
        s = new Date(v.$d).toLocaleString((v.l && v.l[lang]) || LOCALES[lang] || lang, v.o || undefined);
      } else {
        s = v === null || v === undefined ? '' : String(v);
      }
      return asHtml ? esc(s) : s;
    }

    function fill(tpl, args, asHtml) {
      return tpl.replace(/\{(\w+)\}/g, function (whole, name) {
        if (!args || !Object.prototype.hasOwnProperty.call(args, name)) return whole;
        var out = resolve(args[name], asHtml);
        return asHtml && name === 'href' && !SAFE_HREF.test(resolve(args[name], false)) ? '' : out;
      });
    }

    function revive(args) {
      if (!args) return null;
      var out = {};
      Object.keys(args).forEach(function (k) {
        var v = args[k];
        if (v && typeof v === 'object' && v.$t !== undefined) out[k] = new Msg(v.$t, revive(v.$a));
        else if (v && typeof v === 'object' && (v.$p !== undefined || v.$d !== undefined)) out[k] = made(v);
        else out[k] = v;
      });
      return out;
    }

    // What the stamp keeps of an arg: a message, plural or date the layer made,
    // or else the text it reads as now. An object from data written as is would
    // be read back by repaint() as a message, and render as one.
    function stampable(v) {
      if (isMsg(v)) return v.args ? { $t: v.key, $a: stampArgs(v.args) } : { $t: v.key };
      if (v && typeof v === 'object') return madeArgs.has(v) ? v : String(v);
      return v;
    }
    function stampArgs(args) {
      var out = {};
      Object.keys(args).forEach(function (k) { out[k] = stampable(args[k]); });
      return out;
    }
    function argsJson(args) { return args ? JSON.stringify(stampArgs(args)) : null; }

    function stamp(el, attrName, msg) {
      el.setAttribute(attrName, msg.key);
      var json = argsJson(msg.args);
      if (json) el.setAttribute(attrName + '-args', json);
      else el.removeAttribute(attrName + '-args');
    }

    function Msg(key, args) {
      this.key = key;
      this.args = args || null;
      Object.freeze(this);
    }
    Msg.prototype[BRAND] = true;
    Msg.prototype.isHtml = function () { var v = lookup(this.key); return v !== null && HTML_TAG.test(v); };
    Msg.prototype.plainText = function () {
      var s = fill(template(this.key), this.args, false);
      return this.isHtml() ? s.replace(new RegExp(HTML_TAG.source, 'gi'), '') : s;
    };
    // The markup inside the node: the text escaped, or an HTML message's own
    // markup with only its arguments escaped.
    Msg.prototype.inner = function () {
      return this.isHtml() ? fill(template(this.key), this.args, true) : esc(this.plainText());
    };
    Msg.prototype.html = function (tag, attrs) {
      tag = tag || 'span';
      var json = argsJson(this.args);
      var out = '<' + tag + ' data-i18n="' + esc(this.key) + '"' + (json ? ' data-i18n-args="' + esc(json) + '"' : '');
      Object.keys(attrs || {}).forEach(function (name) {
        var v = attrs[name];
        if (v === false || v === null || v === undefined) return;
        out += v === true ? ' ' + name : ' ' + name + '="' + esc(v) + '"';
      });
      return out + '>' + this.inner() + '</' + tag + '>';
    };
    Msg.prototype.attr = function (name) {
      if (ATTRS.indexOf(name) === -1) throw new Error('i18n: repaint does not know the attribute "' + name + '"');
      var json = argsJson(this.args);
      return ' ' + name + '="' + esc(this.plainText()) + '" data-i18n-' + name + '="' + esc(this.key) + '"'
        + (json ? ' data-i18n-' + name + '-args="' + esc(json) + '"' : '');
    };
    Msg.prototype.paint = function (el) {
      if (this.isHtml()) el.innerHTML = this.inner();
      else el.textContent = this.plainText();
      stamp(el, 'data-i18n', this);
      return el;
    };
    Msg.prototype.paintAttr = function (el, name) {
      if (ATTRS.indexOf(name) === -1) throw new Error('i18n: repaint does not know the attribute "' + name + '"');
      el.setAttribute(name, this.plainText());
      stamp(el, 'data-i18n-' + name, this);
      return el;
    };
    Msg.prototype.toJSON = function () { return this.args ? { $t: this.key, $a: this.args } : { $t: this.key }; };
    Msg.prototype.toString = function () { leak(this.key, 'toString'); return this.plainText(); };
    Msg.prototype.valueOf = function () { leak(this.key, 'toString'); return this.plainText(); };
    STRING_USES.forEach(function (name) {
      Msg.prototype[name] = function () {
        leak(this.key, name);
        var s = this.plainText();
        return s[name].apply(s, arguments);
      };
    });

    function fromStamp(key, json) {
      return new Msg(key, json ? revive(JSON.parse(json)) : null);
    }

    function repaint(root) {
      Array.prototype.forEach.call(root.querySelectorAll('[data-i18n]'), function (el) {
        var m = fromStamp(el.getAttribute('data-i18n'), el.getAttribute('data-i18n-args'));
        if (m.isHtml()) el.innerHTML = m.inner();
        else el.textContent = m.plainText();
      });
      ATTRS.forEach(function (name) {
        Array.prototype.forEach.call(root.querySelectorAll('[data-i18n-' + name + ']'), function (el) {
          var m = fromStamp(el.getAttribute('data-i18n-' + name), el.getAttribute('data-i18n-' + name + '-args'));
          el.setAttribute(name, m.plainText());
        });
      });
      if (titleMsg && doc) doc.title = titleMsg.plainText();
    }

    return {
      t: function (key, args) { return new Msg(key, args); },
      plural: function (n, key) { return made({ $p: key, n: n }); },
      // `locales` names a locale per language where the default one reads
      // wrong for that spot ({ en: 'en-GB' } for a day-first date).
      date: function (value, options, locales) {
        var arg = { $d: value instanceof Date ? value.getTime() : value, o: options || null };
        if (locales) arg.l = locales;
        return made(arg);
      },
      lang: function () { return lang; },
      locale: function () { return LOCALES[lang] || lang; },
      setLang: function (l) { lang = l; },
      setTitle: function (msg) {
        titleMsg = msg;
        if (doc) doc.title = msg.plainText();
      },
      repaint: repaint,
      fromStamp: fromStamp,
    };
  }

  return { create: create, isMsg: isMsg };
})();

if (typeof module !== 'undefined' && module.exports) {
  module.exports = I18nMsg;
}
