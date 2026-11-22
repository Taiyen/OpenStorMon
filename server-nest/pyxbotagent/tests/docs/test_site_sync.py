"""The manual is read from the website's source repository the way the site serves it, and two syncs of the same site
write the same bytes."""

from __future__ import annotations

import importlib.util
import json
import os
import re
import subprocess

import pytest

from pyxbotagent.docs.site_sync import (MAX_PICTURE_WIDTH, compare_docs, shrink, sync_site, to_markdown,
                                         write_docs)

from .conftest import XBOT

PNG = b"\x89PNG\r\n\x1a\n" + b"\0" * 300
BODY = "<p>" + "Open Settings, choose the device and press Test until it says OK. " * 4 + "</p>"


def _git(repo, *args, date="2026-03-04T10:00:00"):
    env = {**os.environ, "GIT_AUTHOR_DATE": date, "GIT_COMMITTER_DATE": date, "GIT_CONFIG_GLOBAL": "/dev/null",
           "GIT_CONFIG_SYSTEM": "/dev/null"}
    subprocess.run(["git", "-C", str(repo), "-c", "user.name=t", "-c", "user.email=t@t", *args], env=env, check=True,
                   capture_output=True)


def _write(root, files):
    for name, text in files.items():
        path = root / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(text if isinstance(text, bytes) else text.encode("utf-8"))


def _wrapper(template, content=""):
    second = f', "{content}"' if content else ""
    return f'<?php\n$title = "x";\nget_template( "{template}"{second} );\n?>\n'


@pytest.fixture
def site(tmp_path):
    root = tmp_path / "site"
    _write(root, {
        "templates/sidebar-documentation.php":
            '<a href="/alerting.php">A</a><a class="empty" href="">Group</a><a href="/ldap.php">L</a>'
            '<a href="/server/VMware/VMware-monitoring.php">V</a><a href="/blog.php">B</a>',
        "templates/sidebar-installation.php": '<a href="/install-tiny.php">I</a><a href="https://other.example/x">X</a>',
        "templates/documentation.php": '<div class="docs-content"><?php get_content( $content ); ?></div>',
        "templates/page.php": "<div><?php get_content( $content ); ?></div>",
        "xormon-caddy-backup": "redir /VMware-monitoring.php /server/VMware/VMware-monitoring.php\n",
        "alerting.php": _wrapper("documentation"),
        "content/documentation/alerting.htm":
            f'<h1>Alerting</h1>{BODY}<a href="/pics/alert.png"><img src="/pics/alert.png" alt="Alert setup"></a>'
            '<img src="/pics/gone.png" alt="Gone">',
        "ldap.php": '<?php header("HTTP/1.1 301 Moved Permanently"); header("Location: https://xormon.com/users.php#ldap"); ?>',
        "users.php": _wrapper("documentation"),
        "content/documentation/users.htm": f"<h1>Users</h1>{BODY}",
        "server/VMware/VMware-monitoring.php": _wrapper("documentation", "server/VMware/VMware-monitoring"),
        "server/VMware/content/server/VMware/VMware-monitoring.htm": f"<h1>VMware</h1>{BODY}",
        "blog.php": _wrapper("page"),
        "content/blog.htm": f"<h1>Blog</h1>{BODY}",
        "install-tiny.php": _wrapper("documentation"),
        "content/installation/install-tiny.htm": "<p>Soon.</p>",
        "pics/alert.png": PNG,
    })
    _git(root, "init", "-q")
    _git(root, "add", "-A")
    _git(root, "commit", "-qm", "site")
    return root


@pytest.fixture
def app(tmp_path):
    root = tmp_path / "app"
    _write(root, {"ui-react/src/help.ts": "const a = 'https://www.xormon.com/VMware-monitoring.php#setup';\n"
                                          "const b = 'https://xormon.com/missing-page.php';\n"})
    _git(root, "init", "-q")
    _git(root, "add", "-A")
    _git(root, "commit", "-qm", "app")
    return root


def _cli():
    spec = importlib.util.spec_from_file_location("refresh_docs", XBOT / "tools" / "refresh_docs.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def test_menu_pages_redirects_and_app_links_resolve_to_their_content(site, app):
    synced = sync_site(site, app)
    by_url = {entry["url"]: entry for entry in synced.manifest["pages"]}
    assert set(by_url) == {"https://xormon.com/alerting.php", "https://xormon.com/ldap.php",
                           "https://xormon.com/server/VMware/VMware-monitoring.php"}
    # the PHP redirect stub is followed (the Users page, under the title the manual knows it by), the web server's
    # redirect makes the app's link an alias
    assert "# AD / LDAP\n\nUsers\n\n" in synced.pages[by_url["https://xormon.com/ldap.php"]["file"]]
    assert by_url["https://xormon.com/server/VMware/VMware-monitoring.php"]["aliases"] == [
        "https://xormon.com/VMware-monitoring.php"]
    skipped = dict(synced.skipped)
    assert skipped["https://xormon.com/blog.php"].startswith("not a documentation page")
    assert skipped["https://xormon.com/install-tiny.php"] == "too little content"
    assert skipped["https://xormon.com/missing-page.php"] == "no such page in the site (linked from the app)"
    assert all(entry["internal"] is False for entry in synced.manifest["pages"])


def test_pages_are_dated_by_the_site_history_and_pictures_copied_from_it(site, app):
    synced = sync_site(site, app)
    page = synced.pages["pages/alerting.md"]
    assert page.startswith("---\ntitle: Alerting\nsource: https://xormon.com/alerting.php\nfetched: 2026-03-04\n")
    assert "[![Alert setup](https://xormon.com/pics/alert.png)](https://xormon.com/pics/alert.png)" in page
    assert synced.manifest["synced_at"] == synced.manifest["source_generated"] == "2026-03-04"
    assert [one["file"] for one in synced.images["images"]] == ["alert.png"]
    assert synced.pics == {"alert.png": PNG}  # not a real picture: shipped as it is
    assert any("gone.png" in note for note in synced.notes)


def test_a_known_page_keeps_its_file_name_and_is_cited_where_it_shows_itself(site, app):
    previous = {"pages": [{"file": "pages/vmware-monitoring.md", "url": "https://xormon.com/VMware-monitoring.php",
                           "aliases": []}]}
    files = {entry["url"]: entry for entry in sync_site(site, app, previous).manifest["pages"]}
    # the old address only redirects: the page is cited by the address that shows it, under its old file name
    entry = files["https://xormon.com/server/VMware/VMware-monitoring.php"]
    assert entry["file"] == "pages/vmware-monitoring.md"
    assert entry["aliases"] == ["https://xormon.com/VMware-monitoring.php"]


def test_two_syncs_write_the_same_bytes_and_a_site_change_shows(tmp_path, site, app):
    docs = tmp_path / "docs"
    write_docs(sync_site(site, app), docs)
    assert compare_docs(sync_site(site, app), docs) == {"added": [], "changed": [], "removed": []}
    (docs / "stale.md").write_text("old", encoding="utf-8")
    _write(site, {"content/documentation/users.htm": f"<h1>Users</h1>{BODY}<p>New paragraph about groups.</p>"})
    _git(site, "commit", "-qam", "users", date="2026-05-06T10:00:00")
    synced = sync_site(site, app)
    assert compare_docs(synced, docs) == {"added": [], "changed": ["MANIFEST.json", "pages/ldap.md"],
                                          "removed": ["stale.md"]}
    assert synced.manifest["source_generated"] == "2026-05-06"


def test_the_command_refreshes_then_check_passes_until_the_site_moves(tmp_path, site, app, capsys):
    cli = _cli()
    data = tmp_path / "data"
    base = ["--site", str(site), "--data", str(data), "--app-repo", str(app)]
    assert cli.main(base + ["--check"]) == 1
    assert cli.main(base) == 0
    index = json.loads((data / "docs-index.json").read_text(encoding="utf-8"))
    assert index["page_count"] == 3 and index["source_generated"] == "2026-03-04"
    assert (data / "docs" / "pics" / "alert.png").read_bytes() == PNG
    assert cli.main(base + ["--check"]) == 0
    assert "OK: the manual matches the site" in capsys.readouterr().out
    _write(site, {"content/documentation/alerting.htm": f"<h1>Alerting</h1>{BODY}"})
    _git(site, "commit", "-qam", "alerting")
    assert cli.main(base + ["--check"]) == 1
    assert "BEHIND" in capsys.readouterr().out


def test_in_house_pages_are_carried_over_and_reported_once_the_site_covers_them(tmp_path, site, app):
    folder = tmp_path / "pages-internal"
    _write(folder, {"panels.md": "---\ntitle: Panels\nwritten: 2026-01-03\ncategory: Features\nwatch:\n  - user groups\n"
                                 "---\n\n# Panels\n\nPanels group widgets.\n",
                    "quiet.md": "---\ntitle: Quiet\n---\n\n# Quiet\n\nNo watch list.\n"})
    synced = sync_site(site, app, in_house_dir=folder)
    assert synced.pages["pages-internal/panels.md"] == (folder / "panels.md").read_text(encoding="utf-8")
    entry = next(one for one in synced.manifest["pages"] if one["file"] == "pages-internal/panels.md")
    assert (entry["url"], entry["internal"], entry["title"]) == (None, True, "Panels")
    assert (synced.manifest["fetched"], synced.manifest["internal"]) == (3, 2)
    assert synced.manifest["source_generated"] == "2026-03-04"  # the site's date, not the in-house pages'
    assert synced.covered == ["pages-internal/quiet.md names no watch: phrases, so nobody can tell when the site "
                              "covers it"]
    _write(site, {"content/documentation/users.htm": f"<h1>Users</h1>{BODY}<h2>User groups</h2>{BODY}"})
    _git(site, "commit", "-qam", "groups")
    assert sync_site(site, app, in_house_dir=folder).covered[0] == (
        'pages-internal/panels.md: the site now has "User groups" in pages/ldap.md; can ours go?')


def test_a_wide_picture_is_shrunk_the_same_way_every_time():
    import io

    from PIL import Image

    out = io.BytesIO()
    Image.radial_gradient("L").resize((2560, 1440)).convert("RGB").save(out, "PNG")
    original = out.getvalue()
    small = shrink(original)
    assert len(small) < len(original) and shrink(original) == small
    assert Image.open(io.BytesIO(small)).size == (MAX_PICTURE_WIDTH, 720)
    assert shrink(PNG) == PNG


def test_tab_panes_become_sections_named_by_their_tab():
    tabs = []
    markdown = to_markdown(
        '<p>Backup</p><div id="tabs"><ul><li><a href="#Veeam"><span></span>Veeam ONE</a></li>'
        '<li><a href="#TSM"><span>IBM TSM</span></a></li></ul>'
        '<div id="TSM"><h4>Connectivity</h4><p>Port 1500.</p></div>'
        '<div id="Veeam"><h4>Connectivity</h4><p>Port 1239.</p></div></div>', tabs)
    # in the strip's order (the panes keep the page's), each with the anchor that opens it on the site
    assert tabs == [{"heading": "Veeam ONE", "anchor": "Veeam"}, {"heading": "IBM TSM", "anchor": "TSM"}]
    assert "## IBM TSM\n\n#### Connectivity\n\nPort 1500." in markdown
    assert "## Veeam ONE\n\n#### Connectivity\n\nPort 1239." in markdown
    assert "(#Veeam)" not in markdown  # the tab strip is no content


def test_the_tabs_reach_the_manifest(site, app):
    _write(site, {"content/documentation/alerting.htm":
                  f'<h1>Alerting</h1><div id="tabs"><ul><li><a href="#e">Event</a></li></ul><div id="e">{BODY}</div>'
                  "</div>"})
    _git(site, "commit", "-qam", "tabs")
    entry = next(one for one in sync_site(site, app).manifest["pages"] if one["file"] == "pages/alerting.md")
    assert entry["tabs"] == [{"heading": "Event", "anchor": "e"}]


def test_the_sites_own_page_heading_is_the_line_under_the_title_not_a_second_title():
    from pyxbotagent.docs.site_sync import _page_text

    def body(title, content):
        text = _page_text(title, "https://xormon.com/x.php", "2026-11-11", "Install", [], content)
        return text.split("---\n\n", 1)[1]

    # the site heads install-backup.php "Backup" since 2026-11: a second top heading would make it every tab's parent
    assert body("Install Backup", "# Backup\n\nTabs on this page: Veeam ONE.\n\n## Veeam ONE\n\nSteps.") == (
        "# Install Backup\n\nBackup\n\nTabs on this page: Veeam ONE.\n\n## Veeam ONE\n\nSteps.\n")
    assert body("Alerting", "# Alerting\n\nSteps.") == "# Alerting\n\nSteps.\n"
    # counterexamples: a page that opens with a lower heading keeps it, a page with no heading gets its title
    assert body("Tags", "## Creating Tags\n\nSteps.") == "## Creating Tags\n\nSteps.\n"
    assert body("Tags", "Steps.") == "# Tags\n\nSteps.\n"


def test_every_tab_of_the_shipped_manual_stands_one_step_under_its_page_title(shipped):
    for chunk in shipped.chunks:
        page = shipped.page_of(chunk)
        # a long passage is split into parts "(1/2)"
        steps = re.sub(r" \(\d+/\d+\)$", "", chunk.heading_path).split(" ▸ ")
        assert steps[0] == page.title, chunk.id
        if any(step in dict(page.tabs) for step in steps[1:]):
            assert shipped.tab_of(chunk) is not None, chunk.id


@pytest.mark.parametrize("question, tab, anchor", [
    ("what connectivity does Veeam ONE monitoring need?", "Veeam ONE", "Veeam"),
    ("how do I add Veritas NetBackup to monitoring?", "Cohesity (Veritas) NetBackup", "VeritasNetBackup")])
def test_an_answer_from_a_page_of_tabs_quotes_and_links_one_tab(shipped, question, tab, anchor):
    from pyxbotagent.docs import look_up

    answer = look_up(shipped, question, k=3)
    assert answer.band == "accept" and answer.pages[0].file == "pages/install-backup.md"
    assert {section["heading"].split(" ▸ ")[1] for section in answer.sections} == {tab}
    url = f"https://xormon.com/install-backup.php#{anchor}"
    assert {section["citation"] for section in answer.sections} == {f"Source: [Install Backup › {tab}]({url})"}


def test_a_page_without_tabs_is_cited_by_its_address_alone(shipped):
    from pyxbotagent.docs import look_up

    answer = look_up(shipped, "How do I add a Synology to monitoring?", k=3)
    assert answer.hits[0]["citation"] == (
        "Source: [Synology Monitoring](https://xormon.com/storage/monitoring/Synology/Synology-monitoring.php)")


def test_a_pane_no_tab_opens_is_left_out_and_text_after_the_tabs_is_no_tab():
    tabs = []
    markdown = to_markdown(
        '<div id="tabs"><ul><li><a href="#a">Linux</a></li></ul>'
        '<div id="a"><h4>Install</h4><p>Run the installer.</p></div>'
        '<div id="hidden"><h4>Windows</h4><p>Never shown.</p></div></div>'
        '<h4>Usage</h4><p>Open the menu.</p>', tabs)
    assert "Never shown" not in markdown and tabs == [{"heading": "Linux", "anchor": "a"}]
    assert markdown.endswith("## Usage\n\nOpen the menu.")


def test_links_are_read_against_the_page_address_and_videos_become_links():
    markdown = to_markdown(
        '<p><a href="Anomaly-alerting.php">anomaly</a> <a href="#sso">SSO</a> <a href="//cdn.example/x">cdn</a>'
        ' <img src="pics/a.png" alt="A"></p>'
        '<iframe src="https://www.youtube.com/embed/abc_D-1?si=x" title="Alerting"></iframe>',
        base="https://xormon.com/storage/monitoring/X/X.php")
    assert "(https://xormon.com/storage/monitoring/X/Anomaly-alerting.php)" in markdown
    assert "(https://xormon.com/storage/monitoring/X/X.php#sso)" in markdown
    assert "(https://cdn.example/x)" in markdown
    assert "(https://xormon.com/storage/monitoring/X/pics/a.png)" in markdown
    assert "[Video: Alerting](https://www.youtube.com/watch?v=abc_D-1)" in markdown


def test_an_anchor_that_cannot_follow_a_hash_as_it_is_gets_no_tab_link():
    tabs = []
    to_markdown('<div id="tabs"><ul><li><a href="#a b">Odd</a></li></ul><div id="a b"><p>Text.</p></div></div>', tabs)
    assert tabs == []


def test_an_answer_that_starts_from_the_introduction_of_a_page_of_tabs_quotes_one_tab(shipped):
    from pyxbotagent.docs import look_up

    answer = look_up(shipped, "how do I monitor Dell PowerStore?", k=3)
    assert answer.band == "accept"
    tabs = {section["heading"].split(" ▸ ")[1] for section in answer.sections if " ▸ " in section["heading"]}
    assert tabs == {"PowerStore"}


def test_nothing_outside_the_site_checkout_is_read(tmp_path, site, app):
    (tmp_path / "outside.php").write_text('<?php get_template( "documentation" ); ?>', encoding="utf-8")
    (site / "escape.php").symlink_to(tmp_path / "outside.php")
    _write(site, {"templates/sidebar-installation.php": '<a href="/escape.php">E</a><a href="/../outside.php">O</a>'})
    _git(site, "add", "-A")
    _git(site, "commit", "-qm", "escape")
    skipped = dict(sync_site(site, app).skipped)
    assert skipped["https://xormon.com/escape.php"] == "no such page in the site"


def test_a_tab_is_quoted_as_its_procedure_not_by_the_note_that_scored_best(shipped):
    from pyxbotagent.docs import look_up

    answer = look_up(shipped, "how do I add a Unity device", k=3)
    steps = [section["heading"].split(" ▸ ", 2)[-1] for section in answer.sections]
    # the prerequisites, the connectivity and the configuration, in page order; the certificate note (the second
    # half of the prerequisites) only if room were left, which it is not
    assert steps == ["Unity", "Prerequisites (1/2)", "Storage connectivity", "XorMon storage configuration"]
    assert sum(len(section["text"].split()) for section in answer.sections) <= shipped.settings.answer_words + 20
