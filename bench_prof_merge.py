"""Experiment only: merge the per-worker Playwright call profiles and print them."""

import collections
import glob
import json

t, n, phase = collections.Counter(), collections.Counter(), collections.Counter()
for f in glob.glob("prof-gw*.json"):
    with open(f) as fh:
        d = json.load(fh)
    t.update(d["t"])
    n.update(d["n"])
    phase.update(d["phase"])
total = sum(phase.values())
print(
    f"PROF phases: {dict((k, round(v, 1)) for k, v in phase.items())} total={total:.1f}s playwright={sum(t.values()):.1f}s"
)
for k, v in t.most_common(30):
    print(f"PROF {v:8.1f}s {100 * v / total:5.1f}% n={n[k]:6d} avg={1000 * v / n[k]:7.1f}ms {k}")
