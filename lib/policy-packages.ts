import "server-only";

import { access, readFile, readdir } from "node:fs/promises";
import path from "node:path";

import YAML from "yaml";

import type {
  BrowserPolicyRunConfig,
  PolicyManifest,
  ResolvedPolicyPackage,
  RobotManifest,
  SceneManifest,
} from "@/lib/policy-package-types";

const packagesRoot = path.join(process.cwd(), "packages");

function invariant(condition: unknown, message: string): asserts condition {
  if (!condition) {
    throw new Error(message);
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function expectRecord(value: unknown, label: string) {
  invariant(isRecord(value), `${label} must be an object.`);
  return value;
}

function expectString(value: unknown, label: string) {
  invariant(typeof value === "string" && value.length > 0, `${label} must be a non-empty string.`);
  return value;
}

function expectNumber(value: unknown, label: string) {
  invariant(typeof value === "number" && Number.isFinite(value), `${label} must be a finite number.`);
  return value;
}

function expectBoolean(value: unknown, label: string) {
  invariant(typeof value === "boolean", `${label} must be a boolean.`);
  return value;
}

function expectStringArray(value: unknown, label: string) {
  invariant(Array.isArray(value), `${label} must be an array.`);
  return value.map((entry, index) => expectString(entry, `${label}[${index}]`));
}

function expectVector3(value: unknown, label: string): [number, number, number] {
  invariant(Array.isArray(value) && value.length === 3, `${label} must contain 3 numbers.`);
  return [
    expectNumber(value[0], `${label}[0]`),
    expectNumber(value[1], `${label}[1]`),
    expectNumber(value[2], `${label}[2]`),
  ];
}

function parsePolicyManifest(value: unknown): PolicyManifest {
  const manifest = expectRecord(value, "policy.yaml");
  const metadata = expectRecord(manifest.metadata, "policy.yaml metadata");
  const runtime = expectRecord(manifest.runtime, "policy.yaml runtime");
  const refs = expectRecord(manifest.refs, "policy.yaml refs");
  const models = expectRecord(manifest.models, "policy.yaml models");
  const observation = expectRecord(manifest.observation, "policy.yaml observation");
  const action = expectRecord(manifest.action, "policy.yaml action");
  const command = expectRecord(manifest.command, "policy.yaml command");
  const latency = expectRecord(manifest.latency, "policy.yaml latency");
  const reset = expectRecord(manifest.reset, "policy.yaml reset");
  const auxiliary = models.auxiliary == null ? undefined : expectRecord(models.auxiliary, "policy.yaml models.auxiliary");
  const browser = manifest.browser == null ? undefined : expectRecord(manifest.browser, "policy.yaml browser");

  const runtimeKind = expectString(runtime.kind, "policy.yaml runtime.kind");
  invariant(runtimeKind === "browser.mujoco.onnx", "policy.yaml runtime.kind must be browser.mujoco.onnx.");
  const adapter = expectString(runtime.adapter, "policy.yaml runtime.adapter");
  invariant(
    adapter === "onnx_metadata_v1" || adapter === "unitree_velocity_g1_v0",
    "policy.yaml runtime.adapter must be a supported browser adapter.",
  );

  return {
    apiVersion: expectString(manifest.apiVersion, "policy.yaml apiVersion") as PolicyManifest["apiVersion"],
    kind: expectString(manifest.kind, "policy.yaml kind") as PolicyManifest["kind"],
    metadata: {
      name: expectString(metadata.name, "policy.yaml metadata.name"),
      title: expectString(metadata.title, "policy.yaml metadata.title"),
      description: metadata.description == null ? undefined : expectString(metadata.description, "policy.yaml metadata.description"),
    },
    package: {
      version: expectString(expectRecord(manifest.package, "policy.yaml package").version, "policy.yaml package.version"),
    },
    runtime: {
      kind: runtimeKind,
      version: expectString(runtime.version, "policy.yaml runtime.version"),
      adapter,
    },
    refs: {
      robot: expectString(refs.robot, "policy.yaml refs.robot"),
      scene: expectString(refs.scene, "policy.yaml refs.scene"),
    },
    models: {
      policy: expectString(models.policy, "policy.yaml models.policy"),
      auxiliary: auxiliary
        ? {
            depthBackbone:
              auxiliary.depthBackbone == null
                ? undefined
                : expectString(auxiliary.depthBackbone, "policy.yaml models.auxiliary.depthBackbone"),
          }
        : undefined,
    },
    observation: {
      source: expectString(observation.source, "policy.yaml observation.source"),
      termOrder: expectString(observation.termOrder, "policy.yaml observation.termOrder"),
      history: expectString(observation.history, "policy.yaml observation.history"),
      scaling: expectString(observation.scaling, "policy.yaml observation.scaling"),
      clipping: expectString(observation.clipping, "policy.yaml observation.clipping"),
    },
    action: {
      decode: expectString(action.decode, "policy.yaml action.decode"),
    },
    command: {
      schema: expectString(command.schema, "policy.yaml command.schema"),
      fields: expectStringArray(command.fields, "policy.yaml command.fields"),
    },
    latency: {
      controlDt: expectNumber(latency.controlDt, "policy.yaml latency.controlDt"),
      warmupSteps: expectNumber(latency.warmupSteps, "policy.yaml latency.warmupSteps"),
    },
    reset: {
      mode: expectString(reset.mode, "policy.yaml reset.mode"),
      expects: expectStringArray(reset.expects, "policy.yaml reset.expects"),
    },
    browser: browser
      ? {
          environmentId:
            browser.environmentId == null
              ? undefined
              : expectString(browser.environmentId, "policy.yaml browser.environmentId"),
          showClassicCourseVisuals:
            browser.showClassicCourseVisuals == null
              ? undefined
              : expectBoolean(browser.showClassicCourseVisuals, "policy.yaml browser.showClassicCourseVisuals"),
        }
      : undefined,
  };
}

function parseRobotManifest(value: unknown): RobotManifest {
  const manifest = expectRecord(value, "robot.yaml");
  const metadata = expectRecord(manifest.metadata, "robot.yaml metadata");
  const robot = expectRecord(manifest.robot, "robot.yaml robot");
  const mujoco = expectRecord(manifest.mujoco, "robot.yaml mujoco");
  const joints = expectRecord(manifest.joints, "robot.yaml joints");
  const ordering = expectRecord(joints.ordering, "robot.yaml joints.ordering");
  const sensors = expectRecord(manifest.sensors, "robot.yaml sensors");
  const defaultPose = expectRecord(manifest.defaultPose, "robot.yaml defaultPose");
  const cameraMounts = expectRecord(manifest.cameraMounts, "robot.yaml cameraMounts");
  const depth = expectRecord(cameraMounts.depth, "robot.yaml cameraMounts.depth");
  const control = expectRecord(manifest.control, "robot.yaml control");

  return {
    apiVersion: expectString(manifest.apiVersion, "robot.yaml apiVersion") as RobotManifest["apiVersion"],
    kind: expectString(manifest.kind, "robot.yaml kind") as RobotManifest["kind"],
    metadata: {
      name: expectString(metadata.name, "robot.yaml metadata.name"),
      title: expectString(metadata.title, "robot.yaml metadata.title"),
      description: metadata.description == null ? undefined : expectString(metadata.description, "robot.yaml metadata.description"),
    },
    robot: {
      key: expectString(robot.key, "robot.yaml robot.key"),
    },
    mujoco: {
      embodiment: expectString(mujoco.embodiment, "robot.yaml mujoco.embodiment"),
      sceneXml: expectString(mujoco.sceneXml, "robot.yaml mujoco.sceneXml"),
      assetBundle: expectString(mujoco.assetBundle, "robot.yaml mujoco.assetBundle"),
      rootBody: expectString(mujoco.rootBody, "robot.yaml mujoco.rootBody"),
      torsoBody: expectString(mujoco.torsoBody, "robot.yaml mujoco.torsoBody"),
      actuatorSemantics: expectString(mujoco.actuatorSemantics, "robot.yaml mujoco.actuatorSemantics"),
    },
    joints: {
      ordering: {
        source: expectString(ordering.source, "robot.yaml joints.ordering.source"),
        field: expectString(ordering.field, "robot.yaml joints.ordering.field"),
      },
    },
    sensors: {
      orientation: expectString(sensors.orientation, "robot.yaml sensors.orientation"),
      angularVelocity: expectString(sensors.angularVelocity, "robot.yaml sensors.angularVelocity"),
    },
    defaultPose: {
      source: expectString(defaultPose.source, "robot.yaml defaultPose.source"),
      field: expectString(defaultPose.field, "robot.yaml defaultPose.field"),
    },
    cameraMounts: {
      depth: {
        body: expectString(depth.body, "robot.yaml cameraMounts.depth.body"),
        position: expectVector3(depth.position, "robot.yaml cameraMounts.depth.position"),
        eulerDegreesXYZ: expectVector3(depth.eulerDegreesXYZ, "robot.yaml cameraMounts.depth.eulerDegreesXYZ"),
      },
    },
    control: {
      conversion: expectString(control.conversion, "robot.yaml control.conversion"),
    },
  };
}

function parseSceneManifest(value: unknown): SceneManifest {
  const manifest = expectRecord(value, "scene.yaml");
  const metadata = expectRecord(manifest.metadata, "scene.yaml metadata");
  const mujoco = expectRecord(manifest.mujoco, "scene.yaml mujoco");
  const randomization = expectRecord(manifest.randomization, "scene.yaml randomization");
  const spawn = expectRecord(manifest.spawn, "scene.yaml spawn");
  const reset = expectRecord(manifest.reset, "scene.yaml reset");

  return {
    apiVersion: expectString(manifest.apiVersion, "scene.yaml apiVersion") as SceneManifest["apiVersion"],
    kind: expectString(manifest.kind, "scene.yaml kind") as SceneManifest["kind"],
    metadata: {
      name: expectString(metadata.name, "scene.yaml metadata.name"),
      title: expectString(metadata.title, "scene.yaml metadata.title"),
      description: metadata.description == null ? undefined : expectString(metadata.description, "scene.yaml metadata.description"),
    },
    mujoco: {
      xml: expectString(mujoco.xml, "scene.yaml mujoco.xml"),
      assetBundle: expectString(mujoco.assetBundle, "scene.yaml mujoco.assetBundle"),
    },
    randomization: {
      enabled: expectBoolean(randomization.enabled, "scene.yaml randomization.enabled"),
      knobs: expectStringArray(randomization.knobs, "scene.yaml randomization.knobs"),
    },
    spawn: {
      mode: expectString(spawn.mode, "scene.yaml spawn.mode"),
      deterministicSeedInputs: expectStringArray(
        spawn.deterministicSeedInputs,
        "scene.yaml spawn.deterministicSeedInputs",
      ),
    },
    reset: {
      mode: expectString(reset.mode, "scene.yaml reset.mode"),
      trigger: expectString(reset.trigger, "scene.yaml reset.trigger"),
    },
  };
}

async function readYamlFile(filePath: string) {
  const raw = await readFile(filePath, "utf8");
  return YAML.parse(raw) as unknown;
}

function resolveLocalPackagePath(packageDir: string, ref: string) {
  const resolved = path.resolve(packageDir, ref);
  const normalizedRoot = `${packageDir}${path.sep}`;
  invariant(resolved === packageDir || resolved.startsWith(normalizedRoot), `Manifest ref escapes package root: ${ref}`);
  return resolved;
}

export async function loadPolicyPackage(slug: string): Promise<ResolvedPolicyPackage | null> {
  const packageDir = path.join(packagesRoot, slug);
  try {
    await access(packageDir);
  } catch {
    return null;
  }

  const policyPath = path.join(packageDir, "policy.yaml");
  const policy = parsePolicyManifest(await readYamlFile(policyPath));
  const robot = parseRobotManifest(await readYamlFile(resolveLocalPackagePath(packageDir, policy.refs.robot)));
  const scene = parseSceneManifest(await readYamlFile(resolveLocalPackagePath(packageDir, policy.refs.scene)));

  invariant(policy.kind === "Policy", "policy.yaml kind must be Policy.");
  invariant(robot.kind === "Robot", "robot.yaml kind must be Robot.");
  invariant(scene.kind === "Scene", "scene.yaml kind must be Scene.");
  invariant(policy.apiVersion === "runrobot/v1alpha1", "policy.yaml apiVersion must be runrobot/v1alpha1.");
  invariant(robot.apiVersion === "runrobot/v1alpha1", "robot.yaml apiVersion must be runrobot/v1alpha1.");
  invariant(scene.apiVersion === "runrobot/v1alpha1", "scene.yaml apiVersion must be runrobot/v1alpha1.");
  invariant(robot.mujoco.sceneXml === scene.mujoco.xml, "robot.yaml and scene.yaml must resolve to the same scene XML for this package family.");

  return {
    slug,
    directory: packageDir,
    policy,
    robot,
    scene,
  };
}

export async function listPolicyPackages(): Promise<ResolvedPolicyPackage[]> {
  const entries = await readdir(packagesRoot, { withFileTypes: true });
  const bundles = await Promise.all(
    entries
      .filter((entry) => entry.isDirectory())
      .map(async (entry) => loadPolicyPackage(entry.name)),
  );

  return bundles
    .filter((bundle): bundle is ResolvedPolicyPackage => bundle !== null)
    .sort((left, right) => left.policy.metadata.title.localeCompare(right.policy.metadata.title));
}

export function toBrowserPolicyRunConfig(bundle: ResolvedPolicyPackage): BrowserPolicyRunConfig {
  return {
    slug: bundle.slug,
    policyTitle: bundle.policy.metadata.title,
    robotTitle: bundle.robot.metadata.title,
    sceneTitle: bundle.scene.metadata.title,
    sceneUrl: bundle.scene.mujoco.xml,
    modelUrl: bundle.policy.models.policy,
    depthModelUrl: bundle.policy.models.auxiliary?.depthBackbone ?? null,
    controlDt: bundle.policy.latency.controlDt,
    runtimeAdapter: bundle.policy.runtime.adapter,
    showClassicCourseVisuals: bundle.policy.browser?.showClassicCourseVisuals ?? true,
  };
}
