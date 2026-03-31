export type ManifestMetadata = {
  name: string;
  title: string;
  description?: string;
};

export type PolicyManifest = {
  apiVersion: "runrobot/v1alpha1";
  kind: "Policy";
  metadata: ManifestMetadata;
  package: {
    version: string;
  };
  runtime: {
    kind: "browser.mujoco.onnx";
    version: string;
    adapter: "onnx_metadata_v1" | "unitree_velocity_g1_v0";
  };
  refs: {
    robot: string;
    scene: string;
  };
  models: {
    policy: string;
    auxiliary?: {
      depthBackbone?: string;
    };
  };
  observation: {
    source: string;
    termOrder: string;
    history: string;
    scaling: string;
    clipping: string;
  };
  action: {
    decode: string;
  };
  command: {
    schema: string;
    fields: string[];
  };
  latency: {
    controlDt: number;
    warmupSteps: number;
  };
  reset: {
    mode: string;
    expects: string[];
  };
  browser?: {
    environmentId?: string;
    showClassicCourseVisuals?: boolean;
  };
};

export type RobotManifest = {
  apiVersion: "runrobot/v1alpha1";
  kind: "Robot";
  metadata: ManifestMetadata;
  robot: {
    key: string;
  };
  mujoco: {
    embodiment: string;
    sceneXml: string;
    assetBundle: string;
    rootBody: string;
    torsoBody: string;
    actuatorSemantics: string;
  };
  joints: {
    ordering: {
      source: string;
      field: string;
    };
  };
  sensors: {
    orientation: string;
    angularVelocity: string;
  };
  defaultPose: {
    source: string;
    field: string;
  };
  cameraMounts: {
    depth: {
      body: string;
      position: [number, number, number];
      eulerDegreesXYZ: [number, number, number];
    };
  };
  control: {
    conversion: string;
  };
};

export type SceneManifest = {
  apiVersion: "runrobot/v1alpha1";
  kind: "Scene";
  metadata: ManifestMetadata;
  mujoco: {
    xml: string;
    assetBundle: string;
  };
  randomization: {
    enabled: boolean;
    knobs: string[];
  };
  spawn: {
    mode: string;
    deterministicSeedInputs: string[];
  };
  reset: {
    mode: string;
    trigger: string;
  };
};

export type ResolvedPolicyPackage = {
  slug: string;
  directory: string;
  policy: PolicyManifest;
  robot: RobotManifest;
  scene: SceneManifest;
};

export type BrowserPolicyRunConfig = {
  slug: string;
  policyTitle: string;
  robotTitle: string;
  sceneTitle: string;
  sceneUrl: string;
  modelUrl: string;
  depthModelUrl: string | null;
  controlDt: number;
  runtimeAdapter: "onnx_metadata_v1" | "unitree_velocity_g1_v0";
  showClassicCourseVisuals: boolean;
};
