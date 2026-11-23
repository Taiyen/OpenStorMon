#### Description
XBot agent: the Python service behind the XBot AI Chat and the MCP tools. NG starts it on 127.0.0.1:8610.

#### Requirements
- Python 3.11 or newer, with venv (`apt install python3-venv` on Debian/Ubuntu)
- its own virtual environment in `pyxbotagent/.venv` (not the analyzer's `server-nest/venv`)

#### Installation into XorMon (tar installs; the Docker image has it already):
```
su xormon
cd ~/xormon-ng/server-nest/
python3 -m venv pyxbotagent/.venv
pyxbotagent/.venv/bin/python -m pip install -r pyxbotagent/requirements.txt
```

If `python3 --version` is older than 3.11, create the venv with a newer one, e.g. `python3.11 -m venv pyxbotagent/.venv`.

NG starts the agent automatically once `pyxbotagent/.venv` exists. Restart NG after creating it.
If the agent is not started, Settings -> XBot AI Chat says why (Test button, MCP tools) and so does `logs/manager.log`.

#### Development
```
cd server-nest/pyxbotagent/
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements-dev.txt
.venv/bin/python -m pytest -q -p no:cacheprovider -c pytest.ini tests
```

#### Documentation refresh (before a release)
XBot answers how-to questions from a copy of the xormon.com documentation in `data/docs/`. Refresh it from the website's
source repository (`git.xorux.com/webs/xormon.com`):
```
cd server-nest/pyxbotagent/
.venv/bin/python tools/refresh_docs.py --site /path/to/xormon.com --pull --check   # behind the site? exit 1
.venv/bin/python tools/refresh_docs.py --site /path/to/xormon.com                  # refresh data/docs + index
.venv/bin/python -m pytest -q -p no:cacheprovider -c pytest.ini tests/docs
```
It takes every page in the site's Documentation and Installation menus plus every page the app links to, and lists the
app's help links that lead nowhere. Commit with `git add -A -f data/docs data/docs-index.json` (`-f`: a local `*.md`
exclude may hide the pages), then restart the agent.
