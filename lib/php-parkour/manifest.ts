import type { PhpParkourAssetProbe, PhpParkourEnvironment, PhpParkourSplatTransform } from "./types.ts";

export const DEFAULT_PHP_PARKOUR_SCENE_URL = "/vendor/php-parkour/mujoco_wasm/assets/scenes/g1_with_terrain.xml";
export const DEFAULT_PHP_PARKOUR_ENVIRONMENT_ID = "classic";

export const IDENTITY_SPLAT_TRANSFORM: PhpParkourSplatTransform = {
  position: [0, 0, 0],
  quaternion: [0, 0, 0, 1],
  scale: [1, 1, 1],
};

export const DEFAULT_PHP_PARKOUR_ENVIRONMENTS: PhpParkourEnvironment[] = [
  {
    id: DEFAULT_PHP_PARKOUR_ENVIRONMENT_ID,
    label: "Classic course",
    sceneUrl: DEFAULT_PHP_PARKOUR_SCENE_URL,
    splatTransform: IDENTITY_SPLAT_TRANSFORM,
    mainHiddenGeomPatterns: [],
    showClassicCourseVisuals: true,
  },
  {
    id: "drop-in-splat",
    label: "Drop-in splat",
    sceneUrl: DEFAULT_PHP_PARKOUR_SCENE_URL,
    splatUrl: "/vendor/php-parkour/environments/drop-in-splat/scene.ksplat",
    splatFileType: "ksplat",
    splatTransform: IDENTITY_SPLAT_TRANSFORM,
    mainHiddenGeomPatterns: ["^floor$", "^terrain_box_"],
    showClassicCourseVisuals: false,
  },
];

type FetchLike = typeof fetch;

async function assetExists(fetchImpl: FetchLike, url: string) {
  try {
    const response = await fetchImpl(url, { method: "HEAD", cache: "no-store" });
    if (response.ok) {
      return true;
    }
  } catch {}

  try {
    const response = await fetchImpl(url, {
      method: "GET",
      cache: "no-store",
      headers: {
        range: "bytes=0-0",
      },
    });
    return response.ok;
  } catch {
    return false;
  }
}

export function resolvePhpParkourEnvironment(environmentId: string | null | undefined) {
  return DEFAULT_PHP_PARKOUR_ENVIRONMENTS.find((environment) => environment.id === environmentId)
    ?? DEFAULT_PHP_PARKOUR_ENVIRONMENTS[0];
}

export async function probePhpParkourEnvironmentAssets(
  fetchImpl: FetchLike,
  environment: PhpParkourEnvironment,
): Promise<PhpParkourAssetProbe> {
  const missing: PhpParkourAssetProbe["missing"] = [];

  if (!(await assetExists(fetchImpl, environment.sceneUrl))) {
    missing.push({ kind: "scene", url: environment.sceneUrl });
  }

  if (environment.splatUrl && !(await assetExists(fetchImpl, environment.splatUrl))) {
    missing.push({ kind: "splat", url: environment.splatUrl });
  }

  if (environment.glbUrl && !(await assetExists(fetchImpl, environment.glbUrl))) {
    missing.push({ kind: "glb", url: environment.glbUrl });
  }

  return {
    environment,
    missing,
  };
}
