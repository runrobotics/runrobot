import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";

import { chromium } from "playwright";

const RUNROBOT_URL = process.env.RUNROBOT_QA_URL ?? "http://127.0.0.1:3200/policies/php-parkour";
const CLOUD_URL = process.env.RUNROBOT_CLOUD_QA_URL ?? "http://127.0.0.1:3100/amazon/php-parkour";
const artifactDir = path.join(process.cwd(), ".codex-artifacts", "qa-php-parkour");

function logStep(message) {
  console.error(`[qa] ${message}`);
}

function hashBuffer(buffer) {
  return crypto.createHash("sha256").update(buffer).digest("hex").slice(0, 16);
}

function normalizeAngle(radians) {
  let value = radians;
  while (value <= -Math.PI) {
    value += Math.PI * 2;
  }
  while (value > Math.PI) {
    value -= Math.PI * 2;
  }
  return value;
}

function horizontalDistance(a, b) {
  if (!Array.isArray(a) || !Array.isArray(b)) {
    return null;
  }
  const dx = (b[0] ?? 0) - (a[0] ?? 0);
  const dz = (b[2] ?? 0) - (a[2] ?? 0);
  return Math.sqrt((dx * dx) + (dz * dz));
}

function activeIndex(values) {
  if (!Array.isArray(values)) {
    return null;
  }
  const index = values.findIndex((value) => value > 0.5);
  return index >= 0 ? index : null;
}

async function collectStatus(page) {
  return (await page.locator(".run-player-status p, .run-player-status strong, .run-player-speed-pill").allInnerTexts())
    .map((text) => text.trim())
    .filter(Boolean);
}

async function collectControls(page) {
  return {
    resetButtons: await page.getByRole("button", { name: "Reset" }).count(),
    forwardButtons: await page.getByRole("button", { name: "Forward" }).count(),
    leftButtons: await page.getByRole("button", { name: "Turn left" }).count(),
    rightButtons: await page.getByRole("button", { name: "Turn right" }).count(),
  };
}

async function collectViewport(page) {
  return page.evaluate(() => ({
    innerWidth: window.innerWidth,
    innerHeight: window.innerHeight,
    clientWidth: document.documentElement.clientWidth,
    clientHeight: document.documentElement.clientHeight,
    scrollWidth: document.documentElement.scrollWidth,
    scrollHeight: document.documentElement.scrollHeight,
    canScrollX: document.documentElement.scrollWidth > document.documentElement.clientWidth,
    canScrollY: document.documentElement.scrollHeight > document.documentElement.clientHeight,
  }));
}

async function collectAssets(page) {
  return page.evaluate(() => performance
    .getEntriesByType("resource")
    .map((entry) => entry.name)
    .filter((entry) => entry.includes("/vendor/php-parkour/"))
    .map((entry) => {
      const url = new URL(entry, window.location.href);
      return url.pathname;
    })
    .sort());
}

async function waitForStatus(page, label, predicate, timeoutMs = 120000) {
  const startedAt = Date.now();

  while ((Date.now() - startedAt) < timeoutMs) {
    const texts = await collectStatus(page);
    if (predicate(texts)) {
      return texts;
    }
    await page.waitForTimeout(500);
  }

  throw new Error(`${label} did not reach the expected status`);
}

async function waitForRunrobotQa(page, label, predicate, timeoutMs = 120000) {
  const startedAt = Date.now();

  while ((Date.now() - startedAt) < timeoutMs) {
    const snapshot = await page.evaluate(() => window.__RUNROBOT_QA__ ?? null);
    if (snapshot && predicate(snapshot)) {
      return snapshot;
    }
    await page.waitForTimeout(250);
  }

  throw new Error(`${label} did not reach the expected QA state`);
}

async function captureCanvas(page, label, step) {
  const dataUrl = await page.locator("canvas.run-player-canvas").evaluate((canvas) => canvas.toDataURL("image/png"));
  const buffer = Buffer.from(dataUrl.split(",")[1] ?? "", "base64");
  const filePath = path.join(artifactDir, `${label}-${step}.png`);
  await writeFile(filePath, buffer);
  return {
    path: filePath,
    bytes: buffer.length,
    hash: hashBuffer(buffer),
  };
}

async function stepRunrobot(page, frameCount) {
  return page.evaluate(async (frames) => {
    if (!window.__RUNROBOT_QA_STEP__) {
      return null;
    }
    return window.__RUNROBOT_QA_STEP__(frames);
  }, frameCount);
}

async function focusPlayer(page) {
  await page.bringToFront();
  await page.locator("canvas.run-player-canvas").click({ position: { x: 320, y: 320 } });
}

async function exerciseRunrobot(page) {
  logStep("runrobot: focus player");
  await focusPlayer(page);
  await stepRunrobot(page, 5);

  logStep("runrobot: initial state");
  const initialQa = await waitForRunrobotQa(page, "runrobot ready", (snapshot) => snapshot.phase === "ready" && snapshot.paused === false);
  const initialCanvas = await captureCanvas(page, "runrobot", "initial");
  const initialStatus = await collectStatus(page);

  logStep("runrobot: speed low");
  await page.keyboard.press("y");
  const lowSpeedQa = await waitForRunrobotQa(page, "runrobot low speed", (snapshot) => snapshot.highSpeedMode === false);
  const lowSpeedStatus = await collectStatus(page);

  logStep("runrobot: speed high");
  await page.keyboard.press("y");
  const highSpeedQa = await waitForRunrobotQa(page, "runrobot high speed", (snapshot) => snapshot.highSpeedMode === true);
  const highSpeedStatus = await collectStatus(page);

  logStep("runrobot: pause");
  await page.keyboard.press("Space");
  const pausedQa = await waitForRunrobotQa(page, "runrobot paused", (snapshot) => snapshot.paused === true);
  const pausedStatus = await collectStatus(page);

  logStep("runrobot: resume");
  await page.keyboard.press("Space");
  const resumedQa = await waitForRunrobotQa(page, "runrobot resumed", (snapshot) => snapshot.paused === false);
  const resumedStatus = await collectStatus(page);

  logStep("runrobot: forward");
  const beforeForwardQa = await waitForRunrobotQa(page, "runrobot before forward", (snapshot) => snapshot.phase === "ready" && snapshot.paused === false);
  await page.keyboard.down("w");
  const duringForwardQa =
    await stepRunrobot(page, 240)
    ?? await waitForRunrobotQa(page, "runrobot forward command", (snapshot) => activeIndex(snapshot.discreteCommand) === 6);
  await page.keyboard.up("w");
  await stepRunrobot(page, 10);
  const afterForwardQa = await waitForRunrobotQa(page, "runrobot after forward", (snapshot) => snapshot.phase === "ready" && snapshot.paused === false);
  const afterForwardCanvas = await captureCanvas(page, "runrobot", "after-forward");

  logStep("runrobot: left");
  const beforeLeftQa = await waitForRunrobotQa(page, "runrobot before left", (snapshot) => snapshot.phase === "ready" && snapshot.paused === false);
  await page.keyboard.down("a");
  const duringLeftQa =
    await stepRunrobot(page, 180)
    ?? await waitForRunrobotQa(page, "runrobot left command", (snapshot) => activeIndex(snapshot.discreteCommand) === 8);
  await page.keyboard.up("a");
  await stepRunrobot(page, 10);
  const afterLeftQa = await waitForRunrobotQa(page, "runrobot after left", (snapshot) => snapshot.phase === "ready" && snapshot.paused === false);

  logStep("runrobot: right");
  const beforeRightQa = await waitForRunrobotQa(page, "runrobot before right", (snapshot) => snapshot.phase === "ready" && snapshot.paused === false);
  await page.keyboard.down("d");
  const duringRightQa =
    await stepRunrobot(page, 180)
    ?? await waitForRunrobotQa(page, "runrobot right command", (snapshot) => activeIndex(snapshot.discreteCommand) === 10);
  await page.keyboard.up("d");
  await stepRunrobot(page, 10);
  const afterRightQa = await waitForRunrobotQa(page, "runrobot after right", (snapshot) => snapshot.phase === "ready" && snapshot.paused === false);

  logStep("runrobot: reset");
  const resetTarget = (afterRightQa.resetCount ?? 0) + 1;
  await page.keyboard.press("Backspace");
  const afterResetQa = await waitForRunrobotQa(page, "runrobot reset", (snapshot) => snapshot.resetCount >= resetTarget);
  await stepRunrobot(page, 10);
  const settledResetQa = await waitForRunrobotQa(page, "runrobot reset settled", (snapshot) => snapshot.resetCount >= resetTarget && snapshot.phase === "ready");
  const afterResetCanvas = await captureCanvas(page, "runrobot", "after-reset");

  const forwardDistance = horizontalDistance(beforeForwardQa.pelvisPosition, afterForwardQa.pelvisPosition);
  const leftYawDelta = afterLeftQa.pelvisYawRadians != null && beforeLeftQa.pelvisYawRadians != null
    ? normalizeAngle(afterLeftQa.pelvisYawRadians - beforeLeftQa.pelvisYawRadians)
    : null;
  const rightYawDelta = afterRightQa.pelvisYawRadians != null && beforeRightQa.pelvisYawRadians != null
    ? normalizeAngle(afterRightQa.pelvisYawRadians - beforeRightQa.pelvisYawRadians)
    : null;
  const resetDistanceFromInitial = horizontalDistance(initialQa.pelvisPosition, settledResetQa.pelvisPosition);

  return {
    initialStatus,
    lowSpeedStatus,
    highSpeedStatus,
    pausedStatus,
    resumedStatus,
    initialQa,
    lowSpeedQa,
    highSpeedQa,
    pausedQa,
    resumedQa,
    duringForwardQa,
    afterForwardQa,
    duringLeftQa,
    afterLeftQa,
    duringRightQa,
    afterRightQa,
    afterResetQa: settledResetQa,
    canvases: {
      initial: initialCanvas,
      afterForward: afterForwardCanvas,
      afterReset: afterResetCanvas,
    },
    metrics: {
      forwardDistance,
      leftYawDelta,
      rightYawDelta,
      resetDistanceFromInitial,
      forwardCommandIndex: activeIndex(duringForwardQa.discreteCommand),
      leftCommandIndex: activeIndex(duringLeftQa.discreteCommand),
      rightCommandIndex: activeIndex(duringRightQa.discreteCommand),
      pauseWorked: pausedQa.paused === true && resumedQa.paused === false,
      speedToggleWorked: lowSpeedQa.highSpeedMode === false && highSpeedQa.highSpeedMode === true,
      resetWorked: settledResetQa.resetCount >= resetTarget,
    },
  };
}

async function exerciseCloud(page) {
  logStep("cloud: focus player");
  await focusPlayer(page);

  logStep("cloud: initial state");
  const initialStatus = await collectStatus(page);
  const initialCanvas = await captureCanvas(page, "cloud", "initial");

  logStep("cloud: speed low");
  await page.keyboard.press("y");
  await waitForStatus(page, "cloud low speed", (texts) => texts.some((text) => text.includes("Speed: LOW")));
  const lowSpeedStatus = await collectStatus(page);

  logStep("cloud: speed high");
  await page.keyboard.press("y");
  await waitForStatus(page, "cloud high speed", (texts) => texts.some((text) => text.includes("Speed: HIGH")));
  const highSpeedStatus = await collectStatus(page);

  logStep("cloud: pause");
  await page.keyboard.press("Space");
  await waitForStatus(page, "cloud paused", (texts) => texts.some((text) => text.includes("Paused in this browser.")));
  const pausedStatus = await collectStatus(page);

  logStep("cloud: resume");
  await page.keyboard.press("Space");
  await waitForStatus(page, "cloud resumed", (texts) => texts.some((text) => text.includes("Speed: HIGH")) && !texts.some((text) => text.includes("Paused in this browser.")));
  const resumedStatus = await collectStatus(page);

  logStep("cloud: forward");
  await page.keyboard.down("w");
  await page.waitForTimeout(3600);
  await page.keyboard.up("w");
  await page.waitForTimeout(1200);
  const afterForwardCanvas = await captureCanvas(page, "cloud", "after-forward");

  logStep("cloud: left");
  await page.keyboard.down("a");
  await page.waitForTimeout(2200);
  await page.keyboard.up("a");
  await page.waitForTimeout(1000);
  const afterLeftCanvas = await captureCanvas(page, "cloud", "after-left");

  logStep("cloud: right");
  await page.keyboard.down("d");
  await page.waitForTimeout(2200);
  await page.keyboard.up("d");
  await page.waitForTimeout(1000);
  const afterRightCanvas = await captureCanvas(page, "cloud", "after-right");

  logStep("cloud: reset");
  await page.keyboard.press("Backspace");
  await page.waitForTimeout(2500);
  const afterResetCanvas = await captureCanvas(page, "cloud", "after-reset");
  const finalStatus = await collectStatus(page);

  return {
    initialStatus,
    lowSpeedStatus,
    highSpeedStatus,
    pausedStatus,
    resumedStatus,
    finalStatus,
    canvases: {
      initial: initialCanvas,
      afterForward: afterForwardCanvas,
      afterLeft: afterLeftCanvas,
      afterRight: afterRightCanvas,
      afterReset: afterResetCanvas,
    },
    metrics: {
      forwardChangedFrame: initialCanvas.hash !== afterForwardCanvas.hash,
      leftChangedFrame: afterForwardCanvas.hash !== afterLeftCanvas.hash,
      rightChangedFrame: afterLeftCanvas.hash !== afterRightCanvas.hash,
      resetChangedFrame: afterRightCanvas.hash !== afterResetCanvas.hash,
      pauseWorked: pausedStatus.some((text) => text.includes("Paused in this browser.")),
      speedToggleWorked:
        lowSpeedStatus.some((text) => text.includes("Speed: LOW"))
        && highSpeedStatus.some((text) => text.includes("Speed: HIGH")),
    },
  };
}

await mkdir(artifactDir, { recursive: true });

const browser = await chromium.launch({
  headless: true,
  args: [
    "--use-angle=swiftshader",
    "--use-gl=angle",
    "--enable-webgl",
    "--enable-unsafe-swiftshader",
    "--ignore-gpu-blocklist",
  ],
});

const context = await browser.newContext({
  viewport: { width: 1440, height: 1024 },
});

const runrobotPage = await context.newPage();
const cloudPage = await context.newPage();
const runrobotConsole = [];
const cloudConsole = [];

runrobotPage.on("console", (message) => runrobotConsole.push(`[${message.type()}] ${message.text()}`));
runrobotPage.on("pageerror", (error) => runrobotConsole.push(`[pageerror] ${error.message}`));
cloudPage.on("console", (message) => cloudConsole.push(`[${message.type()}] ${message.text()}`));
cloudPage.on("pageerror", (error) => cloudConsole.push(`[pageerror] ${error.message}`));

await runrobotPage.goto(RUNROBOT_URL, { waitUntil: "domcontentloaded", timeout: 120000 });
await cloudPage.goto(CLOUD_URL, { waitUntil: "domcontentloaded", timeout: 120000 });

logStep("ready checks");
const runrobotReadyStatus = await waitForStatus(
  runrobotPage,
  "runrobot ready",
  (texts) => texts.some((text) => text.includes("Runtime ready.")),
);
const runrobotReadyQa = await waitForRunrobotQa(
  runrobotPage,
  "runrobot ready",
  (snapshot) => snapshot.phase === "ready" && snapshot.paused === false && Array.isArray(snapshot.pelvisPosition),
);

const cloudReadyStatus = await waitForStatus(
  cloudPage,
  "cloud ready",
  (texts) =>
    texts.some((text) => text.includes("PHP Parkour"))
    && texts.some((text) => text.includes("Unitree G1 in Classic Parkour"))
    && texts.some((text) => text.includes("Speed: HIGH")),
);

const runrobotResult = await exerciseRunrobot(runrobotPage);
const cloudResult = await exerciseCloud(cloudPage);

const results = {
  urls: {
    runrobot: RUNROBOT_URL,
    cloud: CLOUD_URL,
  },
  ready: {
    runrobotStatus: runrobotReadyStatus,
    runrobotQa: runrobotReadyQa,
    cloudStatus: cloudReadyStatus,
  },
  viewport: {
    runrobot: await collectViewport(runrobotPage),
    cloud: await collectViewport(cloudPage),
  },
  controls: {
    runrobot: await collectControls(runrobotPage),
    cloud: await collectControls(cloudPage),
  },
  assets: {
    runrobot: await collectAssets(runrobotPage),
    cloud: await collectAssets(cloudPage),
  },
  runrobot: runrobotResult,
  cloud: cloudResult,
  console: {
    runrobot: runrobotConsole.slice(-30),
    cloud: cloudConsole.slice(-30),
  },
  artifacts: artifactDir,
};

const resultsPath = path.join(artifactDir, "results.json");
await writeFile(resultsPath, `${JSON.stringify(results, null, 2)}\n`);

await context.close();
await browser.close();

console.log(JSON.stringify({
  ...results,
  resultsPath,
}, null, 2));
