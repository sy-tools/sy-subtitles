// A view header's pick: the select in its title (.view-header__pick), shown
// only while there is something to pick.
//
// An option may spell the title's name out itself ("Talk [transcript]") or
// name something else ("Video [subtitles]"); the first kind carries
// data-repeats-name. While such an option is the chosen one of a pick that
// shows, the title is .named-by-pick, and the phone layout drops the name
// rather than say it twice. The mark has to follow both the pick's visibility
// and the choice, or the header ends up naming nothing: so the pick is shown
// and hidden through setHeaderPick, and markHeaderPick is called wherever the
// chosen option is set.
function markHeaderPick(select) {
  var chosen = select.options[select.selectedIndex];
  var named = select.style.display !== 'none' && !!chosen && chosen.hasAttribute('data-repeats-name');
  select.parentNode.classList.toggle('named-by-pick', named);
}

function setHeaderPick(select, shown) {
  select.style.display = shown ? '' : 'none';
  markHeaderPick(select);
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { setHeaderPick, markHeaderPick };
}
