import { NextResponse } from "next/server";

import { getApiBaseUrl, getArenaApiToken } from "@/lib/site";

export async function POST(request: Request) {
  const token = getArenaApiToken();
  if (!token) {
    return NextResponse.json({ error: "RUNROBOT_ARENA_API_TOKEN is not configured." }, { status: 500 });
  }

  const body = await request.json().catch(() => ({}));
  const matchupId = typeof body.matchupId === "string" ? body.matchupId : null;
  if (!matchupId) {
    return NextResponse.json({ error: "matchupId is required." }, { status: 400 });
  }

  const response = await fetch(`${getApiBaseUrl()}/matchups/${encodeURIComponent(matchupId)}/control`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      side: body.side,
      action: body.action,
    }),
    cache: "no-store",
  });

  const text = await response.text();
  const payload = text ? JSON.parse(text) : {};
  if (!response.ok) {
    const message = typeof payload?.error?.message === "string" ? payload.error.message : "Unable to send matchup control.";
    return NextResponse.json({ error: message }, { status: response.status });
  }

  return NextResponse.json(payload);
}
