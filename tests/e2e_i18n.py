"""Browser tests fail when the page uses a translated message as a string.

A message (site/js/i18n_msg.js) that is concatenated, escaped or `.replace`d
loses its key, and the text it became stays in the old language on the next
switch. Production reads on with the text; every browser test is where such a
leak is heard. The page reports it through this binding — out of the page, so
neither a try/catch in the app nor the page closing before the test ends can
swallow it.
"""

BINDING = "__syI18nLeak"


class I18nGuard:
    def __init__(self):
        self.leaks = []

    def _on_leak(self, _source, leak):
        stack = [line.strip() for line in str(leak.get("stack", "")).splitlines()[2:5]]
        self.leaks.append(f'"{leak.get("key")}" used as a string ({leak.get("use")}) at ' + " < ".join(stack))

    def attach(self, context):
        context.expose_binding(BINDING, self._on_leak)


I18N = I18nGuard()
