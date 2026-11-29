// A floating panel is clamped fully into the viewport: one whose header is out
// of reach can be neither dragged back nor closed. A panel larger than the
// viewport pins its top-left corner, where the header is, to the margin.
(function (root) {
  'use strict';

  // When the panel cannot fit with both margins the near limit wins: that is
  // the end the header is at.
  function clampAxis(pos, size, viewport, margin, near) {
    var far = viewport - size - margin;
    if (far < near) return near;
    return Math.min(far, Math.max(near, pos));
  }

  // `topInset`: the page's fixed bar sits in a layer above the panel and would
  // hide its header and close button.
  function clampPanelPosition(left, top, width, height, viewportWidth, viewportHeight,
                              margin, topInset) {
    var top0 = margin + (topInset > 0 ? topInset : 0);
    return {
      left: Math.round(clampAxis(left, width, viewportWidth, margin, margin)),
      top: Math.round(clampAxis(top, height, viewportHeight, margin, top0))
    };
  }

  function defaultPanelPosition(width, viewportWidth, top, margin) {
    return { left: Math.max(margin, viewportWidth - width - margin), top: top };
  }

  // The obstacle (the export menu) lives in the sticky header's stacking
  // context and can never rise above the panel, so the panel moves: left of it
  // first, then below; below wins when neither clears it.
  function panelClearOf(panel, obstacle, viewportWidth, viewportHeight, margin, topInset) {
    function overlaps(left, top) {
      return left < obstacle.right && left + panel.width > obstacle.left
        && top < obstacle.bottom && top + panel.height > obstacle.top;
    }
    if (!overlaps(panel.left, panel.top)) return { left: panel.left, top: panel.top };
    var sideways = clampPanelPosition(obstacle.left - panel.width - margin, panel.top,
                                      panel.width, panel.height, viewportWidth, viewportHeight,
                                      margin, topInset);
    if (!overlaps(sideways.left, sideways.top)) return sideways;
    return clampPanelPosition(panel.left, obstacle.bottom + margin,
                              panel.width, panel.height, viewportWidth, viewportHeight,
                              margin, topInset);
  }

  var api = {
    clampPanelPosition: clampPanelPosition,
    defaultPanelPosition: defaultPanelPosition,
    panelClearOf: panelClearOf
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else Object.keys(api).forEach(function (k) { root[k] = api[k]; });
})(typeof window !== 'undefined' ? window : this);
