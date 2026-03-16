import { randomUUID } from "node:crypto";

import { NextResponse } from "next/server";

import { getApiBaseUrl, getArenaApiToken, getSonicBrowserBaseUrl } from "@/lib/site";
import type { AssetPackId } from "@/lib/types";

export const dynamic = "force-dynamic";

type SonicHealth = {
  ok?: boolean;
  deploy_session?: boolean;
  sim_session?: boolean;
  viewer_window?: boolean;
  deploy_init_done?: boolean;
};

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function createSimulation(simulator: "amazon/php-parkour" | "nvidia/sonic", assetPack: AssetPackId, token: string) {
  const response = await fetch(`${getApiBaseUrl()}/simulations`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      simulator,
      robot: "unitree/g1",
      assets: assetPack,
      target: "browser",
      startup: "ready",
    }),
    cache: "no-store",
  });

  const text = await response.text();
  const payload = text ? JSON.parse(text) : {};
  if (!response.ok) {
    const message = typeof payload?.error?.message === "string" ? payload.error.message : `Failed to launch ${simulator}.`;
    throw new Error(message);
  }

  return payload.simulation as {
    id: string;
    browser_url: string | null;
  };
}

async function getSonicHealth(sonicBaseUrl: string): Promise<SonicHealth | null> {
  const response = await fetch(`${sonicBaseUrl}/api/health`, { cache: "no-store" }).catch(() => null);
  if (!response?.ok) {
    return null;
  }

  return response.json().catch(() => null);
}

async function sendSonicKey(controlUrl: string, key: string, target: "deploy" | "viewer") {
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

async function primeSonicRuntime(sonicBaseUrl: string) {
  const controlUrl = `${sonicBaseUrl}/api/key`;

  for (let attempt = 0; attempt < 20; attempt += 1) {
    const health = await getSonicHealth(sonicBaseUrl);
    if (health?.sim_session && health.viewer_window) {
      break;
    }
    await sleep(250);
  }

  return controlUrl;
}

export async function POST(request: Request) {
  const token = getArenaApiToken();
  if (!token) {
    return NextResponse.json({ error: "RUNROBOT_ARENA_API_TOKEN is not configured." }, { status: 500 });
  }

  const body = await request.json().catch(() => ({}));
  const assetPack = (body.assetPack ?? "parkour-v1") as AssetPackId;

  try {
    const sonicBaseUrl = getSonicBrowserBaseUrl();
    const [php, sonicControlUrl] = await Promise.all([
      createSimulation("amazon/php-parkour", assetPack, token),
      primeSonicRuntime(sonicBaseUrl),
    ]);

    if (!php.browser_url) {
      throw new Error("php-parkour did not return a browser URL.");
    }

    const phpBrowserUrl = new URL(php.browser_url);
    phpBrowserUrl.searchParams.set("embed", "1");

    return NextResponse.json({
      assetPack,
      left: {
        simulator: "amazon/php-parkour",
        simulationId: php.id,
        browserUrl: phpBrowserUrl.toString(),
      },
      right: {
        simulator: "nvidia/sonic",
        simulationId: `sim_local_sonic_${randomUUID().replace(/-/g, "")}`,
        browserUrl: `${sonicBaseUrl}/mediamtx/desktop/?controls=0&muted=1&autoplay=1&playsinline=1`,
        controlUrl: sonicControlUrl,
        walkReady: false,
      },
    });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Unable to launch the arena matchup." }, { status: 500 });
  }
}
