import json
from pathlib import Path

from tests.spa_sources import (
    SITE,
    index_html,
    loaded_script_paths,
    own_script_paths,
    page_with_own_code,
    sources_mentioning,
    spa_sources,
)

# One page for both readers (tests/test_spa_sources.js takes the same file).
PAGE = json.loads((Path(__file__).parent / "fixtures" / "loaded_scripts_page.json").read_text(encoding="utf-8"))


def test_loaded_scripts_are_read_from_the_script_tags_in_order():
    assert loaded_script_paths("\n".join(PAGE["html"])) == PAGE["loaded"]


def test_the_real_page_gives_index_html_then_every_script_it_loads():
    sources = spa_sources()
    names = [name for name, _ in sources]

    assert names[0] == "index.html"
    assert len(names) > 10, "parsed the script tags"
    assert names[1:] == loaded_script_paths(sources[0][1])
    assert all(text for _, text in sources)
    assert not [name for name in names[1:] if not (SITE / name).is_file()]


def test_the_page_s_own_code_is_the_app_body_and_the_instances_built_from_its_globals():
    assert own_script_paths(index_html()) == [
        "js/preview_resizers_init.js",
        "js/sync_player_init.js",
        "js/burn_driver_init.js",
        "js/app.js",
    ]


def test_the_page_s_own_code_is_written_out_after_its_tag_and_nothing_else_is():
    page = page_with_own_code()
    app = (SITE / "js" / "app.js").read_text("utf-8")
    assert '<script src="js/app.js"></script>\n' + app in page
    assert '<script src="js/sync_player.js"></script>\n<script src="js/sync_player_init.js"></script>' in page
    assert len(page) == len(index_html()) + sum(
        len((SITE / name).read_text("utf-8")) + 1 for name in own_script_paths(index_html())
    )


def test_sources_are_searched_minus_the_modules_excused():
    assert sources_mentioning("function getOverallStatus") == ["js/pipeline_stages.js"]
    assert sources_mentioning("function getOverallStatus", except_=("js/pipeline_stages.js",)) == []
