import { NextResponse } from "next/server";

import { getApiBaseUrl, getArenaApiToken, getSonicBrowserBaseUrl } from "@/lib/site";
import type { AssetPackId } from "@/lib/types";

export const dynamic = "force-dynamic";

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

export async function POST(request: Request) {
  const token = getArenaApiToken();
  if (!token) {
    return NextResponse.json({ error: "RUNROBOT_ARENA_API_TOKEN is not configured." }, { status: 500 });
  }

  const body = await request.json().catch(() => ({}));
  const assetPack = (body.assetPack ?? "parkour-v1") as AssetPackId;

  try {
    const [php, sonic] = await Promise.all([
      createSimulation("amazon/php-parkour", assetPack, token),
      createSimulation("nvidia/sonic", assetPack, token),
    ]);

    if (!php.browser_url) {
      throw new Error("php-parkour did not return a browser URL.");
    }

    const sonicBaseUrl = getSonicBrowserBaseUrl();

    return NextResponse.json({
      assetPack,
      left: {
        simulator: "amazon/php-parkour",
        simulationId: php.id,
        browserUrl: php.browser_url,
      },
      right: {
        simulator: "nvidia/sonic",
        simulationId: sonic.id,
        browserUrl: `${sonicBaseUrl}/mediamtx/desktop/?controls=0&muted=1&autoplay=1&playsinline=1`,
        controlUrl: `${sonicBaseUrl}/api/key`,
      },
    });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Unable to launch the arena matchup." }, { status: 500 });
  }
}
