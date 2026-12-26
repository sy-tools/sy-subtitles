// What the app's markup does when pressed, typed into or hovered: an element
// names an action, never code. The policy refuses inline on*= handlers
// (script-src-attr 'none'), so a control says data-action="name" for a click,
// data-action-<event>="name" for any other event, and data-arg="..." for the
// one literal its action takes. An argument is data: nothing here turns a
// string into code.

var UiActions = (function () {
  // Heard on the document as they bubble, so an action runs as a listener on
  // its own element would: after the listeners below it, one of which may stop
  // propagation to shield it (a dropdown row inside its toggle), and before the
  // app's own document listeners, which are added after install().
  var BUBBLING = ['click', 'change', 'input', 'keydown', 'submit', 'pointerdown'];
  // These never bubble, so they are heard on their way down, and only on the
  // element the event is about.
  var TARGET_ONLY = ['pointerenter', 'pointerleave'];

  function attributeFor(type) {
    return type === 'click' ? 'data-action' : 'data-action-' + type;
  }

  function pathOf(event) {
    if (event.composedPath) return event.composedPath();
    var path = [];
    for (var el = event.target; el; el = el.parentNode) path.push(el);
    return path;
  }

  function dispatcher(actions, onMissing) {
    return function (event) {
      var attr = attributeFor(event.type);
      var path = TARGET_ONLY.indexOf(event.type) === -1 ? pathOf(event) : [event.target];
      for (var i = 0; i < path.length; i++) {
        var el = path[i];
        var name = el && el.getAttribute ? el.getAttribute(attr) : null;
        if (!name) continue;
        if (Object.prototype.hasOwnProperty.call(actions, name)) actions[name](el, event);
        else onMissing(name, event.type);
        // An action that stops propagation keeps the event from every listener
        // above its element, the document's own included.
        if (event.cancelBubble) {
          event.stopImmediatePropagation();
          return;
        }
      }
    };
  }

  function install(doc, actions, onMissing) {
    var dispatch = dispatcher(actions, onMissing);
    BUBBLING.forEach(function (type) { doc.addEventListener(type, dispatch); });
    TARGET_ONLY.forEach(function (type) { doc.addEventListener(type, dispatch, true); });
  }

  // SPA methods an action of the same name calls as it is, with the element's
  // data-arg when it has one.
  var SPA_CALLS = [
    'addMarkOrEdit', 'burnFullVideo', 'clearAll', 'closeClipPanel', 'closeHelp',
    'closeShareTip', 'copyMarkers', 'copyShareLink', 'createClip', 'createPreviewIssue',
    'createReviewIssue', 'dismissStale', 'downloadSrt', 'filterTalks', 'ghAccountMenu',
    'ghLogin', 'markerChipClick', 'onClipInput', 'onSyncBtnClick', 'openClipPanel',
    'openEditor', 'openFramePreview', 'openHelp', 'openPreviewEditor', 'refreshManifest',
    'retryIndex', 'revertAllEdits', 'setClipFromPlayer', 'setPreviewMode', 'syncChipClick',
    'toggleBranches', 'toggleExperiments', 'toggleExpert', 'toggleExportMenu', 'toggleFullscreen',
    'toggleHelpAdmin', 'toggleOperator', 'togglePrefsMenu', 'toggleShareMenu',
    'toggleTypoHints', 'unfoldHelp'
  ];

  // `spa` returns the app's SPA object when an action runs: it is defined by the
  // page's own script, which runs after this file.
  function appActions(spa) {
    var actions = {};
    SPA_CALLS.forEach(function (name) {
      actions[name] = function (el) {
        var api = spa();
        return el.hasAttribute('data-arg') ? api[name](el.getAttribute('data-arg')) : api[name]();
      };
    });
    actions.closeFramePreview = function (el) { spa().closeFramePreview(el.getAttribute('data-arg') === 'true'); };
    actions.switchScreen = function (el, e) { spa().switchScreen(e, el.getAttribute('data-arg')); };
    actions.switchPreviewVideo = function (el) { spa().switchPreviewVideo(el.value); };
    actions.switchReviewMode = function (el) {
      spa().switchReviewMode(el.value, el.options[el.selectedIndex].dataset.video);
    };
    actions.setBurnBelow = function (el) { spa().setBurnBelow(el.checked); };
    actions.videoItemAction = function (el, e) { spa().videoItemAction(e); };
    actions.burnMakeHover = function (el, e) { spa().burnMakeHover(e, e.type === 'pointerenter'); };
    // The handle is the element, not the listener's node (the document), so
    // the drag captures the pointer on the head the press began on.
    actions.clipPanelDragStart = function (el, e) { spa().clipPanelDragStart(e, el); };
    // A role="button" that is not a <button> gets no click from Enter or Space.
    actions.toggleTranscriptDropdown = function (el, e) {
      if (e.type === 'keydown') {
        if (e.key !== 'Enter' && e.key !== ' ') return;
        e.preventDefault();
      }
      spa().toggleTranscriptDropdown(el.getAttribute('data-arg'));
    };
    actions.submitAddTalk = function (el, e) {
      if (spa().submitAddTalk() === false) e.preventDefault();
    };
    // A bookmarklet runs from the bookmarks bar on another site; pressed here
    // its javascript: href would be refused by the policy, silently.
    actions.bookmarkletOnPage = function (el, e) {
      e.preventDefault();
      spa().bookmarkletOnPage(el.getAttribute('data-arg'));
    };
    // Only a press on the backdrop itself, not on the sheet it holds.
    actions.helpBesideSheet = function (el, e) {
      if (e.target === el) spa().helpBesideSheet();
    };
    return actions;
  }

  return {
    BUBBLING: BUBBLING,
    TARGET_ONLY: TARGET_ONLY,
    attributeFor: attributeFor,
    dispatcher: dispatcher,
    install: install,
    appActions: appActions
  };
})();

if (typeof module !== 'undefined' && module.exports) {
  module.exports = UiActions;
} else {
  UiActions.install(document, UiActions.appActions(function () { return window.SPA; }), function (name, type) {
    console.error('[ui_actions] no action "' + name + '" for ' + type);
  });
}
