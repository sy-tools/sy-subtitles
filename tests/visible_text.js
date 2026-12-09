// Walked character by character rather than with a tag-stripping regex,
// which a nested or broken `<` can slip past.

const ENTITIES = { '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'", '&amp;': '&' };

function visibleText(markup) {
  let out = '';
  let inTag = false;
  for (const ch of String(markup)) {
    if (inTag) {
      if (ch === '>') inTag = false;
    } else if (ch === '<') {
      inTag = true;
    } else {
      out += ch;
    }
  }
  return out.replace(/&(?:lt|gt|quot|#39|amp);/g, (e) => ENTITIES[e]);
}

module.exports = { visibleText };
