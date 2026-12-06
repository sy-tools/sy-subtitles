from tests import libass_frame


def test_libass_is_looked_for_where_homebrew_puts_it(monkeypatch):
    monkeypatch.setattr(libass_frame.ctypes.util, "find_library", lambda name: None)
    candidates = libass_frame._candidates()
    assert "/opt/homebrew/lib/libass.dylib" in candidates
    assert "/usr/local/lib/libass.dylib" in candidates


def test_what_find_library_names_is_tried_first(monkeypatch):
    monkeypatch.setattr(libass_frame.ctypes.util, "find_library", lambda name: "libass.found")
    assert libass_frame._candidates()[0] == "libass.found"
