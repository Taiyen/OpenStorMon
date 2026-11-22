---
title: AI: Xbot
source: https://xormon.com/AI.php
fetched: 2026-11-11
category: Features
---

# AI: Xbot

Tabs on this page: AI agent, MCP, Local model, Configuration, Coming soon, Licensing.

## Licensing

AI Xbot featuires is available for users under a [support](https://xormon.com/support-ng.php) plan.
For free users is available during the trial period (3 months since XorMon installation) and 2 months since the first AI Xbot answer if you are no longer in the trial period.

For users under support are available queries only through purchased XorMon editions (like, storage, SAN, server virtualization ...).

## Coming soon

### Coming features

What we are preparing for the next versions of XBot. Plans can still change.

##### Next release

- **Anonymized data for cloud models.** Object names and IP, MAC, WWN and e-mail addresses go to a cloud model as stand-ins (VM-1, IP-1), and XorMon puts the real names back in the answer.
  On by default: Settings ➡ Application ➡ AI ➡ Anonymize data. XBot's own model, Ollama and models on your own network get the data unchanged.
- **Tokens in the XBot log.** Each question writes its input, cached and output tokens to the XBot log.

##### In preparation

- **XBot overview for admins.** Who asked XBot and what, how many questions and tokens it took, which questions ended without an answer or with an error.
- **A new version of xbot-trained** that knows the new XBot features, for Ollama and also for vLLM.

##### Planned

- **Alerts and reports in plain words.** "Watch production latency above 20 ms": XBot prepares the alert and XorMon shows how many times it would have fired in the last 30 days. Nothing is saved until you save it.
- **Why is it slow?** XorMon looks at the neighbours of an object (VM, host, datastore, volume, array, SAN port) and finds what was out of its usual range at the same time. XBot explains it.
- **Changes and performance.** Configuration changes marked in graphs, and the same hours before and after a change compared: "Latency went up 30 % after the firmware update on Tuesday."
- **Is this device OK?** One sentence at the top of each device page, from the usual range, alerts, errors and changes.
- **Ask XBot in more places:** table rows, alert history, HW events, configuration changes, metric names.

## Configuration

Navigated XorMon UI ➡ Settings ➡ Application ➡ AI:

|  |
| --- |
| [AI Xbot configuration](https://xormon.com/pics/AI-Xbot-cfg.jpg) |

## Local model

#### xbot-trained-v1: local language model for XBot

XorMon offers its own language model for XBot, **xbot-trained-v1**, for installations that must not send
any data to a cloud provider.
It is Qwen3.5-9B fine-tuned on XorMon's own tools. It runs on your server in
[Ollama](https://ollama.com/). Ollama is only the program that runs the model; the model itself is not in
Ollama's catalog, you download it from us.

##### What you need

- **XorMon 2.4.0 or newer** with the XBot agent running, see [Install the XBot agent](https://xormon.com/AI.php#agent).
- **A server with an NVIDIA GPU with at least 16 GB of memory** (tested on an RTX PRO 2000 16 GB), Linux with
  systemd, the NVIDIA driver installed (`nvidia-smi` must list the card) and about 25 GB of free disk space.
  The model alone takes about 10 GB of GPU memory, the rest is used by the long instructions XBot sends.
  Without a GPU the model runs, but answers take minutes.
- **Ollama 0.34.4 or newer.**
- **Root access** on the GPU server (all commands below run as root or with `sudo`).
- **Network:** XorMon must reach port 11434 on the GPU server.

##### Download

Download [xbot-trained-v1](https://xormon.com/download.php).
The download contains:

- `model-12m4b-q8_0.gguf`: the model (9 786 060 160 bytes)
- `Modelfile`: how Ollama creates the model
- `xbot-warmup.json`: a first request that loads XBot's instructions and its 41 tools into memory
- `SHA256SUMS`: checksums

Copy the files into one directory on the GPU server, e.g. `/opt/xbot-trained-v1`, and check them there:

```
cd /opt/xbot-trained-v1
sha256sum -c SHA256SUMS
```

Every line must end with `OK`.

##### 1. Install Ollama

If Ollama is not installed yet (see [ollama.com/download](https://ollama.com/download)):

```
curl -fsSL https://ollama.com/install.sh | sh
ollama --version
```

The installer creates the service `ollama.service`. The version must be 0.34.4 or newer.

##### 2. Configure the Ollama service

Do not edit `ollama.service` itself: an Ollama upgrade overwrites it. Put the settings into an override file:

```
mkdir -p /etc/systemd/system/ollama.service.d
cat > /etc/systemd/system/ollama.service.d/override.conf <<'EOF'
[Service]
Environment="OLLAMA_HOST=0.0.0.0:11434"
Environment="LLAMA_ARG_CHECKPOINT_MIN_SPACING_NT=1024"
Environment="OLLAMA_GO_TEMPLATE=1"
Environment="OLLAMA_KEEP_ALIVE=-1"
Environment="OLLAMA_MAX_LOADED_MODELS=1"
Environment="OLLAMA_NUM_PARALLEL=1"
Environment="OLLAMA_FLASH_ATTENTION=1"
Environment="OLLAMA_KV_CACHE_TYPE=q8_0"
EOF
systemctl daemon-reload
systemctl restart ollama
systemctl show ollama -p Environment
```

The last command must print all the variables above. If it does not, the service does not use them: the model is
unloaded after a while, or XBot's long instructions are cut off.

What the settings do:

- `OLLAMA_HOST=0.0.0.0:11434`: Ollama listens on all addresses of the server, so XorMon can reach it.
  **Ollama has no password**: anybody who reaches the port can use the model. Allow port 11434 only from the
  XorMon server (see [Security](https://xormon.com/AI.php#local-model-security)). If XorMon runs on the same server, use
  `127.0.0.1:11434` instead.
- `LLAMA_ARG_CHECKPOINT_MIN_SPACING_NT=1024`: Ollama reuses the already processed instructions between
  questions instead of reading them again. Without it every question is slower.
- `OLLAMA_GO_TEMPLATE=1`: Ollama uses the template from the Modelfile. Without it, the model gets its
  input in a different form than it was trained on and answers badly.
- `OLLAMA_KEEP_ALIVE=-1`: the model stays in GPU memory permanently.
- `OLLAMA_MAX_LOADED_MODELS=1` and `OLLAMA_NUM_PARALLEL=1`: one copy of the model, one question
  at a time. More copies do not fit into the GPU memory.
- `OLLAMA_FLASH_ATTENTION=1` and `OLLAMA_KV_CACHE_TYPE=q8_0`: save GPU memory. Needed on a 16 GB
  card; on a card with 24 GB or more you can leave both lines out.

##### 3. Create the model

```
cd /opt/xbot-trained-v1
ollama create xbot-trained-v1 -f Modelfile
ollama list
```

The name must be exactly `xbot-trained-v1` (a tag such as `xbot-trained-v1:latest` is fine).
XorMon recognises the model by this name and sends it the instructions in the form it was trained on. Under any other
name the model gets XorMon's generic instructions and answers badly.

The Modelfile sets the model's template and a context of 65 536 tokens. Do not lower the context: XBot's
instructions would be cut off and the model would not see its tools.

##### 4. Load the instructions after every start (warm-up)

The first question after a start is slow, because the model has to read XBot's long instructions and the
descriptions of its 41 tools. A warm-up request does this right after the server starts, so the first real question
is fast.

Copy the warm-up request and create the script:

```
install -d /usr/local/share/xbot-trained-v1
cp /opt/xbot-trained-v1/xbot-warmup.json /usr/local/share/xbot-trained-v1/
cat > /usr/local/bin/xbot-trained-v1-warmup.sh <<'EOF'
#!/bin/bash
for _ in $(seq 1 60); do
  curl -sf http://127.0.0.1:11434/api/version >/dev/null && break
  sleep 1
done
curl -sf http://127.0.0.1:11434/api/chat \
  -H "Content-Type: application/json" \
  --data-binary @/usr/local/share/xbot-trained-v1/xbot-warmup.json \
  -o /var/lib/xbot-trained-v1-warmup.json
EOF
chmod 755 /usr/local/bin/xbot-trained-v1-warmup.sh
```

Create the service that runs it after Ollama starts:

```
cat > /etc/systemd/system/xbot-trained-v1-warmup.service <<'EOF'
[Unit]
Description=Warm up xbot-trained-v1 after Ollama starts
After=ollama.service
Requires=ollama.service

[Service]
Type=oneshot
ExecStart=/usr/local/bin/xbot-trained-v1-warmup.sh
RemainAfterExit=yes

[Install]
WantedBy=multi-user.target
EOF
systemctl daemon-reload
systemctl enable --now xbot-trained-v1-warmup.service
```

**Check:**

```
ollama ps
```

The model `xbot-trained-v1` must be listed with `100% GPU`, context 65536 and UNTIL
`Forever`. If PROCESSOR shows a CPU share, the model did not fit into the GPU memory and answers are slow.

The warm-up runs when the server starts. After you restart only Ollama, run it by hand:

```
systemctl restart xbot-trained-v1-warmup.service
```

##### 5. Connect XorMon

UI ➡ Settings ➡ Application ➡ AI ➡ XBot AI Chat:

- **LLM Provider:** Ollama (self-hosted)
- **Endpoint:** `http://<gpu-server>:11434/api/chat` (`http://<gpu-server>:11434`
  works too)
- **Model:** `xbot-trained-v1`
- **API Key:** leave empty

Save, then press **Test**. The test question "How many devices does XorMon monitor?" must report that the
answer matches XorMon.

##### Security

- Ollama has no user accounts or passwords. Allow port 11434 only from the XorMon server, never from the internet.
  Example with ufw:

```
ufw allow from <xormon-ip> to any port 11434 proto tcp
ufw deny 11434/tcp
```

- The model receives only the results of XBot's tools, read with the asking user's rights. Nothing leaves your
  network.

##### Updating to a new model version

Download the new files, check them with `sha256sum -c SHA256SUMS`, then create the model again under the
same name and warm it up:

```
cd /opt/xbot-trained-v1
ollama create xbot-trained-v1 -f Modelfile
systemctl restart ollama
systemctl restart xbot-trained-v1-warmup.service
```

Nothing changes in XorMon.

##### Troubleshooting

- **Answers are slow, `ollama ps` shows a CPU share:** the model does not fit into GPU memory.
  Check that the two memory-saving lines are in the override file and that no other model is loaded
  (`ollama ps`).
- **The first question after a restart is slow:** run the warm-up (step 4).
- **The model answers without using XorMon's data, or answers badly:** check the model name in XorMon
  (exactly `xbot-trained-v1`) and that `systemctl show ollama -p Environment` lists
  `OLLAMA_GO_TEMPLATE=1`.
- **XorMon cannot connect:** on the XorMon server run
  `curl http://<gpu-server>:11434/api/version`. No answer means a firewall, a wrong address, or
  `OLLAMA_HOST` set to 127.0.0.1.
- **Logs:** Ollama: `journalctl -u ollama`; XorMon: `server-nest/logs/pyxbot-agent.log`
  and `server-nest/logs/pyxbot-agent-error.log`.

## AI agent

[XorMon 2.4.0](https://xormon.com/note240.php) brings significantly enhanced XBot, an AI chat built into XorMon.
You ask in plain language ("Which VMs used the most CPU yesterday?", "Show the capacity of all storage pools in TB") and XBot answers with tables, values, graphs and links to the pages in XorMon.

[Video: AI agent](https://www.youtube.com/watch?v=SoLEZe_pRwk)

##### How it works

- XBot is an **agent**: the language model (LLM) decides which XorMon tools to call, and the tools read the data through XorMon's public API with **the rights of the user who asks**. The model never scans the XorMon database and never sees objects the user may not see.
- Numbers, units and object names in an answer come from XorMon, not from the model.
  Before an answer is shown, XBot checks it against what was actually read, and says so when a part of the question could not be answered.
- The same tools are offered to external AI clients over MCP, see [MCP](https://xormon.com/AI.php#MCP).

##### Install the XBot agent

The AI chat and MCP run in the **XBot agent**, a Python service that XorMon starts next to itself (it listens only on 127.0.0.1:8610).

- [Docker](https://xormon.com/install-docker.php) image: the agent is included since v2.4.0, nothing to do
- [XorMon appliance](https://xormon.com/install-appliance.php): all included since v2.4.0, nothing to do
- [Linux installation](https://xormon.com/install-linux.php): install necessary [Python modules](https://xormon.com/python-installation.php), then [restart](https://xormon.com/xormon-restart.php) XorMon.

**Check the XBot agent**:

- UI ➡ Settings ➡ Application ➡ AI.
  If the agent is missing or not running, the page says so and shows the reason.
  The MCP card also lists the available tools ("Tools: N tools available").
- **Logs:** `server-nest/logs/pyxbot-agent.log` and `server-nest/logs/pyxbot-agent-error.log`.

##### Connect a language model

UI ➡ Settings ➡ Application ➡ AI ➡ XBot AI Chat: switch on "AI chat enabled", choose the provider, endpoint, API key and model, Save, then press **Test** (it checks that the chat can use the model).

Supported providers: **Anthropic (Claude)**, **OpenAI**, **Ollama (self-hosted)**, **DeepSeek** and **WatsonX**. The model must support tool calling.

##### Which model to choose: you do not need the most expensive one

XBot does the reading, filtering and computing in its own code. The model chooses the tools and writes the sentences. That is why a small, fast model is enough for most questions:

- **Recommended start:** a small or mid-size model, e.g. Claude Haiku 4.5 or Claude Sonnet.
  In our tests the answers of Haiku and Sonnet were equally good.
- **Large models** (e.g. Claude Opus) cost several times more per question and are rarely needed for monitoring questions.
- **Self-hosted (Ollama):** your data stays on your premises. Use a model with reliable tool calling; small local models answer less reliably.

##### Data and security

- The model receives only the results of the tools, read with the asking user's rights, never the database.
- The API key of the model provider is stored in XorMon's settings and is never shown again after saving.
- The agent listens only on the local interface (127.0.0.1); external clients use MCP through XorMon's HTTPS API with a user API key.

##### Princing estimations

Cost guide (our lab, typical questions): about **$0.04 per question** with Claude Haiku 4.5 and about **$0.20–0.25** with Claude Opus 5.5.
List prices per million tokens at the time of writing (Oct 2026): Haiku 4.5 $1 input / $5 output, Sonnet 5.5 $2 / $10, Opus 5.5 $4 / $20.
Most of the input is cached, which makes it cheaper.

## MCP

XorMon offers its XBot tools over the Model Context Protocol (MCP).
An AI client you already use, such as Cursor, VS Code with GitHub Copilot, Claude Code, Claude Desktop or Codex, can then ask XorMon about your infrastructure. It sees exactly what your XorMon user may see.

##### What you need

1. **The XBot agent installed and running:** MCP's tools run in the XBot agent, a Python service XorMon starts next to itself.
   The [Docker](https://xormon.com/install-docker.php) image and [XorMon appliance](https://xormon.com/install-appliance.php) include it; a [Linux](https://xormon.com/install-linux.php) installation needs it installed once, see [Install the XBot agent](https://xormon.com/AI.php#agent).
   MCP needs no LLM key in XorMon: your client brings its own model.
2. **MCP switched on:** UI ➡ Settings ➡ Application ➡ AI ➡ MCP enabled. An administrator does this once.
3. **The server address:** `https://<xormon>/api/public/v1/llm/mcp`. The same settings page shows it ready to copy under Client JSON.
4. **Your own API key:** User profile ➡ API Keys. The key acts with your user's rights, so every person should use their own.

The client sends the key in the HTTP header `apiKey`.

##### Tools

About 40 tools cover objects and search, metrics, alerts and health, relations and topology, results and selections, and help. The current list with a description of every tool is in UI ➡ Settings ➡ Application ➡ AI (MCP ➡ Tools ➡ show), and every MCP client lists them after it connects.

##### Two ways to connect

- **Direct.** The client calls the address itself and sends the `apiKey` header. This needs a certificate the client trusts, see [Certificate](https://xormon.com/AI.php#certificate).
- **Through mcp-remote.** A small bridge the client starts on your computer (`npx mcp-remote`, it needs [Node.js](https://nodejs.org/)). Use it for Claude Desktop, and for any client while XorMon still has its default self-signed certificate.

##### Cursor

File `~/.cursor/mcp.json` (all projects) or `.cursor/mcp.json` (one project):

```
{
  "mcpServers": {
    "xormon": {
      "url": "https://<xormon>/api/public/v1/llm/mcp",
      "headers": { "apiKey": "<your-api-key>" }
    }
  }
}
```

This is the Client JSON from the XorMon settings page. With the default self-signed certificate, put the mcp-remote form from [Claude Desktop](https://xormon.com/AI.php#claude-desktop) into the same file instead.

Cursor documentation: <https://cursor.com/docs/mcp>

##### VS Code with GitHub Copilot

File `.vscode/mcp.json` in the workspace, or run **MCP: Open User Configuration** for all workspaces. VS Code asks for the key once and keeps it out of the file:

```
{
  "inputs": [
    { "type": "promptString", "id": "xormon-api-key", "description": "XorMon API key", "password": true }
  ],
  "servers": {
    "xormon": {
      "type": "http",
      "url": "https://<xormon>/api/public/v1/llm/mcp",
      "headers": { "apiKey": "${input:xormon-api-key}" }
    }
  }
}
```

Use the tools in Copilot Chat in Agent mode. With the default self-signed certificate, define the server as `"type": "stdio"` with the `command`, `args` and `env` from [Claude Desktop](https://xormon.com/AI.php#claude-desktop).

VS Code documentation: <https://code.visualstudio.com/docs/agent-customization/mcp-servers>

##### GitHub Copilot in Visual Studio and JetBrains IDEs

- **Visual Studio 2022 17.14 or later:** file `%USERPROFILE%\.mcp.json` (all solutions) or `.mcp.json` in the solution folder, with the same `"servers"` block as for VS Code and the key written into `"headers"`.
- **JetBrains IDEs:** open `mcp.json` from the Copilot settings. The headers go under `requestInit`:

```
{
  "servers": {
    "xormon": {
      "url": "https://<xormon>/api/public/v1/llm/mcp",
      "requestInit": { "headers": { "apiKey": "<your-api-key>" } }
    }
  }
}
```

Documentation: <https://learn.microsoft.com/en-us/visualstudio/ide/mcp-servers> and <https://docs.github.com/en/copilot/how-tos/provide-context/use-mcp/extend-copilot-chat-with-mcp> (also covers Eclipse and Xcode).

##### Claude Code

```
claude mcp add --transport http xormon https://<xormon>/api/public/v1/llm/mcp --header "apiKey: <your-api-key>"
```

Check it with `claude mcp list`. With the default self-signed certificate, add the server through mcp-remote instead, so the setting applies to this server only:

```
claude mcp add --env NODE_TLS_REJECT_UNAUTHORIZED=0 --transport stdio xormon -- npx -y mcp-remote https://<xormon>/api/public/v1/llm/mcp --header apiKey:<your-api-key> --transport http-only
```

Claude Code documentation: <https://code.claude.com/docs/en/mcp>

##### Claude Desktop

Open UI ➡ Settings ➡ Developer ➡ Edit Config. The file is `~/Library/Application Support/Claude/claude_desktop_config.json` on macOS and `%APPDATA%\Claude\claude_desktop_config.json` on Windows:

```
{
  "mcpServers": {
    "xormon": {
      "command": "npx",
      "args": [
        "-y", "mcp-remote",
        "https://<xormon>/api/public/v1/llm/mcp",
        "--header", "apiKey:<your-api-key>",
        "--transport", "http-only"
      ],
      "env": { "NODE_TLS_REJECT_UNAUTHORIZED": "0" }
    }
  }
}
```

Leave out the `env` line once XorMon has a trusted certificate. Then quit Claude Desktop completely and start it again. Claude's Connectors (Customize ➡ Connectors) cannot reach XorMon, see [Not supported](https://xormon.com/AI.php#not-supported).

Documentation: <https://modelcontextprotocol.io/docs/develop/connect-local-servers> and <https://github.com/geelen/mcp-remote>

##### Codex (CLI and IDE extension)

The Codex CLI and its VS Code extension share `~/.codex/config.toml`:

```
[mcp_servers.xormon]
url = "https://<xormon>/api/public/v1/llm/mcp"
env_http_headers = { "apiKey" = "XORMON_API_KEY" }
```

Codex reads the key from the environment variable `XORMON_API_KEY`. To keep the key in the file instead, write `http_headers = { "apiKey" = "<your-api-key>" }`.

With the default self-signed certificate:

```
[mcp_servers.xormon]
command = "npx"
args = ["-y", "mcp-remote", "https://<xormon>/api/public/v1/llm/mcp", "--header", "apiKey:<your-api-key>", "--transport", "http-only"]

[mcp_servers.xormon.env]
NODE_TLS_REJECT_UNAUTHORIZED = "0"
```

On Windows, write `command = "C:\\Program Files\\nodejs\\npx.cmd"`.

Codex documentation: <https://learn.chatgpt.com/docs/extend/mcp?surface=cli>

##### Other clients

- A client that calls an address with its own headers: use the address and the `apiKey` header.
- A client that starts a local command: `npx -y mcp-remote https://<xormon>/api/public/v1/llm/mcp --header apiKey:<your-api-key> --transport http-only`

##### Certificate

XorMon's default certificate is self-signed and issued for `localhost`. A client that connects by IP address or host name refuses it.

- **Recommended:** upload a certificate issued for the name you use to reach XorMon (UI ➡ Settings ➡ Application ➡ SSL Cert). The direct configurations then work as they are.
- **Otherwise:** connect through mcp-remote with `NODE_TLS_REJECT_UNAUTHORIZED=0`. This switches off certificate checking for that bridge only. Use it only in a network you trust.

##### Windows notes

- Install Node.js LTS from <https://nodejs.org/>. It provides `npx`.
- Some clients need the full path `C:\Program Files\nodejs\npx.cmd`; Codex does.
- Write the header without a space: `apiKey:<your-api-key>`. Cursor, Codex and Claude Desktop on Windows break arguments that contain spaces.

##### Not supported

Cloud connectors, that is Claude Connectors (claude.ai, Customize ➡ Connectors) and ChatGPT connectors, call the server from the vendor's cloud.
A XorMon in your company network is not reachable from there, and these connectors do not offer the `apiKey` header.
Use a client that runs on your computer.

##### Security

- The key acts with your XorMon rights. Do not share it, and do not commit configuration files that contain it.
- Keep the key out of the file where the client allows it: VS Code `inputs`, Codex `env_http_headers`.
- Remove keys you no longer use: User profile ➡ API Keys.

##### Upgrading from 2.3.x to 2.4.0

The MCP endpoint keeps its address (`/api/public/v1/llm/mcp`) and the `apiKey` header, but since 2.4.0 it serves the XBot agent's tools (about 40) instead of the 12 tools of the older built-in server.

- Restart or reconnect your MCP client once after the upgrade, so it loads the new tool list.
- MCP now needs the XBot agent installed and running on the XorMon server. If UI ➡ Settings ➡ Application ➡ AI shows "Tools unavailable", the agent is not running.
- When MCP is switched off, the endpoint answers 503 (before: 400).

##### Check the connection

- UI ➡ Settings ➡ Application ➡ AI shows **Tools: N tools available** when XorMon lists its MCP tools; **show** lists them.
  The **Test** button on that page checks the AI chat's model, not MCP.
- From a terminal on macOS or Linux (`-k` skips the certificate check for this test only):

```
curl -k -X POST https://<xormon>/api/public/v1/llm/mcp -H "apiKey: <your-api-key>" -H "Content-Type: application/json" -H "Accept: application/json, text/event-stream" -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'
```

A JSON list of tools means the address and the key work.

- **401** "Missing API key" or "Bad or expired API key": the key is missing, mistyped or expired.
- **406** "Not Acceptable": the client must accept both `application/json` and `text/event-stream`.
- **503**: MCP is switched off in XorMon.
- Client side: `claude mcp list` in Claude Code; Claude Desktop writes `mcp*.log` to `~/Library/Logs/Claude` (macOS) or `%APPDATA%\Claude\logs` (Windows).
