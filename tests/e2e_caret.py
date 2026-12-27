def caret_to_end(page):
    """The caret of the field that has focus goes after its last character.

    Through the selection, not with the End key: on macOS that key scrolls the
    page, and moves the caret only when the page has nowhere left to scroll
    (tests/test_e2e_caret.py).
    """
    page.evaluate(
        """() => {
          const field = document.activeElement;
          if (!field.isContentEditable) throw new Error('no editable field has focus');
          const selection = getSelection();
          selection.selectAllChildren(field);
          selection.collapseToEnd();
        }"""
    )
