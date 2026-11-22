"""Brings the manual into data/docs/ straight from the xormon.com website's source repository (webs/xormon.com).

Which pages: everything in the site's Documentation and Installation side menus, plus every xormon.com page the
application itself links to (its "?" help icons). Each page is found the way the site's PHP finds it: the wrapper
names a template and a content file, a redirect stub is followed, and the content file's HTML is converted with the
same converter the July 2026 fetch used, except that the panes of a tab box get their tab's name as a heading (the
site shows one tab at a time). Pictures are copied from the repository's pics/, nothing is downloaded, and shrunk the
way the site's CDN shrinks them (the originals are twice the size). In-house pages (pages-internal/, for features the
site does not document) are carried over unchanged; each names in its front matter (`watch:`) the headings that
would mean the site now covers it, and a sync reports such a heading. Every page, in-house ones too, goes through
redact.py before its bytes are hashed, so a secret the website publishes does not reach the shipped manual.

Dates come from the site's git history (the last commit that touched a page), never from the clock, so two syncs of
the same site write the same bytes."""

from __future__ import annotations

import glob
import hashlib
import json
import re
import shutil
import subprocess
from dataclasses import dataclass, field
from pathlib import Path
from urllib.parse import unquote

from .redact import redact

__all__ = ["SyncError", "Synced", "sync_site", "write_docs", "compare_docs", "app_links", "menu_links"]

SITE = "https://xormon.com"
MANIFEST_VERSION = "docs-kb-manifest/1"
IMAGES_VERSION = "docs-images/1"
SOURCE_LABEL = "xormon.com website source"
MENUS = ("templates/sidebar-documentation.php", "templates/sidebar-installation.php")
#: The web server's own redirects (Caddy `redir <from> <to>` lines), applied before PHP sees the request.
SERVER_REDIRECTS = "xormon-caddy-backup"
#: Below this the page has no real content (July's rule).
MIN_CONTENT_CHARS = 150
#: Where the application links its help pages from.
APP_DIRS = ("ui-react/src", "server-nest/src", "common")

# Titles and categories are the July fetch's, so a page keeps the name the index and the tests know it by.
ACRONYMS = {"ibm", "hpe", "emc", "san", "lan", "vsp", "vspg", "svc", "xiv", "ds8000",
            "aix", "gpu", "nvidia", "zfs", "nfs", "sfp", "hba", "cpu", "vm", "vms",
            "ldap", "sso", "api", "rest", "ecs", "ddn", "qnap", "hus", "ams", "hnas",
            "as400", "s3200", "s2200", "msa", "xp7", "3par", "us", "eu", "cmdb", "slp",
            "rhv", "olvm", "aws", "gcp", "hmc", "snmp", "edb", "s2d", "xcp",
            # added with the 2026-10 refresh, so a title reads as the product writes it
            "ai", "ui", "wlm", "asp", "sql", "db", "asm", "hw", "pbr",
            # added with the 2026-11 refresh
            "io"}
MIXEDCASE = {
    "vmware": "VMware", "storeonce": "StoreOnce", "powermax": "PowerMax",
    "freestor": "FreeStor", "falconstor": "FalconStor", "oceanstor": "OceanStor",
    "flashsystem": "FlashSystem", "storwize": "Storwize", "xtremio": "XtremIO",
    "datadomain": "DataDomain", "clariion": "CLARiiON", "vplex": "VPLEX",
    "datacore": "DataCore", "sansymphony": "SANsymphony", "openshift": "OpenShift",
    "cloudstack": "CloudStack", "xenserver": "XenServer", "truenas": "TrueNAS",
    "freenas": "FreeNAS", "netapp": "NetApp", "fusioncompute": "FusionCompute",
    "eterrnus": "ETERNUS", "eternus": "ETERNUS", "stornext": "StorNext",
    "macrosan": "MacroSAN", "dothill": "DotHill", "infinidat": "INFINIDAT",
    "infinibox": "InfiniBox", "purestorage": "PureStorage", "exagrid": "ExaGrid",
    "morpheus": "Morpheus", "nutanix": "Nutanix", "proxmox": "Proxmox",
    "skytap": "Skytap", "grafana": "Grafana", "nimble": "Nimble", "qumulo": "Qumulo",
    "scality": "Scality", "seagate": "Seagate", "inspur": "Inspur", "promise": "Promise",
    "infortrend": "Infortrend", "synology": "Synology", "cohesity": "Cohesity",
    "rubrik": "Rubrik", "solaris": "Solaris", "hyper": "Hyper", "s3": "S3",
    # added with the 2026-10 refresh; the last three are typos in the site's own addresses
    "xormon": "XorMon", "mongodb": "MongoDB", "postgresql": "PostgreSQL", "googlecloud": "Google Cloud",
    "snmpv3": "SNMPv3", "wrkactjob": "WRKACTJOB", "bbcredit": "BB Credit", "docu": "Documentation",
    "procesor": "Processor", "monintoring": "Monitoring", "compatability": "Compatibility",
}
CURATED_TITLES = {
    "ldap.php": "AD / LDAP", "alerting.php": "Alerting", "aliasing.php": "Aliasing",
    "CFG-Tracker.php": "Change Tracker", "custom_groups.php": "Custom Group", "certificate-load.php": "Certificate",
    "dark-mode.php": "Dark mode", "dashboard.php": "Dashboard", "max_vrs_average.php": "Data averaging",
    "data-frequency.php": "Data frequency", "data_retention.php": "Data retention", "exporter.php": "Exporter",
    "favorites.php": "Favorites", "grafana.php": "Grafana", "graphing.php": "Graphing features",
    "healthstatus.php": "Health Status", "menu-filtering.php": "Menu filtering", "ping-test.php": "Ping testing",
    "Enhanced-Predictions.php": "Predictions", "proxy-agent.php": "Proxy", "public-api.php": "Public API (REST API)",
    "reporter.php": "Reporter", "search-application.php": "Search", "self-monitoring.php": "Self monitoring",
    "Summary.php": "Summary", "tagging.php": "Tags", "timezone-setup.php": "Timezone setup",
    "Topology.php": "Topology", "users.php": "Users", "vm-migration.php": "VM migration",
    # added with the 2026-10 refresh: addresses that say nothing of the page
    "AI.php": "AI: Xbot", "install-ng.php": "Install XorMon", "documentation-ng.php": "Documentation overview",
    "note220.php": "Release notes 2.2.0",
    "EMC-PowerMax-VMAX-VNX-Unity-VPLEX-DataDomain-Isilon-XtremIO-CLARiiON-Celerra-monitoring.php":
        "Dell EMC Monitoring: PowerMax VMAX VNX Unity VPLEX PowerStore DataDomain Isilon XtremIO",
}
CATEGORY_RULES = [
    ("Install / Getting started", r"^install|-installation|install-"),
    ("Databases",                 r"mongodb|oracle-db|sqlserver|postgres|db2|install-database|/database/"),
    ("Cloud",                     r"cloud|amazon|aws|azure|gcloud|google|skytap|ibmcloud|cloudstack"),
    ("Containers",                r"docker|kubernetes|openshift|tanzu|container"),
    ("Servers / Virtualization",  r"vmware|nutanix|proxmox|xenserver|hyper-v|morpheus|ovirt|rhv|oraclevm|"
                                  r"mainframe|ibm-power|ibm-i|as400|solaris|aix|linux|service-proces|"
                                  r"service-processor|huawei-fusion|/server/"),
    ("SAN",                       r"san[-_]|san\.|hba|fabric|sfp-power|storage_sfp"),
    ("LAN",                       r"lan[-_]|lan\.|snmp"),
    ("Backup / Tape",             r"backup|tape|rubrik|cohesity|exagrid|storeonce|falconstor|quantum|stornext"),
    ("Storage",                   r"storage|netapp|emc|hitachi|vspg|hpe-3par|3par|nimble|purestorage|pure|"
                                  r"infinidat|fujitsu|eternus|lenovo|dothill|datacore|ddn|ceph|qumulo|"
                                  r"scality|synology|qnap|promise|seagate|inspur|infortrend|macrosan|"
                                  r"truenas|freenas|zfs|snapshot|copyservices|mirror|multipath|filesystem|"
                                  r"nfs|flashsystem|volume|tier-price|svc|storwize"),
    ("Topology",                  r"topology"),
    ("API",                       r"public-api|api\.php|api-example|nagios"),
    ("Admin / Users",             r"users|ldap|sso|proxy|certificate|self-monitor|self-health|health"),
    ("Features",                  r".*"),
]

#: A markdown link or image whose target is a picture; the converter makes `<a><img></a>` a link and `<img>` an image.
_IMG = re.compile(r"!?\[([^\]]*)\]\((https?://[^)\s]+\.(?:jpg|jpeg|png|gif|webp))\)", re.I)
#: Links the site spells wrong, read from where the file really is and reported.
URL_FIXES = {f"{SITE}/pics/pics/advisor-main-menu.jpg": f"{SITE}/pics/advisor-main-menu.jpg"}
#: Pictures wider than this are scaled down; the chat shows them far smaller.
MAX_PICTURE_WIDTH = 1280
_MAGIC = (b"\xff\xd8\xff", b"\x89PNG\r\n\x1a\n", b"GIF87a", b"GIF89a", b"RIFF")
_HREF = re.compile(r'href="([^"]*)"')
_APP_URL = r"https?://(www\.)?xormon\.com/[A-Za-z0-9_./%-]+"  # git grep -E: no (?:...)
_LOCATION = re.compile(r"""header\(\s*["']Location:\s*([^"']+)["']""", re.I)
_TEMPLATE = re.compile(r"""get_template\(\s*['"]([^'"]+)['"]\s*(?:,\s*['"]([^'"]*)['"])?\s*\)""", re.I)
_PHP = re.compile(r"<\?(?:php|=)?.*?\?>", re.S)


class SyncError(RuntimeError):
    """The site checkout cannot be synced; the sentence says why."""


@dataclass
class Synced:
    """A sync's result, not yet on disk."""
    pages: dict[str, str]                 # file -> markdown
    manifest: dict
    images: dict
    pics: dict[str, bytes]                # file under pics/ -> the picture as shipped
    skipped: list[tuple[str, str]] = field(default_factory=list)   # (url, why)
    notes: list[str] = field(default_factory=list)
    covered: list[str] = field(default_factory=list)                # in-house pages the site may now cover


# ---------------------------------------------------------------- addresses

def canonical(url: str) -> str:
    """https://xormon.com/<path>.php, no anchor, no query; site-relative paths and July's typo fixes included."""
    url = url.strip()
    url = re.sub(r"[#?].*$", "", url).rstrip("/")
    url = re.sub(r"^https?://(?:www\.)?xormon\.com", "", url)
    if not url.startswith("/"):
        url = "/" + url
    url = re.sub(r"\.(?:ahp|htm)$", ".php", url)
    return SITE + url


def _leaf(url: str) -> str:
    return url.rsplit("/", 1)[-1]


def _slug(url: str) -> str:
    path = re.sub(r"^https?://xormon\.com/", "", url)
    path = re.sub(r"\.php$", "", path).replace("/", "-")
    return re.sub(r"[^A-Za-z0-9._-]", "-", path).lower() or "index"


def _humanize(url: str) -> str:
    name = re.sub(r"[-_]+", " ", re.sub(r"\.php$", "", _leaf(url))).strip()
    words = []
    for word in name.split():
        low = word.lower()
        words.append(MIXEDCASE.get(low) or (word.upper() if low in ACRONYMS else word.capitalize()))
    return " ".join(words).replace("Hyper V", "Hyper-V") or "Documentation"


def _category(url: str) -> str:
    leaf, path = _leaf(url).lower(), url.lower()
    for name, pattern in CATEGORY_RULES:
        if re.search(pattern, leaf) or re.search(pattern, path):
            return name
    return "Features"


def menu_links(site: Path) -> list[str]:
    """The pages in the site's Documentation and Installation menus, in menu order."""
    out: list[str] = []
    for menu in MENUS:
        path = site / menu
        if not path.is_file():
            raise SyncError(f"{path} is missing; is {site} a checkout of webs/xormon.com?")
        for href in _HREF.findall(path.read_text(encoding="utf-8", errors="replace")):
            if not href or href.startswith("#") or (href.startswith("http") and "xormon.com" not in href):
                continue
            url = canonical(href)
            if url.endswith(".php") and url not in out:
                out.append(url)
    return out


def app_links(app_repo: Path) -> list[str]:
    """The xormon.com pages the application links to (its help icons), sorted."""
    result = subprocess.run(["git", "-C", str(app_repo), "grep", "-ohE", _APP_URL, "--", *APP_DIRS],
                            capture_output=True, text=True, check=False)
    if result.returncode not in (0, 1):
        raise SyncError(f"cannot search {app_repo} for help links: {result.stderr.strip()}")
    return sorted({canonical(url) for url in result.stdout.split() if canonical(url).endswith(".php")})


# ---------------------------------------------------------------- one page

@dataclass(frozen=True)
class _Found:
    content: Path            # the content file the page shows
    wrapper: Path            # the PHP file that shows it (after redirects)
    direct: bool = True      # the address shows it itself, no redirect on the way


def server_redirects(site: Path) -> dict[str, str]:
    """The web server's redirects, address -> address."""
    path = site / SERVER_REDIRECTS
    if not path.is_file():
        return {}
    out: dict[str, str] = {}
    for line in path.read_text(encoding="utf-8", errors="replace").splitlines():
        parts = line.split()
        if len(parts) >= 3 and parts[0] == "redir":
            out[canonical(parts[1])] = parts[2]
    return out


def _resolve(site: Path, url: str, templates: dict[str, bool], redirects: dict[str, str],
             hops: int = 0) -> _Found | str:
    """The content file behind a page address, or why there is none."""
    if url in redirects:
        return _follow(site, redirects[url], templates, redirects, hops)
    rel = unquote(url[len(SITE) + 1:])
    wrapper = site / rel
    if not _inside(site, wrapper) or not wrapper.is_file():
        return "no such page in the site"
    php = wrapper.read_text(encoding="utf-8", errors="replace")
    template = _TEMPLATE.search(php)
    moved = _LOCATION.search(php)
    if moved and not template:
        return _follow(site, moved.group(1), templates, redirects, hops)
    if not template:
        return "not a template page"
    name = template.group(1)
    if name not in templates:
        tpl = site / "templates" / f"{name}.php"
        templates[name] = tpl.is_file() and "docs-content" in tpl.read_text(encoding="utf-8", errors="replace")
    if not templates[name]:
        return f"not a documentation page (template {name})"
    content = template.group(2) or wrapper.stem
    # the site's get_content(): glob content/{,*/}<name>.* from the page's own folder
    folder = wrapper.parent / "content"
    candidates = [Path(one) for pattern in (f"{folder}/{content}.*", f"{folder}/*/{content}.*")
                  for one in sorted(glob.glob(pattern)) if Path(one).is_file()]
    candidates = [one for one in candidates if _inside(site, one)]
    if not candidates:
        return f"no content file {content!r}"
    return _Found(candidates[0], wrapper, direct=hops == 0)


def _inside(site: Path, path: Path) -> bool:
    """Whether a file the site names stays in the checkout (no '..' or symlink out of it)."""
    try:
        return path.resolve().is_relative_to(site)
    except OSError:
        return False


def _follow(site: Path, target: str, templates: dict[str, bool], redirects: dict[str, str], hops: int) -> _Found | str:
    target = target.strip()
    if hops >= 3:
        return "too many redirects"
    if re.match(r"https?://", target) and not re.match(r"https?://(?:www\.)?xormon\.com", target):
        return f"redirects off the site ({target})"
    return _resolve(site, canonical(target), templates, redirects, hops + 1)


_HEADING = re.compile(r"^h[1-6]$")
#: An anchor that may follow '#' in a citation as it is.
_ANCHOR = re.compile(r"^[A-Za-z0-9_.:-]{1,64}$")
_YOUTUBE = re.compile(r"^(?:https?:)?//(?:www\.)?youtube(?:-nocookie)?\.com/embed/([A-Za-z0-9_-]+)")
#: Tab headings stand at this level, the page title alone above them.
TAB_LEVEL = 2


def _tabs_as_sections(soup, node) -> list[dict[str, str]]:
    """The site shows one tab of a `#tabs` box at a time (install-backup.php#Veeam shows Veeam only), but the tab
    panes carry no heading: converted as they are, every technology's "Connectivity" lands under one parent and an
    answer quotes several. Each pane gets its tab's label as a level-2 heading (the panes' own headings move below
    it), a pane no tab opens is left out as the site never shows it, a heading after the tabs that stands in no pane
    becomes a level-2 heading so it is not read as part of the last tab, and the tab strip becomes one line naming
    the tabs. Returns each tab's heading and the anchor that opens it (page.php#anchor)."""
    given: list[dict[str, str]] = []
    for box in node.select('[id^="tabs"]'):
        strip = box.find("ul")
        if strip is None:
            continue
        labels = [(link["href"][1:], link.get_text(" ", strip=True)) for link in strip.find_all("a", href=True)
                  if link["href"].startswith("#")]
        panes = [(pane, label, key) for key, label in labels if label and (pane := box.find(id=key)) is not None]
        if not panes:
            continue
        # the strip says which ways the page offers ("Use one of these methods"): kept as one line of their names,
        # not as links to every tab, which would make the introduction a passage about every technology on the page
        listed = soup.new_tag("p")
        listed.string = "Tabs on this page: " + ", ".join(label for _key, label in labels if label) + "."
        strip.replace_with(listed)
        opened = {id(pane) for pane, _, _ in panes}
        for orphan in [child for child in box.find_all("div", id=True, recursive=False) if id(child) not in opened]:
            orphan.decompose()
        inner = [heading for pane, _, _ in panes for heading in pane.find_all(_HEADING)]
        shift = max(0, TAB_LEVEL + 1 - min((int(heading.name[1]) for heading in inner), default=TAB_LEVEL + 1))
        for heading in inner:
            heading.name = f"h{min(6, int(heading.name[1]) + shift)}"
        for pane, label, key in panes:
            heading = soup.new_tag(f"h{TAB_LEVEL}")
            heading.string = label
            pane.insert(0, heading)
            given.append({"heading": label, "anchor": key} if _ANCHOR.match(key) else {"heading": label, "anchor": ""})
        tabbed = {id(heading) for pane, _, _ in panes for heading in pane.find_all(_HEADING)}
        first = panes[0][0].find(_HEADING)
        for heading in first.find_all_next(_HEADING):
            if id(heading) not in tabbed and int(heading.name[1]) > TAB_LEVEL and node in heading.parents:
                heading.name = f"h{TAB_LEVEL}"
    return [tab for tab in given if tab["anchor"]]


def _absolute(soup, node, base: str) -> None:
    """Links and pictures as absolute addresses, read against the page's own address the way a browser reads them;
    an embedded video becomes a link to it."""
    from urllib.parse import urljoin

    for frame in node.find_all("iframe"):
        video = _YOUTUBE.match(frame.get("src", ""))
        if video is None:
            frame.decompose()
            continue
        link = soup.new_tag("a", href=f"https://www.youtube.com/watch?v={video.group(1)}")
        link.string = f"Video: {frame.get('title') or 'XorMon'}"
        paragraph = soup.new_tag("p")
        paragraph.append(link)
        frame.replace_with(paragraph)
    for tag, attribute in (("a", "href"), ("img", "src")):
        for element in node.find_all(tag):
            value = (element.get(attribute) or "").strip()
            if value and not re.match(r"^[a-z][a-z0-9+.-]*:", value, re.I):
                element[attribute] = urljoin(base, value)


def to_markdown(html: str, tabs: list[dict[str, str]] | None = None, base: str = f"{SITE}/") -> str:
    """The page's content HTML as markdown: July's converter, run on the same docs-content container, after tab
    panes became sections (see _tabs_as_sections) and links absolute against `base`, the page's own address. Each
    tab pane's heading and anchor are added to `tabs`."""
    from bs4 import BeautifulSoup
    from markdownify import markdownify

    soup = BeautifulSoup(f'<div class="docs-content">{html}</div>', "html.parser")
    node = soup.select_one("div.docs-content")
    for selector in ("script", "style", "nav", "form", ".breadcrumb"):
        for element in node.select(selector):
            element.decompose()
    given = _tabs_as_sections(soup, node)
    if tabs is not None:
        tabs += given
    _absolute(soup, node, base)
    text = markdownify(str(node), heading_style="ATX", bullets="-")
    text = re.sub(r"\]\(/(?!/)", f"]({SITE}/", text)
    text = re.sub(r"[ \t]+\n", "\n", text)
    return re.sub(r"\n{3,}", "\n\n", text).strip()


def _last_change(site: Path, files: list[Path]) -> str:
    """The date of the last commit that touched any of `files` (YYYY-MM-DD)."""
    result = subprocess.run(["git", "-C", str(site), "log", "-1", "--format=%cs", "--",
                             *[str(path.relative_to(site)) for path in files]],
                            capture_output=True, text=True, check=False)
    date = result.stdout.strip()
    if result.returncode != 0 or not date:
        raise SyncError(f"no git history for {files[0]} in {site}: {result.stderr.strip() or 'not committed'}")
    return date


def _front_matter(text: str) -> dict[str, list[str]]:
    """Front matter as key -> values (a `key:` line followed by `  - item` lines is a list)."""
    out: dict[str, list[str]] = {}
    if not text.startswith("---\n"):
        return out
    key = ""
    for line in text[4:text.find("\n---\n", 3)].splitlines():
        if line.startswith("  - ") and key:
            out[key].append(line[4:].strip())
        elif ":" in line:
            key, value = (part.strip() for part in line.split(":", 1))
            out[key] = [value] if value else []
    return out


def _in_house(folder: Path | None) -> list[tuple[str, str, dict]]:
    """The in-house pages as (file, text, manifest entry), read from the manual being replaced."""
    if folder is None or not folder.is_dir():
        return []
    out = []
    for path in sorted(folder.glob("*.md")):
        text = path.read_bytes().decode("utf-8")
        meta = _front_matter(text)
        file = f"pages-internal/{path.name}"
        raw = text.encode("utf-8")
        out.append((file, text, {"file": file, "title": (meta.get("title") or [path.stem])[0], "url": None,
                                 "internal": True, "category": (meta.get("category") or ["Features"])[0],
                                 "aliases": [], "sha256": hashlib.sha256(raw).hexdigest(), "bytes": len(raw),
                                 "title_mismatch": False}))
    return out


def _covered(in_house: list[tuple[str, str, dict]], pages: dict[str, str], titles: dict[str, str]) -> list[str]:
    """In-house pages whose `watch:` phrases now appear in a site page's title or heading."""
    headings = {file: [titles[file], *re.findall(r"^#{1,6}\s+(.+)$", text, re.M)] for file, text in pages.items()}
    out = []
    for file, text, _ in in_house:
        watch = [phrase.lower() for phrase in _front_matter(text).get("watch", [])]
        if not watch:
            out.append(f"{file} names no watch: phrases, so nobody can tell when the site covers it")
            continue
        for site_file, lines in sorted(headings.items()):
            hit = next((line for line in lines for phrase in watch if phrase in line.lower()), None)
            if hit:
                out.append(f"{file}: the site now has \"{hit.strip()}\" in {site_file}; can ours go?")
    return out


#: The page's own top heading, as the site writes it since 2026-11.
_OWN_HEADING = re.compile(r"\A#[ \t]+(.+?)[ \t]*(?:\n+|\Z)")


def _page_text(title: str, url: str, dated: str, category: str, aliases: list[str], content: str) -> str:
    alias_lines = ("aliases:\n" + "".join(f"  - {alias}\n" for alias in aliases)) if aliases else ""
    header = f"---\ntitle: {title}\nsource: {url}\nfetched: {dated}\ncategory: {category}\n{alias_lines}---\n\n"
    own = _OWN_HEADING.match(content.lstrip())
    if own:
        # a second top heading would push every section and tab one step down, away from the title
        said, rest = own.group(1).strip(), content.lstrip()[own.end():]
        body = f"# {title}\n\n{rest}" if said == title else f"# {title}\n\n{said}\n\n{rest}"
    else:
        body = content if content.lstrip().startswith("#") else f"# {title}\n\n{content}"
    return header + body + "\n"


# ---------------------------------------------------------------- the whole manual

def _is_image(data: bytes) -> bool:
    return len(data) > 200 and data.startswith(_MAGIC)


def shrink(data: bytes) -> bytes:
    """A PNG or JPEG at most MAX_PICTURE_WIDTH wide, PNG in 256 colours; the original when that is not smaller.
    Same Pillow version, same bytes."""
    import io

    from PIL import Image

    try:
        picture = Image.open(io.BytesIO(data))
        kind = picture.format
        if kind not in ("PNG", "JPEG"):
            return data
        if picture.width > MAX_PICTURE_WIDTH:
            height = round(picture.height * MAX_PICTURE_WIDTH / picture.width)
            picture = picture.resize((MAX_PICTURE_WIDTH, height), Image.LANCZOS)
        out = io.BytesIO()
        if kind == "JPEG":
            picture.convert("RGB").save(out, "JPEG", quality=80, optimize=True)
        else:
            picture.convert("RGBA").quantize(256, method=Image.Quantize.FASTOCTREE).save(out, "PNG", optimize=True)
    except (OSError, ValueError):
        return data
    smaller = out.getvalue()
    return smaller if len(smaller) < len(data) else data


def _pic_file(url: str) -> str:
    """https://xormon.com/pics/reporter/r0.png -> reporter/r0.png (the site's own folders, as July kept them)."""
    tail = url.split("/pics/", 1)[1] if "/pics/" in url else url.split("://", 1)[1]
    return "/".join(part for part in tail.split("/") if part not in ("", ".", ".."))


def sync_site(site: Path, app_repo: Path, previous: dict | None = None, in_house_dir: Path | None = None) -> Synced:
    """The manual as the site shows it now, plus the in-house pages in `in_house_dir`. `previous` (the manifest being
    replaced) keeps each page's address and file name when it is still the same page, so citations and tests keep
    their names."""
    site = site.resolve()
    if not (site / ".git").exists():
        raise SyncError(f"{site} is not a git checkout of webs/xormon.com")
    menu = menu_links(site)
    from_app = app_links(app_repo)
    order = menu + [url for url in from_app if url not in menu]
    in_menu = set(menu)

    templates: dict[str, bool] = {}
    redirects = server_redirects(site)
    groups: dict[Path, list[str]] = {}       # content file -> addresses showing it, in discovery order
    wrappers: dict[Path, set[Path]] = {}
    direct: set[str] = set()                 # addresses that show their page without a redirect
    skipped: list[tuple[str, str]] = []
    for url in order:
        found = _resolve(site, url, templates, redirects)
        if isinstance(found, str):
            if url != f"{SITE}/voting.php":
                skipped.append((url, found + ("" if url in in_menu else " (linked from the app)")))
            continue
        groups.setdefault(found.content, []).append(url)
        wrappers.setdefault(found.content, set()).add(found.wrapper)
        if found.direct:
            direct.add(url)

    known: dict[str, dict] = {}
    for entry in (previous or {}).get("pages", []):
        for url in [entry.get("url"), *(entry.get("aliases") or [])]:
            if url:
                known.setdefault(canonical(url), entry)

    notes: list[str] = []
    by_body: dict[str, dict] = {}
    entries: list[dict] = []
    for content_file, urls in groups.items():
        html = content_file.read_text(encoding="utf-8", errors="replace")
        if "<?" in html:
            html = _PHP.sub("", html)
            notes.append(f"PHP code left out of {content_file.relative_to(site)}")
        tabs: list[dict[str, str]] = []
        # relative links are read against the address the browser ends up on: the page's own wrapper
        base = next((url for url in urls if url in direct),
                    f"{SITE}/{sorted(wrappers[content_file])[0].relative_to(site).as_posix()}")
        content = to_markdown(html, tabs, base)
        if len(content) < MIN_CONTENT_CHARS:
            skipped += [(url, "too little content") for url in urls]
            continue
        body_key = hashlib.sha1(re.sub(r"\s+", " ", content).encode("utf-8")).hexdigest()
        if body_key in by_body:  # the same text in two files: one page, the other addresses are aliases
            by_body[body_key]["urls"] += urls
            by_body[body_key]["sources"] += [content_file, *wrappers[content_file]]
            continue
        entry = {"urls": list(urls), "content": content, "tabs": tabs,
                 "sources": [content_file, *sorted(wrappers[content_file])]}
        by_body[body_key] = entry
        entries.append(entry)

    pages: dict[str, str] = {}
    manifest_pages: list[dict] = []
    for entry in entries:
        urls = entry["urls"]
        before = next((known[url] for url in urls if url in known), None)
        # cite an address that shows the page itself: a redirect with its own #anchor (ldap.php -> users.php#ldap)
        # would replace the anchor of the tab a passage stands in; the file name stays what it was
        shown = [url for url in urls if url in direct] or urls
        primary = canonical(before["url"]) if before and canonical(before["url"]) in shown else shown[0]
        file = before["file"] if before else f"pages/{_slug(primary)}.md"
        if file in pages:
            file = f"pages/{_slug(primary)}-{len(pages)}.md"
            notes.append(f"two pages wanted the same file name; {primary} became {file}")
        title = CURATED_TITLES.get(_leaf(primary)) or _humanize(primary)
        category = _category(primary)
        aliases = [url for url in urls if url != primary]
        text = _page_text(title, primary, _last_change(site, entry["sources"]), category, aliases, entry["content"])
        # before the hash: the manifest must describe, and the index be built from, the redacted page. The note
        # names the file to fix, not the path the site reaches it by - several addresses are symlinks into content/
        source = entry["sources"][0].resolve()
        text, told = redact(file, text, source.relative_to(site).as_posix() if _inside(site, source) else str(source))
        notes += told
        pages[file] = text
        raw = text.encode("utf-8")
        manifest_pages.append({"file": file, "title": title, "url": primary, "internal": False, "category": category,
                               "aliases": aliases, "sha256": hashlib.sha256(raw).hexdigest(), "bytes": len(raw),
                               "title_mismatch": False, **({"tabs": entry["tabs"]} if entry["tabs"] else {})})
    dated = max(_page_date(text) for text in pages.values()) if pages else ""  # the site pages only
    in_house = _in_house(in_house_dir)
    covered = _covered(in_house, pages, {entry["file"]: entry["title"] for entry in manifest_pages})
    for file, text, entry in in_house:
        text, told = redact(file, text)
        if told:
            notes += told
            raw = text.encode("utf-8")
            entry["sha256"], entry["bytes"] = hashlib.sha256(raw).hexdigest(), len(raw)
        pages[file] = text
        manifest_pages.append(entry)
    manifest_pages.sort(key=lambda one: one["file"])

    referenced: dict[str, dict] = {}
    for file in sorted(pages):
        for caption, url in _IMG.findall(pages[file]):
            one = referenced.setdefault(url, {"url": url, "file": _pic_file(url), "captions": [], "pages": []})
            if caption and caption not in one["captions"]:
                one["captions"].append(caption)
            if file not in one["pages"]:
                one["pages"].append(file)
    images: list[dict] = []
    sources: list[Path] = []
    pics: dict[str, bytes] = {}
    for url, one in sorted(referenced.items()):
        read_from = URL_FIXES.get(url, url)
        source = site / unquote(read_from[len(SITE) + 1:]) if read_from.startswith(SITE + "/") else None
        if source is None or not _inside(site, source) or not source.is_file():
            notes.append(f"picture not in the site: {url} (on {', '.join(one['pages'])})")
            continue
        data = source.read_bytes()
        if not _is_image(data):
            notes.append(f"not a picture: {url}")
            continue
        sources.append(source)
        data = pics[one["file"]] = shrink(data)
        fix = ({"fetched_from": read_from, "note": "the manual spells this link wrong — report upstream"}
               if url in URL_FIXES else {})
        images.append({"url": url, **fix, "file": one["file"], "sha256": hashlib.sha256(data).hexdigest(),
                       "bytes": len(data), "captions": one["captions"], "pages": one["pages"]})

    manifest = {"version": MANIFEST_VERSION, "synced_at": dated, "source_dir": SOURCE_LABEL,
                "source_generated": dated, "count": len(manifest_pages),
                "fetched": len(manifest_pages) - len(in_house), "internal": len(in_house), "pages": manifest_pages}
    # the pictures' own last change, so a page edit does not rewrite the picture list
    pictured = _last_change(site, sorted(set(sources))) if sources else dated
    images_doc = {"version": IMAGES_VERSION, "fetched_at": pictured, "count": len(images),
                  "bytes": sum(one["bytes"] for one in images), "images": images}
    return Synced(pages, manifest, images_doc, pics, skipped, notes, covered)


def _page_date(text: str) -> str:
    found = re.search(r"^fetched: (\S+)$", text, re.M)
    return found.group(1) if found else ""


# ---------------------------------------------------------------- disk

def _json(doc: dict) -> str:
    return json.dumps(doc, ensure_ascii=False, indent=1) + "\n"


def _files(synced: Synced) -> dict[str, bytes]:
    """Every file data/docs/ holds after the sync: relative path -> bytes."""
    out: dict[str, bytes] = {file: text.encode("utf-8") for file, text in synced.pages.items()}
    out["MANIFEST.json"] = _json(synced.manifest).encode("utf-8")
    out["IMAGES.json"] = _json(synced.images).encode("utf-8")
    out.update({f"pics/{file}": data for file, data in synced.pics.items()})
    return out


def write_docs(synced: Synced, docs: Path) -> None:
    """Writes the sync next to `docs` and swaps it in, so a failure halfway leaves the old manual whole."""
    fresh = docs.with_name(docs.name + ".new")
    old = docs.with_name(docs.name + ".old")
    for leftover in (fresh, old):
        if leftover.exists():
            shutil.rmtree(leftover)
    for rel, data in _files(synced).items():
        target = fresh / rel
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(data)
    if docs.exists():
        docs.rename(old)
    fresh.rename(docs)
    if old.exists():
        shutil.rmtree(old)


def compare_docs(synced: Synced, docs: Path) -> dict[str, list[str]]:
    """What differs between `docs` on disk and the sync: {"added", "changed", "removed"} relative paths."""
    want = _files(synced)
    have = {path.relative_to(docs).as_posix() for path in docs.rglob("*") if path.is_file()} if docs.exists() else set()
    added, changed = [], []
    for rel, data in sorted(want.items()):
        if rel not in have:
            added.append(rel)
            continue
        if (docs / rel).read_bytes() != data:
            changed.append(rel)
    return {"added": added, "changed": changed, "removed": sorted(have - set(want))}
