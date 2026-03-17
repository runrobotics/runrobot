import { NextResponse } from "next/server";

import { getApiBaseUrl, getArenaApiToken } from "@/lib/site";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const token = getArenaApiToken();
  if (!token) {
    return NextResponse.json({ error: "RUNROBOT_ARENA_API_TOKEN is not configured." }, { status: 500 });
  }

  const body = await request.json().catch(() => ({}));
  const response = await fetch(`${getApiBaseUrl()}/matchups`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      asset_pack: body.assetPack ?? "parkour-v1",
      robot: "unitree/g1",
      startup: "ready",
    }),
    cache: "no-store",
  });

  const text = await response.text();
  const payload = text ? JSON.parse(text) : {};
  if (!response.ok) {
    const message = typeof payload?.error?.message === "string" ? payload.error.message : "Unable to launch the arena matchup.";
    return NextResponse.json({ error: message }, { status: response.status });
  }

  return NextResponse.json(payload, { status: response.status });
}
