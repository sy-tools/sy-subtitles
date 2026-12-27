// Index search/filter state as ?q= and ?f=. Query params, not the hash: the
// router strips the hash on the index but preserves location.search, so every
// unrelated param (?branch=) must round-trip untouched.

// 'mine' matches nothing when signed out.
var INDEX_FILTERS = ['all', 'needs-review', 'in-review', 'pending', 'approved', 'mine',
  'op-all', 'op-new', 'op-pipeline', 'op-translator', 'op-review', 'op-qa', 'op-ready', 'op-delivered',
  'op-attention'];

function _params(search) {
  try {
    return new URLSearchParams(search || '');
  } catch (_) {
    return new URLSearchParams();
  }
}

function readIndexQuery(search) {
  return _params(search).get('q') || '';
}

// null means "fall back to the saved/default filter".
function readIndexFilter(search) {
  var f = _params(search).get('f');
  return f && INDEX_FILTERS.indexOf(f) !== -1 ? f : null;
}

// No leading '?'.
function buildIndexSearch(currentSearch, state) {
  var params = _params(currentSearch);
  var query = (state && state.query) || '';
  var filter = (state && state.filter) || '';
  var defaultFilter = (state && state.defaultFilter) || '';

  if (query) params.set('q', query);
  else params.delete('q');

  if (filter && filter !== defaultFilter && INDEX_FILTERS.indexOf(filter) !== -1) {
    params.set('f', filter);
  } else {
    params.delete('f');
  }

  return params.toString();
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    INDEX_FILTERS: INDEX_FILTERS,
    readIndexQuery: readIndexQuery,
    readIndexFilter: readIndexFilter,
    buildIndexSearch: buildIndexSearch,
  };
}
