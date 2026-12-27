// Whether a failed content (SRT/transcript) load is an offline situation.

function isOfflineError(err, online) {
  if (online === false) return true;
  // fetch() itself rejects with a status-less TypeError on a network failure;
  // an HTTP error or a parse error is not offline.
  return !!err && err.name === 'TypeError' && err.status == null;
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { isOfflineError: isOfflineError };
}
