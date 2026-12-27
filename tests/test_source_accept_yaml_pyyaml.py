"""The SPA writes a talk's source_check declarations into meta.yaml
(site/js/source_accept_yaml.js); the checker reads them with PyYAML. Both
must read the same thing, for any text a finding can hold."""

import json
import shutil
import subprocess
from pathlib import Path

import pytest
import yaml

from tools.source_check import MIN_DECLARED_WORDS, _declarations, tokens

ROOT = Path(__file__).resolve().parent.parent
MODULE = ROOT / "site" / "js" / "source_accept_yaml.js"

pytestmark = pytest.mark.skipif(shutil.which("node") is None, reason="node is not installed")

META = "title: A talk\ndate: '1986-07-12'\nvideos:\n- slug: Talk\n  video_ref: r2xxxx\n\nsubtitle_omit:\n- '(сміх)'\n"

TEXTS = [
    "Public Porgram, day 2, Munich, Germany, 12-07-1986",
    'She said: "no" # and this is not a comment',
    "- a leading dash: and a colon",
    "it's a quote ' and a backslash \\ too",
    "Я схиляюся перед усіма шукачами Істини.",
    "tab\tand … ellipsis — dash",
    "true",
    "12-07-1986",
    ("word " * 60).strip()[:199] + "…",
    "control \x7f and \x85 next \x9f line \ufffe end",
]


def apply_in_node(meta, pkg):
    script = (
        "const m = require(process.argv[1]);"
        "const input = JSON.parse(require('fs').readFileSync(0, 'utf8'));"
        "process.stdout.write(m.applySourceAcceptPackage(input.meta, input.pkg));"
    )
    done = subprocess.run(
        ["node", "-e", script, str(MODULE)],
        input=json.dumps({"meta": meta, "pkg": pkg}),
        capture_output=True,
        text=True,
        check=True,
    )
    return done.stdout


def declaration(text, reason):
    return {"kind": "not_in_video", "text": text, "reason": reason, "by": "tester", "by_id": 42}


@pytest.mark.parametrize("text", TEXTS)
def test_pyyaml_reads_what_the_spa_wrote(text):
    entry = declaration(text, text)
    out = apply_in_node(META, {"accept": [entry], "revoke": []})
    doc = yaml.safe_load(out)
    assert doc.pop("source_check") == {"accept": [entry]}
    assert doc == yaml.safe_load(META)


def test_the_checker_honours_every_declaration_the_spa_wrote():
    entries = [declaration(text, "reason " + str(i)) for i, text in enumerate(TEXTS)]
    out = apply_in_node(META, {"accept": entries, "revoke": []})
    usable, notes = _declarations(yaml.safe_load(out)["source_check"])
    short = [entry["text"] for entry in entries if len(tokens(entry["text"])) < MIN_DECLARED_WORDS]
    assert [d.text for d in usable] == [entry["text"] for entry in entries if entry["text"] not in short]
    assert len(notes) == len(short)
    assert {(d.by, d.by_id) for d in usable} == {("tester", 42)}


def test_a_revocation_removes_what_pyyaml_reads_back():
    entries = [declaration(text, "r") for text in TEXTS[:3]]
    added = apply_in_node(META, {"accept": entries, "revoke": []})
    revoke = [{"kind": "not_in_video", "video": None, "text": TEXTS[1]}]
    out = apply_in_node(added, {"accept": [], "revoke": revoke})
    assert [e["text"] for e in yaml.safe_load(out)["source_check"]["accept"]] == [TEXTS[0], TEXTS[2]]


def js_tokens(texts):
    script = (
        "const m = require(process.argv[1]);"
        "const texts = JSON.parse(require('fs').readFileSync(0, 'utf8'));"
        "process.stdout.write(JSON.stringify(texts.map(m.sourceTokens)));"
    )
    state = ROOT / "site" / "js" / "source_accept_state.js"
    done = subprocess.run(
        ["node", "-e", script, str(state)], input=json.dumps(texts), capture_output=True, text=True, check=True
    )
    return json.loads(done.stdout)


def test_the_spa_counts_words_as_the_checker_does():
    texts = [
        *TEXTS,
        "It’s <i>Shri</i> Mataji",
        "Матаджі́ {\\i1}x{\\i0}",
        "uh, yes.",
        "don't_stop 3rd",
        "Café naïve Ⅻ ﬁne",
    ]
    assert js_tokens(texts) == [tokens(text) for text in texts]
