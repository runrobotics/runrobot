"use client";

import type { CSSProperties } from "react";
import { useEffect, useMemo, useState } from "react";

type TabId = "node" | "python" | "http";

const DEFAULT_TOKEN = "YOUR_RUNROBOT_API_TOKEN";
const TABS: Array<{ id: TabId; label: string }> = [
  { id: "node", label: "Node" },
  { id: "python", label: "Python" },
  { id: "http", label: "HTTP" },
];

const HIGHLIGHTED_VALUES = new Set([
  DEFAULT_TOKEN,
  "nvidia/sonic",
  "unitree/g1",
  "parkour-v1",
  "browser",
  "ready",
  "amazon/php-parkour",
]);

function buildSnippet(tab: TabId, apiBaseUrl: string) {
  if (tab === "python") {
    return `import json
from urllib import request

RUNROBOT_API_TOKEN = "${DEFAULT_TOKEN}"
payload = {
    "simulator": "nvidia/sonic",
    "robot": "unitree/g1",
    "assets": "parkour-v1",
    "target": "browser",
    "startup": "ready",
}

req = request.Request(
    "${apiBaseUrl}/simulations",
    method="POST",
    data=json.dumps(payload).encode("utf-8"),
    headers={
        "Authorization": f"Bearer {RUNROBOT_API_TOKEN}",
        "Content-Type": "application/json",
    },
)

with request.urlopen(req) as response:
    simulation = json.loads(response.read())["simulation"]

print(simulation["browser_url"])
`;
  }

  if (tab === "http") {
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
  ${apiBaseUrl}/simulations`;
  }

  return `const RUNROBOT_API_TOKEN = "${DEFAULT_TOKEN}";

const payload = {
  simulator: "nvidia/sonic",
  robot: "unitree/g1",
  assets: "parkour-v1",
  target: "browser",
  startup: "ready",
};

const response = await fetch("${apiBaseUrl}/simulations", {
  method: "POST",
  headers: {
    Authorization: \`Bearer \${RUNROBOT_API_TOKEN}\`,
    "Content-Type": "application/json",
  },
  body: JSON.stringify(payload),
});

if (!response.ok) {
  throw new Error(await response.text());
}

const { simulation } = await response.json();
console.log(simulation.browser_url);`;
}

function normalizeQuotedValue(value: string) {
  if (value.length < 2) {
    return value;
  }
  const first = value[0];
  const last = value[value.length - 1];
  if ((first === '"' && last === '"') || (first === "'" && last === "'") || (first === "`" && last === "`")) {
    return value.slice(1, -1);
  }
  return value;
}

function tokenizeLine(line: string, tab: TabId, highlightStartIndex: number) {
  const patterns =
    tab === "python"
      ? [
          { regex: /"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|`(?:[^`\\]|\\.)*`/y, className: "snippet-string-literal" },
          { regex: /\b(?:import|from|with|as|print)\b/y, className: "snippet-keyword" },
          { regex: /\b(?:json|request|Request|urlopen|loads|dumps|encode)\b/y, className: "snippet-function" },
          { regex: /\b(?:RUNROBOT_API_TOKEN|payload|response|simulation|req)\b/y, className: "snippet-variable" },
          { regex: /\b(?:simulator|robot|assets|target|startup|method|data|headers|Authorization|Content-Type|browser_url)\b/y, className: "snippet-attribute" },
          { regex: /\b(?:POST)\b/y, className: "snippet-keyword" },
        ]
      : tab === "http"
        ? [
            { regex: /"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|`(?:[^`\\]|\\.)*`/y, className: "snippet-string-literal" },
            { regex: /\b(?:curl)\b/y, className: "snippet-function" },
            { regex: /\b(?:RUNROBOT_API_TOKEN)\b/y, className: "snippet-variable" },
            { regex: /\b(?:Authorization|Content-Type|simulator|robot|assets|target|startup)\b/y, className: "snippet-attribute" },
            { regex: /\b(?:POST)\b/y, className: "snippet-keyword" },
            { regex: /https?:\/\/[^\s"']+/y, className: "snippet-url" },
          ]
        : [
            { regex: /"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|`(?:[^`\\]|\\.)*`/y, className: "snippet-string-literal" },
            { regex: /\b(?:const|await|throw|new|if)\b/y, className: "snippet-keyword" },
            { regex: /\b(?:fetch|JSON|stringify|Error|console|log|text|json)\b/y, className: "snippet-function" },
            { regex: /\b(?:RUNROBOT_API_TOKEN|payload|response|simulation)\b/y, className: "snippet-variable" },
            { regex: /\b(?:simulator|robot|assets|target|startup|method|headers|body|Authorization|Content-Type|browser_url)\b/y, className: "snippet-attribute" },
            { regex: /\b(?:POST)\b/y, className: "snippet-keyword" },
          ];

  const tokens: Array<{ className?: string; value: string; style?: CSSProperties }> = [];
  let cursor = 0;
  let highlightIndex = highlightStartIndex;

  while (cursor < line.length) {
    let matched = false;
    for (const pattern of patterns) {
      pattern.regex.lastIndex = cursor;
      const match = pattern.regex.exec(line);
      if (!match) continue;
      let className = pattern.className;
      let style: CSSProperties | undefined;
      if (className === "snippet-string-literal" && HIGHLIGHTED_VALUES.has(normalizeQuotedValue(match[0]))) {
        className = "snippet-string-highlight";
        style = {
          ["--type-delay" as string]: `${220 + highlightIndex * 320}ms`,
          ["--type-steps" as string]: String(match[0].length),
        };
        highlightIndex += 1;
      }
      tokens.push({ className, value: match[0], style });
      cursor += match[0].length;
      matched = true;
      break;
    }
    if (!matched) {
      tokens.push({ value: line[cursor] });
      cursor += 1;
    }
  }

  return { tokens, nextHighlightIndex: highlightIndex };
}

function HighlightedSnippet({ code, tab }: { code: string; tab: TabId }) {
  const lines = code.split("\n");
  let highlightIndex = 0;

  return (
    <code className="snippet-code">
      {lines.map((line, lineIndex) => {
        const result = tokenizeLine(line, tab, highlightIndex);
        highlightIndex = result.nextHighlightIndex;
        return (
          <span key={`${tab}-${lineIndex}`} className="snippet-line">
            {result.tokens.map((token, tokenIndex) => (
              <span key={`${lineIndex}-${tokenIndex}`} className={token.className} style={token.style}>
                {token.value}
              </span>
            ))}
            {lineIndex < lines.length - 1 ? "\n" : null}
          </span>
        );
      })}
    </code>
  );
}

async function writeClipboardText(value: string) {
  try {
    await navigator.clipboard.writeText(value);
    return true;
  } catch {
    const textarea = document.createElement("textarea");
    textarea.value = value;
    textarea.setAttribute("readonly", "true");
    textarea.style.position = "absolute";
    textarea.style.left = "-9999px";
    document.body.appendChild(textarea);
    textarea.select();
    const copied = document.execCommand("copy");
    document.body.removeChild(textarea);
    return copied;
  }
}

function CopyIcon({ copied }: { copied: boolean }) {
  return copied ? (
    <svg aria-hidden="true" className="snippet-copy-icon" viewBox="0 0 24 24">
      <path d="M5.25 5.25h13.5v13.5H5.25z" fill="none" stroke="currentColor" strokeWidth="1.8" />
      <path d="m8.4 12.3 2.35 2.35 4.85-5.55" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.2" />
    </svg>
  ) : (
    <svg aria-hidden="true" className="snippet-copy-icon" viewBox="0 0 24 24">
      <path d="M8 4.75h9.25V14H8z" fill="none" stroke="currentColor" strokeLinejoin="round" strokeWidth="1.8" />
      <path d="M5.75 8H15v9.25H5.75z" fill="none" stroke="currentColor" strokeLinejoin="round" strokeWidth="1.8" />
    </svg>
  );
}

export function CodeSnippet({ apiBaseUrl }: { apiBaseUrl: string }) {
  const [activeTab, setActiveTab] = useState<TabId>("node");
  const [copied, setCopied] = useState(false);
  const code = useMemo(() => buildSnippet(activeTab, apiBaseUrl), [activeTab, apiBaseUrl]);

  useEffect(() => {
    if (!copied) return;
    const timeout = window.setTimeout(() => setCopied(false), 1400);
    return () => window.clearTimeout(timeout);
  }, [copied]);

  return (
    <article className="snippet-panel">
      <div className="snippet-shell">
        <div className="snippet-tabbar">
          <div className="snippet-tabs" role="tablist" aria-label="RunRobot quickstart tabs">
            {TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                className={`snippet-tab ${tab.id === activeTab ? "is-active" : ""}`}
                aria-selected={tab.id === activeTab}
                onClick={() => setActiveTab(tab.id)}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>
        <div className="snippet-code-surface">
          <pre className="snippet-pre">
            <HighlightedSnippet code={code} tab={activeTab} />
          </pre>
          <button
            aria-label={copied ? "Code copied" : "Copy code"}
            className={`snippet-copy-button ${copied ? "is-copied" : ""}`}
            type="button"
            onClick={async () => {
              const ok = await writeClipboardText(code);
              if (ok) setCopied(true);
            }}
          >
            <CopyIcon copied={copied} />
          </button>
        </div>
      </div>
    </article>
  );
}
