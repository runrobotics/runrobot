const defaultApiBaseUrl = "https://runrobot.sh/v1";
const defaultSonicBrowserBaseUrl = "http://204.12.171.105:6080";

export function getApiBaseUrl() {
  return (process.env.RUNROBOT_API_BASE_URL ?? process.env.NEXT_PUBLIC_RUNROBOT_API_BASE_URL ?? defaultApiBaseUrl).replace(/\/+$/, "");
}

export function getSiteBaseUrl() {
  return getApiBaseUrl().replace(/\/v1$/, "");
}

export function getArenaApiToken() {
  return process.env.RUNROBOT_ARENA_API_TOKEN ?? null;
}

export function getSonicBrowserBaseUrl() {
  return (process.env.RUNROBOT_SONIC_BROWSER_BASE_URL ?? defaultSonicBrowserBaseUrl).replace(/\/+$/, "");
}
