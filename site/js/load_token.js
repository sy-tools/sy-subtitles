'use strict';
// Every mode/language/video switch bumps a token; async callbacks bail when
// theirs is no longer current, so a late fetch cannot render the wrong content
// or write edits under the wrong key. The counter is module-global so a token
// from a replaced state object never matches its successor.

var _loadCounter = 0;

function bumpLoadToken(state) {
  state._loadToken = ++_loadCounter;
  return state._loadToken;
}

function isCurrentLoad(state, token) {
  return !!state && state._loadToken === token;
}

// Hash-less Vimeo embeds have no query string.
function withQueryParam(url, param) {
  return url + (url.indexOf('?') >= 0 ? '&' : '?') + param;
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { bumpLoadToken: bumpLoadToken, isCurrentLoad: isCurrentLoad, withQueryParam: withQueryParam };
}
