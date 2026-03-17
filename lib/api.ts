import type {
  AssetPackId,
  CreateMatchupControlRequest,
  CreateMatchupRequest,
  CreateSimulationRequest,
  Leaderboard,
  MatchupControlResponse,
  MatchupResource,
  SimulationCatalog,
  SimulationResource,
  VoteRequest,
} from "@/lib/types";

const API_BASE_URL = (process.env.NEXT_PUBLIC_RUNROBOT_API_BASE_URL ?? "https://runrobot.sh/v1").replace(/\/+$/, "");

function toErrorMessage(payload: unknown, fallback: string) {
  if (payload && typeof payload === "object" && "error" in payload) {
    const error = (payload as { error?: unknown }).error;
    if (error && typeof error === "object" && "message" in error) {
      return String((error as { message: unknown }).message);
    }
  }

  return fallback;
}

async function request<T>(path: string, init: RequestInit = {}, token?: string) {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...init,
    headers: {
      ...(init.body ? { "Content-Type": "application/json" } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(init.headers ?? {}),
    },
    cache: init.method === "GET" || !init.method ? "no-store" : undefined,
  });

  const text = await response.text();
  const payload = text ? JSON.parse(text) : null;

  if (!response.ok) {
    throw new Error(toErrorMessage(payload, text || `Request failed with status ${response.status}`));
  }

  return payload as T;
}

export async function getCatalog() {
  return request<SimulationCatalog>("/catalog");
}

export async function createSimulation(input: CreateSimulationRequest, token: string) {
  return request<{ simulation: SimulationResource }>(
    "/simulations",
    {
      method: "POST",
      body: JSON.stringify(input),
    },
    token,
  );
}

export async function getSimulation(simulationId: string, token: string) {
  return request<{ simulation: SimulationResource }>(`/simulations/${simulationId}`, {}, token);
}

export async function createMatchup(input: CreateMatchupRequest, token: string) {
  return request<{ matchup: MatchupResource }>(
    "/matchups",
    {
      method: "POST",
      body: JSON.stringify(input),
    },
    token,
  );
}

export async function getMatchup(matchupId: string, token: string) {
  return request<{ matchup: MatchupResource }>(`/matchups/${matchupId}`, {}, token);
}

export async function controlMatchup(matchupId: string, input: CreateMatchupControlRequest, token: string) {
  return request<MatchupControlResponse>(
    `/matchups/${matchupId}/control`,
    {
      method: "POST",
      body: JSON.stringify(input),
    },
    token,
  );
}

export async function getLeaderboard(assetPack: AssetPackId) {
  const search = new URLSearchParams({ asset_pack: assetPack });
  return request<{ leaderboard: Leaderboard }>(`/leaderboard?${search.toString()}`);
}

export async function submitVote(input: VoteRequest, token?: string) {
  return request<{ ok: true; leaderboard: Leaderboard }>(
    "/votes",
    {
      method: "POST",
      body: JSON.stringify(input),
    },
    token,
  );
}
