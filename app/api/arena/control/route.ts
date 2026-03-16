import { NextResponse } from "next/server";

type ControlAction = "reset" | "forward-ready" | "forward-press" | "forward-release" | "backward-ready" | "backward-press" | "backward-release" | "left-press" | "left-release" | "right-press" | "right-release" | "stop";

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function sendKey(controlUrl: string, key: string, target: "deploy" | "viewer") {
  const response = await fetch(controlUrl, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ key, target }),
    cache: "no-store",
  });

  if (!response.ok) {
    throw new Error(await response.text());
  }
}

export async function POST(request: Request) {
  const body = await request.json().catch(() => ({}));
  const controlUrl = typeof body.controlUrl === "string" ? body.controlUrl : null;
  const action = body.action as ControlAction | undefined;

  if (!controlUrl || !action) {
    return NextResponse.json({ error: "controlUrl and action are required." }, { status: 400 });
  }

  try {
    switch (action) {
      case "reset":
        await sendKey(controlUrl, "Backspace", "viewer");
        break;
      case "forward-ready":
        await sendKey(controlUrl, "]", "deploy");
        await sleep(1200);
        await sendKey(controlUrl, "9", "viewer");
        await sleep(1800);
        await sendKey(controlUrl, "Enter", "deploy");
        await sleep(900);
        await sendKey(controlUrl, "2", "deploy");
        await sleep(500);
        await sendKey(controlUrl, "W", "deploy");
        break;
      case "backward-ready":
        await sendKey(controlUrl, "]", "deploy");
        await sleep(1200);
        await sendKey(controlUrl, "9", "viewer");
        await sleep(1800);
        await sendKey(controlUrl, "Enter", "deploy");
        await sleep(900);
        await sendKey(controlUrl, "2", "deploy");
        await sleep(500);
        await sendKey(controlUrl, "S", "deploy");
        break;
      case "forward-press":
        await sendKey(controlUrl, "W", "deploy");
        break;
      case "backward-press":
        await sendKey(controlUrl, "S", "deploy");
        break;
      case "forward-release":
      case "backward-release":
      case "left-release":
      case "right-release":
      case "stop":
        await sendKey(controlUrl, "R", "deploy");
        break;
      case "left-press":
        await sendKey(controlUrl, "A", "deploy");
        break;
      case "right-press":
        await sendKey(controlUrl, "D", "deploy");
        break;
      default:
        break;
    }

    return NextResponse.json({ ok: true });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Unable to send SONIC control." }, { status: 502 });
  }
}
