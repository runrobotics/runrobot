"use client";

import { useMemo, useState } from "react";

const API_BASE_URL = "https://runrobot.sh/v1";
const DEFAULT_TOKEN = "YOUR_RUNROBOT_API_TOKEN";

type SnippetTab = "node" | "python" | "http";

const TABS: Array<{ id: SnippetTab; label: string }> = [
  { id: "node", label: "Node" },
  { id: "python", label: "Python" },
  { id: "http", label: "HTTP" },
];

function buildNodeSnippet() {
  return `const RUNROBOT_API_TOKEN = "${DEFAULT_TOKEN}";

const payload = {
  simulator: "nvidia/sonic",
  robot: "unitree/g1",
  assets: "parkour-v1",
  target: "browser",
  startup: "ready",
};

const response = await fetch("${API_BASE_URL}/simulations", {
  method: "POST",
  headers: {
    Authorization: \`Bearer \${RUNROBOT_API_TOKEN}\`,
    "Content-Type": "application/json",
  },
  body: JSON.stringify(payload),
});

if (!response.ok) throw new Error(await response.text());

const { simulation } = await response.json();
console.log(simulation.browser_url);`;
}

function buildPythonSnippet() {
  return `import json
from urllib import request

token = "${DEFAULT_TOKEN}"
payload = {
    "simulator": "nvidia/sonic",
    "robot": "unitree/g1",
    "assets": "parkour-v1",
    "target": "browser",
    "startup": "ready",
}

req = request.Request(
    "${API_BASE_URL}/simulations",
    method="POST",
    data=json.dumps(payload).encode("utf-8"),
    headers={
        "Authorization": f"Bearer {token}",
        "Content-Type": "application/json",
    },
)

with request.urlopen(req) as response:
    simulation = json.loads(response.read())["simulation"]

print(simulation["browser_url"])`;
}

function buildHttpSnippet() {
  return `RUNROBOT_API_TOKEN="${DEFAULT_TOKEN}"

curl -s -X POST \\
  -H "Authorization: Bearer $RUNROBOT_API_TOKEN" \\
  -H "Content-Type: application/json" \\
  -d '{
    "simulator": "nvidia/sonic",
    "robot": "unitree/g1",
    "assets": "parkour-v1",
    "target": "browser",
    "startup": "ready"
  }' \\
  ${API_BASE_URL}/simulations`;
}

function buildSnippet(tab: SnippetTab) {
  switch (tab) {
    case "python":
      return buildPythonSnippet();
    case "http":
      return buildHttpSnippet();
    case "node":
    default:
      return buildNodeSnippet();
  }
}

export function CodeSnippet() {
  const [tab, setTab] = useState<SnippetTab>("node");
  const [copied, setCopied] = useState(false);
  const snippet = useMemo(() => buildSnippet(tab), [tab]);

  async function copy() {
    await navigator.clipboard.writeText(snippet);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1200);
  }

  return (
    <div className="snippet-shell">
      <div className="snippet-header">
        <div className="snippet-tabs">
          {TABS.map((entry) => (
            <button
              key={entry.id}
              className={entry.id === tab ? "snippet-tab snippet-tab-active" : "snippet-tab"}
              onClick={() => setTab(entry.id)}
              type="button"
            >
              {entry.label}
            </button>
          ))}
        </div>
        <button className="snippet-copy" onClick={copy} type="button">
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
      <pre className="snippet-body" aria-label="RunRobot example code">
        <code>
          {snippet.split("\n").map((line, index) => (
            <span className="snippet-line" key={`${tab}-${index}`}>
              {line}
              {index < snippet.split("\n").length - 1 ? "\n" : null}
            </span>
          ))}
        </code>
      </pre>
    </div>
  );
}
