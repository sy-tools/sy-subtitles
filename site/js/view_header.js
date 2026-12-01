// A view header's pick: the select in its title (.view-header__pick), shown
// only while there is something to pick. The phone layout reads .has-pick off
// the title to drop the part of the name the pick says again, so showing the
// pick and marking the title are one step — set through here, never apart.
function setHeaderPick(select, shown) {
  select.style.display = shown ? '' : 'none';
  select.parentNode.classList.toggle('has-pick', shown);
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { setHeaderPick };
}
