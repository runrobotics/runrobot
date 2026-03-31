import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import YAML from "yaml";

const packageDir = path.dirname(fileURLToPath(import.meta.url));
const vendorBaseUrl = (process.env.RUNROBOT_VENDOR_BASE_URL ?? "https://runrobot.sh").replace(/\/+$/, "");

function invariant(condition, message) {
  if (!condition) {
    throw new Error(message);
  }
}

async function readYaml(name) {
  const raw = await readFile(path.join(packageDir, name), "utf8");
  return YAML.parse(raw);
}

function toRemoteUrl(input) {
  if (/^https?:\/\//i.test(input)) {
    return input;
  }
  if (input.startsWith("/")) {
    return new URL(input, `${vendorBaseUrl}/`).toString();
  }
  return new URL(input, `file://${packageDir}/`).toString();
}

async function assetExists(url) {
  try {
    const head = await fetch(url, { method: "HEAD" });
    if (head.ok) {
      return true;
    }
  } catch {}

  try {
    const get = await fetch(url, {
      method: "GET",
      headers: {
        range: "bytes=0-0",
      },
    });
    return get.ok;
  } catch {
    return false;
  }
}

function countMatches(text, pattern) {
  return Array.from(text.matchAll(pattern)).length;
}

async function main() {
  const policy = await readYaml("policy.yaml");
  const robot = await readYaml("robot.yaml");
  const scene = await readYaml("scene.yaml");

  invariant(policy.apiVersion === "runrobot/v1alpha1", "policy.yaml apiVersion must be runrobot/v1alpha1");
  invariant(robot.apiVersion === "runrobot/v1alpha1", "robot.yaml apiVersion must be runrobot/v1alpha1");
  invariant(scene.apiVersion === "runrobot/v1alpha1", "scene.yaml apiVersion must be runrobot/v1alpha1");
  invariant(policy.kind === "Policy", "policy.yaml kind must be Policy");
  invariant(robot.kind === "Robot", "robot.yaml kind must be Robot");
  invariant(scene.kind === "Scene", "scene.yaml kind must be Scene");
  invariant(policy.runtime?.kind === "browser.mujoco.onnx", "policy runtime.kind must be browser.mujoco.onnx");
  invariant(policy.runtime?.adapter === "onnx_metadata_v1", "policy runtime.adapter must be onnx_metadata_v1 for this package");
  invariant(policy.refs?.robot === "./robot.yaml", "policy refs.robot must point at ./robot.yaml");
  invariant(policy.refs?.scene === "./scene.yaml", "policy refs.scene must point at ./scene.yaml");
  invariant(robot.mujoco?.sceneXml === scene.mujoco?.xml, "robot sceneXml must match scene xml");
  invariant(robot.robot?.key === "unitree/g1", "robot key must be unitree/g1");
  invariant(robot.control?.conversion === "joint_position_pd", "robot control conversion must be joint_position_pd");
  invariant(Array.isArray(policy.command?.fields) && policy.command.fields.length === 3, "policy command.fields must describe the 3-value locomotion command");

  const policyUrl = toRemoteUrl(policy.models?.policy);
  const depthUrl = toRemoteUrl(policy.models?.auxiliary?.depthBackbone);
  const sceneUrl = toRemoteUrl(scene.mujoco?.xml);

  invariant(await assetExists(policyUrl), `policy model is not reachable: ${policyUrl}`);
  invariant(await assetExists(depthUrl), `depth backbone is not reachable: ${depthUrl}`);
  invariant(await assetExists(sceneUrl), `scene xml is not reachable: ${sceneUrl}`);

  const response = await fetch(sceneUrl);
  invariant(response.ok, `failed to download scene xml: ${sceneUrl}`);
  const xml = await response.text();

  invariant(xml.includes(`body name="${robot.mujoco.rootBody}"`), `scene xml is missing root body ${robot.mujoco.rootBody}`);
  invariant(xml.includes(`body name="${robot.mujoco.torsoBody}"`), `scene xml is missing torso body ${robot.mujoco.torsoBody}`);
  invariant(xml.includes(`name="${robot.sensors.orientation}"`), `scene xml is missing orientation sensor ${robot.sensors.orientation}`);
  invariant(xml.includes(`name="${robot.sensors.angularVelocity}"`), `scene xml is missing gyro sensor ${robot.sensors.angularVelocity}`);
  invariant(countMatches(xml, /<motor\b/gi) >= 29, "scene xml should expose the expected G1 actuator set");
  invariant(countMatches(xml, /<joint\b[^>]*\bname="/gi) >= 29, "scene xml should expose the expected named joint set");

  console.log(`Validated ${policy.metadata.title}`);
  console.log(`Vendor base: ${vendorBaseUrl}`);
  console.log(`Scene: ${sceneUrl}`);
  console.log(`Policy: ${policyUrl}`);
  console.log(`Depth backbone: ${depthUrl}`);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
