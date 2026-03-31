export type RuntimeAdapter = "onnx_metadata_v1" | "unitree_velocity_g1_v0";

export type MetadataPolicyConfig = {
  observationNames?: string[];
};

export type UnitreeVelocityConfig = {
  jointIdsMap: number[];
  actionScale: number[];
  actionOffset: number[];
  defaultJointPos: number[];
  stiffness: number[];
  damping: number[];
  commandRanges?: {
    x?: [number, number];
    y?: [number, number];
    yaw?: [number, number];
  };
};

export type PhpParkourSplatFileType = "spz" | "ksplat" | "ply" | "splat";

export type PhpParkourVector3 = [number, number, number];

export type PhpParkourQuaternion = [number, number, number, number];

export type PhpParkourSplatTransform = {
  position: PhpParkourVector3;
  quaternion: PhpParkourQuaternion;
  scale: PhpParkourVector3;
};

export type PhpParkourEnvironment = {
  id: string;
  label: string;
  sceneUrl: string;
  splatUrl?: string;
  splatFileType?: PhpParkourSplatFileType;
  glbUrl?: string;
  splatTransform: PhpParkourSplatTransform;
  mainHiddenGeomPatterns: string[];
  showClassicCourseVisuals: boolean;
};

export type PhpParkourAssetProbe = {
  environment: PhpParkourEnvironment;
  missing: Array<{
    kind: "scene" | "splat" | "glb";
    url: string;
  }>;
};

export type PhpParkourSnapshot = {
  phase: "idle" | "loading" | "ready" | "error";
  requestedEnvironmentId: string;
  activeEnvironmentId: string;
  overlayLoaded: boolean;
  paused: boolean;
  highSpeedMode: boolean;
  warnings: string[];
  error: string | null;
  assetProbe: PhpParkourAssetProbe | null;
};

export type PhpParkourPolicy = {
  runtimeAdapter: RuntimeAdapter;
  modelUrl: string;
  depthModelUrl?: string | null;
  controlDt: number;
  metadataConfig?: MetadataPolicyConfig | null;
  unitreeVelocityConfig?: UnitreeVelocityConfig | null;
  autoForward?: boolean;
};

export type PhpParkourRuntimeOptions = {
  canvas: HTMLCanvasElement;
  environment: PhpParkourEnvironment;
  policy: PhpParkourPolicy;
  onSnapshot?: (snapshot: PhpParkourSnapshot) => void;
};
