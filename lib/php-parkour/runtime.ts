import type { MainModule, MjData, MjModel } from "mujoco-js";
import type * as ThreeModule from "three";

import { DEFAULT_PHP_PARKOUR_ENVIRONMENT_ID, probePhpParkourEnvironmentAssets } from "./manifest.ts";
import { DragStateManager } from "./drag-state-manager.js";
import { PolicyController } from "./policy-controller.js";
import {
  drawTendonsAndFlex,
  getPosition,
  getQuaternion,
  loadSceneIntoThree,
  mountSceneToVirtualFs,
  standardNormal,
  toMujocoPos,
} from "./scene-utils.js";
import type { PhpParkourEnvironment, PhpParkourRuntimeOptions, PhpParkourSnapshot } from "./types.ts";

const MUJOCO_BROWSER_MODULE_URL = "/vendor/php-parkour/lib/mujoco_wasm.js";
const SPARK_BROWSER_MODULE_URL = "/vendor/php-parkour/spark/spark.module.js";

type PhpParkourQaState = {
  version: 1;
  phase: PhpParkourSnapshot["phase"];
  paused: boolean;
  highSpeedMode: boolean;
  overlayLoaded: boolean;
  activeEnvironmentId: string;
  policyStepCounter: number;
  resetCount: number;
  mujocoTime: number;
  pelvisPosition: [number, number, number] | null;
  pelvisYawRadians: number | null;
  cameraPosition: [number, number, number] | null;
  discreteCommand: number[] | null;
  velocityCommand: number[] | null;
};

declare global {
  interface Window {
    __RUNROBOT_QA__?: PhpParkourQaState;
    __RUNROBOT_QA_STEP__?: (frameCount?: number) => Promise<PhpParkourQaState | undefined>;
  }
}

const DEFAULT_JOINT_POS = [
  0.162997201, -0.0361181423, -0.0214254409, 0.267154634, -0.174296871, 0.212671682,
  0.282425106, -0.0584460497, -0.556104779, 0.126711249, -0.123827517, -0.190653816,
  0.000492588617, -0.0195334535, 0.428676069,
  -0.00628881808, 0.161155701, 0.236345276, 0.980316162, 0.15456377, 0.0774896815, 0.0205286704, -0.128641531,
  -0.0847690701, -0.255017966, 1.09530210, -0.134532213, 0.0875737667, 0.0601755157,
];

type OrbitControlsType = {
  update(): void;
  dispose(): void;
  enabled: boolean;
  target: {
    set(x: number, y: number, z: number): void;
    copy(vector: ThreeModule.Vector3): void;
  };
  panSpeed: number;
  zoomSpeed: number;
  enableDamping: boolean;
  dampingFactor: number;
  screenSpacePanning: boolean;
};

type RuntimeLibraries = {
  mujoco: MainModule;
  three: typeof ThreeModule;
  OrbitControls: new (camera: ThreeModule.PerspectiveCamera, domElement: HTMLCanvasElement) => OrbitControlsType;
  GLTFLoader: typeof import("three/examples/jsm/loaders/GLTFLoader.js")["GLTFLoader"];
  DragStateManager: typeof DragStateManager;
  mountSceneToVirtualFs: typeof mountSceneToVirtualFs;
  loadSceneIntoThree: typeof loadSceneIntoThree;
  drawTendonsAndFlex: typeof drawTendonsAndFlex;
  getPosition: typeof getPosition;
  getQuaternion: typeof getQuaternion;
  standardNormal: typeof standardNormal;
  toMujocoPos: typeof toMujocoPos;
  PolicyController: typeof PolicyController;
  SparkRenderer?: new (...args: any[]) => any;
  SplatMesh?: new (...args: any[]) => any;
  SplatFileType?: Record<string, number | string>;
};

async function loadRuntimeLibraries(): Promise<RuntimeLibraries> {
  const [
    { default: loadMujoco },
    three,
    orbitModule,
    gltfLoaderModule,
  ] = await Promise.all([
    import(/* webpackIgnore: true */ MUJOCO_BROWSER_MODULE_URL),
    import("three"),
    import("three/examples/jsm/controls/OrbitControls.js"),
    import("three/examples/jsm/loaders/GLTFLoader.js"),
  ]);

  return {
    mujoco: await loadMujoco(),
    three,
    OrbitControls: orbitModule.OrbitControls,
    GLTFLoader: gltfLoaderModule.GLTFLoader,
    DragStateManager,
    mountSceneToVirtualFs,
    loadSceneIntoThree,
    drawTendonsAndFlex,
    getPosition,
    getQuaternion,
    standardNormal,
    toMujocoPos,
    PolicyController,
  };
}

async function loadSparkLibraries() {
  const sparkModule = await import(/* webpackIgnore: true */ SPARK_BROWSER_MODULE_URL);
  return {
    SparkRenderer: sparkModule.SparkRenderer as NonNullable<RuntimeLibraries["SparkRenderer"]>,
    SplatMesh: sparkModule.SplatMesh as NonNullable<RuntimeLibraries["SplatMesh"]>,
    SplatFileType: sparkModule.SplatFileType as NonNullable<RuntimeLibraries["SplatFileType"]>,
  };
}

function cloneSnapshot(snapshot: PhpParkourSnapshot): PhpParkourSnapshot {
  return {
    ...snapshot,
    warnings: [...snapshot.warnings],
    assetProbe: snapshot.assetProbe
      ? {
          environment: snapshot.assetProbe.environment,
          missing: [...snapshot.assetProbe.missing],
        }
      : null,
  };
}

function matchesEnvironmentPattern(
  mesh: ThreeModule.Mesh,
  patterns: string[],
) {
  const metadata = (mesh.userData?.phpParkour ?? {}) as {
    geomName?: string;
    meshName?: string;
    bodyName?: string;
  };

  const haystacks = [metadata.geomName ?? "", metadata.meshName ?? "", metadata.bodyName ?? ""];
  return patterns.some((pattern) => {
    const matcher = new RegExp(pattern);
    return haystacks.some((entry) => matcher.test(entry));
  });
}

function isEditableTarget(target: EventTarget | null) {
  if (!(target instanceof HTMLElement)) {
    return false;
  }

  const tagName = target.tagName.toLowerCase();
  return target.isContentEditable || tagName === "input" || tagName === "textarea" || tagName === "select";
}

function toVector3Array(vector: ThreeModule.Vector3 | null): [number, number, number] | null {
  if (!vector) {
    return null;
  }

  return [vector.x, vector.y, vector.z];
}

function getYawFromQuaternion(quaternion: ThreeModule.Quaternion | null) {
  if (!quaternion) {
    return null;
  }

  const siny = 2 * ((quaternion.w * quaternion.z) + (quaternion.x * quaternion.y));
  const cosy = 1 - 2 * ((quaternion.y * quaternion.y) + (quaternion.z * quaternion.z));
  return Math.atan2(siny, cosy);
}

export class PhpParkourRuntime {
  private readonly canvas: HTMLCanvasElement;
  private readonly environment: PhpParkourEnvironment;
  private readonly policy: PhpParkourRuntimeOptions["policy"];
  private readonly onSnapshot?: (snapshot: PhpParkourSnapshot) => void;
  private readonly snapshot: PhpParkourSnapshot;

  private libraries: RuntimeLibraries | null = null;
  private scene: ThreeModule.Scene | null = null;
  private camera: ThreeModule.PerspectiveCamera | null = null;
  private renderer: ThreeModule.WebGLRenderer | null = null;
  private controls: OrbitControlsType | null = null;
  private resizeObserver: ResizeObserver | null = null;
  private depthCameraView: ThreeModule.PerspectiveCamera | null = null;
  private depthTarget: ThreeModule.WebGLRenderTarget | null = null;
  private depthInferenceScene: ThreeModule.Scene | null = null;
  private depthInferenceCamera: ThreeModule.OrthographicCamera | null = null;
  private depthInferenceMaterial: ThreeModule.ShaderMaterial | null = null;
  private depthInferenceTarget: ThreeModule.WebGLRenderTarget | null = null;
  private depthPixels: Float32Array = new Float32Array(0);
  private depthFrame: Float32Array = new Float32Array(0);
  private dragStateManager: InstanceType<RuntimeLibraries["DragStateManager"]> | null = null;
  private sparkRenderer: any = null;
  private splatMesh: any = null;
  private overlayRoot: ThreeModule.Object3D | null = null;

  private mujoco: MainModule | null = null;
  private model: MjModel | null = null;
  private data: MjData | null = null;
  private bodies: Record<number, ThreeModule.Group> = {};
  private lights: ThreeModule.Light[] = [];
  private mujocoRoot: ThreeModule.Group | null = null;
  private pelvisBody: ThreeModule.Group | null = null;
  private pelvisFollowOffset: ThreeModule.Vector3 | null = null;
  private depthCameraAnchorBody: ThreeModule.Group | null = null;
  private policyController: InstanceType<RuntimeLibraries["PolicyController"]> | null = null;
  private policyStepCounter = 0;
  private policyDecimation = 1;
  private mujocoTime = 0;
  private animationActive = false;
  private destroyed = false;
  private paused = false;
  private resetCount = 0;
  private handleRuntimeKeyDown: ((event: KeyboardEvent) => void) | null = null;

  constructor(options: PhpParkourRuntimeOptions) {
    this.canvas = options.canvas;
    this.environment = options.environment;
    this.policy = options.policy;
    this.onSnapshot = options.onSnapshot;
    this.snapshot = {
      phase: "idle",
      requestedEnvironmentId: options.environment.id,
      activeEnvironmentId: options.environment.id,
      overlayLoaded: false,
      paused: false,
      highSpeedMode: true,
      warnings: [],
      error: null,
      assetProbe: null,
    };
  }

  getSnapshot() {
    return cloneSnapshot(this.snapshot);
  }

  async init() {
    this.snapshot.phase = "loading";
    this.emitSnapshot();

    const probe = await probePhpParkourEnvironmentAssets(fetch, this.environment);
    this.snapshot.assetProbe = probe;
    if (probe.missing.some((entry) => entry.kind === "scene")) {
      this.snapshot.phase = "error";
      this.snapshot.error = `Missing php-parkour scene asset: ${probe.missing.map((entry) => entry.url).join(", ")}`;
      this.emitSnapshot();
      return;
    }

    const libraries = await loadRuntimeLibraries();
    if (this.destroyed) {
      return;
    }

    try {
      this.libraries = libraries;
      this.mujoco = libraries.mujoco;
      this.setupThreeScene(libraries);
      await this.loadScene(libraries);
      await this.initPolicy(libraries);
      this.applySceneInitialState({ resetData: false, rebindCameras: true });
      await this.loadVisualOverlay(libraries, probe);
      this.bindRuntimeKeyboard();
      this.syncInteractiveState();

      this.snapshot.phase = "ready";
      this.snapshot.error = null;
      this.emitSnapshot();

      this.animationActive = true;
      this.renderer?.setAnimationLoop((timeMs: number) => {
        void this.render(timeMs);
      });
    } catch (error) {
      console.error("Failed to initialize php-parkour runtime", error);
      this.snapshot.phase = "error";
      this.snapshot.error = error instanceof Error ? error.message : "Unable to initialize the php-parkour runtime.";
      this.emitSnapshot();
      await this.destroy();
    }
  }

  async destroy() {
    this.destroyed = true;
    this.animationActive = false;
    this.renderer?.setAnimationLoop(null);
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    this.dragStateManager?.dispose();
    this.controls?.dispose();
    this.splatMesh?.dispose?.();
    this.overlayRoot?.removeFromParent();
    await this.policyController?.dispose?.();
    if (this.handleRuntimeKeyDown) {
      window.removeEventListener("keydown", this.handleRuntimeKeyDown);
      this.handleRuntimeKeyDown = null;
    }
    this.depthTarget?.dispose();
    this.depthInferenceTarget?.dispose();
    this.depthInferenceMaterial?.dispose();
    this.renderer?.dispose();
    this.model?.delete();
    this.data?.delete();
    this.model = null;
    this.data = null;
    this.mujocoRoot = null;
    this.overlayRoot = null;
    this.clearQaState();
  }

  reset() {
    this.paused = false;
    this.resetCount += 1;
    this.applySceneInitialState({ resetData: true, rebindCameras: false });
    this.syncInteractiveState();
  }

  setPaused(paused: boolean) {
    if (this.paused === paused) {
      return;
    }

    this.paused = paused;
    this.syncInteractiveState();
  }

  togglePaused() {
    this.setPaused(!this.paused);
    return this.paused;
  }

  isPaused() {
    return this.paused;
  }

  getHighSpeedMode() {
    return this.policyController?.highSpeedMode ?? this.snapshot.highSpeedMode;
  }

  private emitSnapshot() {
    this.onSnapshot?.(this.getSnapshot());
    this.syncQaState();
  }

  private syncInteractiveState() {
    const highSpeedMode = this.policyController?.highSpeedMode ?? this.snapshot.highSpeedMode;
    if (this.snapshot.paused === this.paused && this.snapshot.highSpeedMode === highSpeedMode) {
      this.syncQaState();
      return;
    }

    this.snapshot.paused = this.paused;
    this.snapshot.highSpeedMode = highSpeedMode;
    this.emitSnapshot();
  }

  private syncQaState() {
    if (typeof window === "undefined") {
      return;
    }

    const policyController = this.policyController as {
      joystickState?: Float32Array | number[];
      commandVector?: Float32Array | number[];
      highSpeedMode?: boolean;
    } | null;

    window.__RUNROBOT_QA__ = {
      version: 1,
      phase: this.snapshot.phase,
      paused: this.paused,
      highSpeedMode: policyController?.highSpeedMode ?? this.snapshot.highSpeedMode,
      overlayLoaded: this.snapshot.overlayLoaded,
      activeEnvironmentId: this.snapshot.activeEnvironmentId,
      policyStepCounter: this.policyStepCounter,
      resetCount: this.resetCount,
      mujocoTime: this.mujocoTime,
      pelvisPosition: toVector3Array(this.pelvisBody?.position ?? null),
      pelvisYawRadians: getYawFromQuaternion(this.pelvisBody?.quaternion ?? null),
      cameraPosition: toVector3Array(this.camera?.position ?? null),
      discreteCommand: policyController?.joystickState ? Array.from(policyController.joystickState) : null,
      velocityCommand: policyController?.commandVector ? Array.from(policyController.commandVector) : null,
    };
    window.__RUNROBOT_QA_STEP__ = async (frameCount = 1) => this.stepQaFrames(frameCount);
  }

  private clearQaState() {
    if (typeof window === "undefined") {
      return;
    }

    delete window.__RUNROBOT_QA__;
    delete window.__RUNROBOT_QA_STEP__;
  }

  private async stepQaFrames(frameCount = 1) {
    const clampedFrameCount = Math.max(1, Math.floor(frameCount));
    const frameMs = 1000 / 60;

    for (let frameIndex = 0; frameIndex < clampedFrameCount; frameIndex += 1) {
      await this.render(this.mujocoTime + frameMs);
    }

    this.syncQaState();
    return typeof window === "undefined" ? undefined : window.__RUNROBOT_QA__;
  }

  private bindRuntimeKeyboard() {
    if (this.handleRuntimeKeyDown) {
      return;
    }

    this.handleRuntimeKeyDown = (event: KeyboardEvent) => {
      if (isEditableTarget(event.target)) {
        return;
      }

      if (event.key === " " || event.code === "Space") {
        this.togglePaused();
        event.preventDefault();
        return;
      }

      if (event.key === "Backspace") {
        this.reset();
        event.preventDefault();
      }
    };

    window.addEventListener("keydown", this.handleRuntimeKeyDown);
  }

  private warn(message: string) {
    if (this.snapshot.warnings.includes(message)) {
      return;
    }

    this.snapshot.warnings = [...this.snapshot.warnings, message];
    this.emitSnapshot();
  }

  private setupThreeScene(libraries: RuntimeLibraries) {
    const three = libraries.three;
    const scene = new three.Scene();
    const camera = new three.PerspectiveCamera(45, 1, 0.001, 500);
    camera.position.set(2.0, 1.7, 1.7);
    scene.add(camera);

    const depthCameraView = new three.PerspectiveCamera(58.4, 106 / 60, 0.3, 3.0);
    depthCameraView.position.set(3.0, 2.0, 3.0);
    depthCameraView.lookAt(0, 0.7, 0);
    depthCameraView.layers.set(1);
    scene.add(depthCameraView);

    scene.background = new three.Color(0.15, 0.25, 0.35);

    const ambientLight = new three.AmbientLight(0xffffff, 0.1 * 3.14);
    scene.add(ambientLight);

    const spotlight = new three.SpotLight();
    spotlight.angle = 1.11;
    spotlight.distance = 10000;
    spotlight.penumbra = 0.5;
    spotlight.castShadow = true;
    spotlight.intensity = spotlight.intensity * 3.14 * 10.0;
    spotlight.shadow.mapSize.width = 1024;
    spotlight.shadow.mapSize.height = 1024;
    spotlight.shadow.camera.near = 0.1;
    spotlight.shadow.camera.far = 100;
    spotlight.position.set(0, 3, 3);
    const spotlightTarget = new three.Object3D();
    spotlightTarget.position.set(0, 1, 0);
    scene.add(spotlightTarget);
    spotlight.target = spotlightTarget;
    scene.add(spotlight);

    const hemiLight = new three.HemisphereLight(0xbfd8ff, 0x1f2a3a, 0.35 * 2.0);
    hemiLight.position.set(0, 6, 0);
    scene.add(hemiLight);

    const fillLeft = new three.DirectionalLight(0xffffff, 0.28 * 2.0);
    fillLeft.position.set(-4, 3, 2);
    scene.add(fillLeft);

    const fillRight = new three.DirectionalLight(0xffffff, 0.22 * 2.0);
    fillRight.position.set(4, 2.5, -1.5);
    scene.add(fillRight);

    const renderer = new three.WebGLRenderer({
      canvas: this.canvas,
      antialias: false,
      alpha: false,
    });
    renderer.setPixelRatio(1);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = three.PCFSoftShadowMap;
    three.ColorManagement.enabled = false;
    renderer.outputColorSpace = three.LinearSRGBColorSpace;
    (renderer as ThreeModule.WebGLRenderer & { useLegacyLights?: boolean }).useLegacyLights = true;

    const depthTarget = new three.WebGLRenderTarget(106, 60);
    depthTarget.texture.minFilter = three.NearestFilter;
    depthTarget.texture.magFilter = three.NearestFilter;
    depthTarget.texture.generateMipmaps = false;
    depthTarget.depthTexture = new three.DepthTexture(106, 60);
    depthTarget.depthTexture.format = three.DepthFormat;
    depthTarget.depthTexture.type = three.FloatType;

    const depthInferenceMaterial = new three.ShaderMaterial({
      uniforms: {
        tDepth: { value: depthTarget.depthTexture },
        cameraNear: { value: depthCameraView.near },
        cameraFar: { value: depthCameraView.far },
      },
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = vec4(position.xy, 0.0, 1.0);
        }
      `,
      fragmentShader: `
        #include <packing>
        uniform sampler2D tDepth;
        uniform float cameraNear;
        uniform float cameraFar;
        varying vec2 vUv;
        void main() {
          float depth = texture2D(tDepth, vUv).x;
          float viewZ = perspectiveDepthToViewZ(depth, cameraNear, cameraFar);
          float linearDepth = -viewZ;
          gl_FragColor = vec4(linearDepth, 0.0, 0.0, 1.0);
        }
      `,
    });

    const depthInferenceScene = new three.Scene();
    depthInferenceScene.add(new three.Mesh(new three.PlaneGeometry(2, 2), depthInferenceMaterial));
    const depthInferenceCamera = new three.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const depthInferenceTarget = new three.WebGLRenderTarget(106, 60, {
      type: three.FloatType,
      format: three.RGBAFormat,
      minFilter: three.NearestFilter,
      magFilter: three.NearestFilter,
      depthBuffer: false,
      stencilBuffer: false,
    });

    const controls = new libraries.OrbitControls(camera, this.canvas);
    controls.target.set(0, 0.7, 0);
    controls.panSpeed = 2;
    controls.zoomSpeed = 1;
    controls.enableDamping = true;
    controls.dampingFactor = 0.1;
    controls.screenSpacePanning = true;
    controls.update();

    const container = this.canvas.parentElement ?? this.canvas;
    const dragStateManager = new libraries.DragStateManager(scene, renderer, camera, container, controls);

    this.scene = scene;
    this.camera = camera;
    this.renderer = renderer;
    this.controls = controls;
    this.depthCameraView = depthCameraView;
    this.depthTarget = depthTarget;
    this.depthInferenceScene = depthInferenceScene;
    this.depthInferenceCamera = depthInferenceCamera;
    this.depthInferenceMaterial = depthInferenceMaterial;
    this.depthInferenceTarget = depthInferenceTarget;
    this.dragStateManager = dragStateManager;
    this.pelvisFollowOffset = new three.Vector3(-4.0, 1.5, 0.0);
    this.depthPixels = new Float32Array(106 * 60 * 4);
    this.depthFrame = new Float32Array(106 * 60);

    this.resizeObserver = new ResizeObserver(() => {
      this.resizeRenderer();
    });
    this.resizeObserver.observe(container);
    this.resizeRenderer();
  }

  private resizeRenderer() {
    if (!this.renderer || !this.camera || !this.canvas) {
      return;
    }

    const width = Math.max(1, this.canvas.clientWidth || this.canvas.parentElement?.clientWidth || 1);
    const height = Math.max(1, this.canvas.clientHeight || this.canvas.parentElement?.clientHeight || 1);
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }

  private async loadScene(libraries: RuntimeLibraries) {
    if (!this.scene) {
      return;
    }

    const fs = libraries.mujoco.FS as MainModule["FS"];
    const scenePath = await libraries.mountSceneToVirtualFs(fetch, fs, this.environment.sceneUrl, "/runrobot", "scene.xml");
    const [model, data, bodies, lights] = libraries.loadSceneIntoThree(libraries.mujoco, scenePath, this);

    this.model = model;
    this.data = data;
    this.bodies = bodies;
    this.lights = lights;
  }

  private applySceneInitialState({ resetData, rebindCameras }: { resetData: boolean; rebindCameras: boolean }) {
    if (!this.mujoco || !this.model || !this.data) {
      return;
    }

    if (resetData) {
      this.mujoco.mj_resetData(this.model, this.data);
    }

    const startQpos = 7;
    const startQvel = 6;
    const defaultJointPos = this.policyController?.defaultJointPos ?? DEFAULT_JOINT_POS;
    const canApplyJointInit =
      (startQpos + defaultJointPos.length) <= this.data.qpos.length &&
      (startQvel + defaultJointPos.length) <= this.data.qvel.length;
    if (canApplyJointInit) {
      for (let index = 0; index < defaultJointPos.length; index += 1) {
        this.data.qpos[startQpos + index] = defaultJointPos[index]!;
        this.data.qvel[startQvel + index] = 0.0;
      }
    }

    this.mujoco.mj_forward(this.model, this.data);
    if (rebindCameras) {
      this.bindTrackingTargets();
    }

    this.policyController?.reset?.();
    this.policyController?._updateCommandState?.();
    this.policyStepCounter = 0;
    this.syncInteractiveState();
  }

  private bindTrackingTargets() {
    if (!this.camera || !this.controls || !this.depthCameraView) {
      return;
    }

    this.pelvisBody = Object.values(this.bodies).find((body) => body?.name === "pelvis") ?? null;
    if (this.pelvisBody && this.pelvisFollowOffset) {
      this.camera.position.copy(this.pelvisBody.position).add(this.pelvisFollowOffset);
      this.controls.target.copy(this.pelvisBody.position);
      this.controls.update();
    }

    const depthAnchorNames = ["torso_link", "torso", "trunk", "waist_roll_link", "pelvis"];
    this.depthCameraAnchorBody =
      depthAnchorNames
        .map((name) => Object.values(this.bodies).find((body) => body?.name === name) ?? null)
        .find(Boolean)
      ?? Object.values(this.bodies).find((body) => typeof body?.name === "string" && body.name.includes("torso"))
      ?? this.pelvisBody
      ?? null;

    if (!this.depthCameraAnchorBody) {
      return;
    }

    this.depthCameraAnchorBody.add(this.depthCameraView);
    this.depthCameraView.position.set(0.01, 0.44, -0.01);

    const three = this.libraries!.three;
    const qOffset = new three.Quaternion().setFromEuler(new three.Euler(
      three.MathUtils.degToRad(1),
      three.MathUtils.degToRad(27),
      three.MathUtils.degToRad(1),
      "XYZ",
    ));
    const qBase = new three.Quaternion().setFromEuler(new three.Euler(0, 0, three.MathUtils.degToRad(-90), "XYZ"));
    const qSensor = qOffset.multiply(qBase);
    this.depthCameraView.quaternion.set(-qSensor.x, -qSensor.z, qSensor.y, -qSensor.w).normalize();
  }

  private async initPolicy(libraries: RuntimeLibraries) {
    if (!this.model) {
      return;
    }

    const controller = new libraries.PolicyController(libraries.mujoco, {
      runtimeAdapter: this.policy.runtimeAdapter,
      modelPath: this.policy.modelUrl,
      depthModelPath: this.policy.depthModelUrl ?? null,
      controlDt: this.policy.controlDt,
      metadataConfig: this.policy.metadataConfig ?? null,
      unitreeVelocityConfig: this.policy.unitreeVelocityConfig ?? null,
    });
    await controller.init(this.model);
    controller.autoForward = Boolean(this.policy.autoForward);
    controller._updateCommandState?.();
    this.policyController = controller;
    this.policyStepCounter = 0;
    const timestep = this.model.opt?.timestep ?? 0.002;
    this.policyDecimation = Math.max(1, Math.round(controller.controlDt / timestep));
  }

  private async loadVisualOverlay(libraries: RuntimeLibraries, probe: Awaited<ReturnType<typeof probePhpParkourEnvironmentAssets>>) {
    if (!this.scene || !this.renderer || (!this.environment.splatUrl && !this.environment.glbUrl)) {
      this.applyClassicCourseVisibility(true);
      this.snapshot.activeEnvironmentId = this.environment.id;
      this.snapshot.overlayLoaded = false;
      this.emitSnapshot();
      return;
    }

    if (this.environment.glbUrl) {
      if (probe.missing.some((entry) => entry.kind === "glb")) {
        this.applyClassicCourseVisibility(true);
        this.snapshot.activeEnvironmentId = DEFAULT_PHP_PARKOUR_ENVIRONMENT_ID;
        this.snapshot.overlayLoaded = false;
        this.warn(`Missing GLB overlay for "${this.environment.label}".`);
        return;
      }

      try {
        const loader = new libraries.GLTFLoader();
        const gltf = await loader.loadAsync(this.environment.glbUrl);
        const overlayRoot = gltf.scene;
        overlayRoot.position.set(...this.environment.splatTransform.position);
        overlayRoot.quaternion.set(...this.environment.splatTransform.quaternion);
        overlayRoot.scale.set(...this.environment.splatTransform.scale);
        overlayRoot.traverse((node) => {
          const mesh = node as ThreeModule.Mesh;
          if (mesh.isMesh) {
            mesh.castShadow = false;
            mesh.receiveShadow = true;
          }
        });
        this.scene.add(overlayRoot);
        this.overlayRoot = overlayRoot;
        this.snapshot.activeEnvironmentId = this.environment.id;
        this.snapshot.overlayLoaded = true;
        this.emitSnapshot();
        return;
      } catch (error) {
        console.warn("Failed to initialize GLB overlay", error);
        this.applyClassicCourseVisibility(true);
        this.snapshot.activeEnvironmentId = DEFAULT_PHP_PARKOUR_ENVIRONMENT_ID;
        this.snapshot.overlayLoaded = false;
        this.warn(`Unable to load the GLB overlay for "${this.environment.label}".`);
        return;
      }
    }

    if (probe.missing.some((entry) => entry.kind === "splat")) {
      this.applyClassicCourseVisibility(true);
      this.snapshot.activeEnvironmentId = DEFAULT_PHP_PARKOUR_ENVIRONMENT_ID;
      this.snapshot.overlayLoaded = false;
      this.warn(`Missing splat asset for "${this.environment.label}". Drop a file at ${this.environment.splatUrl} to enable this environment.`);
      return;
    }

    try {
      if (!libraries.SparkRenderer || !libraries.SplatMesh || !libraries.SplatFileType) {
        Object.assign(libraries, await loadSparkLibraries());
      }

      if (!libraries.SparkRenderer || !libraries.SplatMesh || !libraries.SplatFileType) {
        throw new Error("Spark overlay runtime is unavailable.");
      }

      const sparkRenderer = new libraries.SparkRenderer({ renderer: this.renderer });
      this.scene.add(sparkRenderer);
      this.sparkRenderer = sparkRenderer;

      const fileType = this.environment.splatFileType
        ? libraries.SplatFileType[this.environment.splatFileType.toUpperCase() as Uppercase<NonNullable<PhpParkourEnvironment["splatFileType"]>>]
        : undefined;
      const splatMesh = new libraries.SplatMesh({
        url: this.environment.splatUrl,
        fileType,
      });
      await splatMesh.initialized;

      splatMesh.position.set(...this.environment.splatTransform.position);
      splatMesh.quaternion.set(...this.environment.splatTransform.quaternion);
      splatMesh.scale.set(...this.environment.splatTransform.scale);
      splatMesh.layers.disable(1);
      this.scene.add(splatMesh);
      this.splatMesh = splatMesh;

      this.applyClassicCourseVisibility(this.environment.showClassicCourseVisuals);
      this.snapshot.activeEnvironmentId = this.environment.id;
      this.snapshot.overlayLoaded = true;
      this.emitSnapshot();
    } catch (error) {
      console.warn("Failed to initialize php-parkour splat environment", error);
      this.applyClassicCourseVisibility(true);
      this.snapshot.activeEnvironmentId = DEFAULT_PHP_PARKOUR_ENVIRONMENT_ID;
      this.snapshot.overlayLoaded = false;
      this.warn(`Unable to load the splat for "${this.environment.label}". Falling back to the classic course visuals.`);
    }
  }

  private applyClassicCourseVisibility(showClassicCourseVisuals: boolean) {
    if (!this.scene) {
      return;
    }

    this.scene.traverse((object) => {
      const mesh = object as ThreeModule.Mesh;
      if (!mesh.isMesh || !mesh.userData?.phpParkour) {
        return;
      }

      if (!showClassicCourseVisuals && matchesEnvironmentPattern(mesh, this.environment.mainHiddenGeomPatterns)) {
        mesh.layers.disable(0);
        mesh.layers.enable(1);
      } else {
        mesh.layers.enable(0);
      }
    });
  }

  private async render(timeMs: number) {
    if (
      !this.animationActive ||
      !this.libraries ||
      !this.renderer ||
      !this.scene ||
      !this.camera ||
      !this.controls ||
      !this.mujoco ||
      !this.model ||
      !this.data ||
      !this.depthTarget ||
      !this.depthCameraView ||
      !this.depthInferenceMaterial ||
      !this.depthInferenceScene ||
      !this.depthInferenceCamera ||
      !this.depthInferenceTarget
    ) {
      return;
    }

    this.controls.update();
    this.syncInteractiveState();

    if (timeMs - this.mujocoTime > 35.0) {
      this.mujocoTime = timeMs;
    }

    if (this.paused) {
      this.renderer.setRenderTarget(null);
      this.renderer.clear();
      this.renderer.render(this.scene, this.camera);
      this.syncQaState();
      return;
    }

    const timestep = this.model.opt.timestep;
    while (this.mujocoTime < timeMs) {
      for (let index = 0; index < this.data.qfrc_applied.length; index += 1) {
        this.data.qfrc_applied[index] = 0.0;
      }

      const dragStateManager = this.dragStateManager;
      const dragged = (dragStateManager?.physicsObject ?? null) as ({ bodyID?: number } & ThreeModule.Object3D) | null;
      if (dragged?.bodyID && dragStateManager) {
        for (let bodyIndex = 0; bodyIndex < this.model.nbody; bodyIndex += 1) {
          const body = this.bodies[bodyIndex];
          if (!body) {
            continue;
          }
          this.libraries.getPosition(this.data.xpos, bodyIndex, body.position);
          this.libraries.getQuaternion(this.data.xquat, bodyIndex, body.quaternion);
          body.updateWorldMatrix(true, false);
        }

        const bodyId = dragged.bodyID;
        dragStateManager.update();
        const force = this.libraries.toMujocoPos(
          dragStateManager.currentWorld
            .clone()
            .sub(dragStateManager.worldHit)
            .multiplyScalar(this.model.body_mass[bodyId] * 250),
        );
        const point = this.libraries.toMujocoPos(dragStateManager.worldHit.clone());
        this.mujoco.mj_applyFT(
          this.model,
          this.data,
          [force.x, force.y, force.z],
          [0, 0, 0],
          [point.x, point.y, point.z],
          bodyId,
          this.data.qfrc_applied,
        );
      }

      if (this.policyController) {
        if (this.policyStepCounter % this.policyDecimation === 0) {
          try {
            await this.policyController.requestAction(this.model, this.data);
          } catch (error) {
            console.error("Policy inference error:", error);
          }
        }
        this.policyController.applyControl(this.model, this.data);
        this.policyStepCounter += 1;
      }

      this.mujoco.mj_step(this.model, this.data);
      this.mujocoTime += timestep * 1000.0;
    }

    for (let bodyIndex = 0; bodyIndex < this.model.nbody; bodyIndex += 1) {
      const body = this.bodies[bodyIndex];
      if (!body) {
        continue;
      }
      this.libraries.getPosition(this.data.xpos, bodyIndex, body.position);
      this.libraries.getQuaternion(this.data.xquat, bodyIndex, body.quaternion);
      body.updateWorldMatrix(true, false);
    }

    if (this.pelvisBody && this.pelvisFollowOffset) {
      this.camera.position.copy(this.pelvisBody.position).add(this.pelvisFollowOffset);
      this.controls.target.copy(this.pelvisBody.position);
      this.controls.update();
    }

    for (let lightIndex = 0; lightIndex < this.model.nlight; lightIndex += 1) {
      const light = this.lights[lightIndex];
      if (!light) {
        continue;
      }
      this.libraries.getPosition(this.data.light_xpos, lightIndex, light.position);
      const direction = this.libraries.getPosition(this.data.light_xdir, lightIndex, new this.libraries.three.Vector3());
      light.lookAt(direction.add(light.position));
    }

    this.libraries.drawTendonsAndFlex(this.mujocoRoot, this.model, this.data);

    this.renderer.setRenderTarget(null);
    this.renderer.clear();
    this.renderer.render(this.scene, this.camera);

    this.renderer.setRenderTarget(this.depthTarget);
    this.renderer.clear();
    this.renderer.render(this.scene, this.depthCameraView);
    this.renderer.setRenderTarget(null);

    this.depthInferenceMaterial.uniforms.cameraNear.value = this.depthCameraView.near;
    this.depthInferenceMaterial.uniforms.cameraFar.value = this.depthCameraView.far;
    this.renderer.setRenderTarget(this.depthInferenceTarget);
    this.renderer.clear();
    this.renderer.render(this.depthInferenceScene, this.depthInferenceCamera);
    this.renderer.readRenderTargetPixels(
      this.depthInferenceTarget,
      0,
      0,
      106,
      60,
      this.depthPixels,
    );
    this.renderer.setRenderTarget(null);

    if (this.policyController) {
      const pixelCount = 106 * 60;
      for (let index = 0; index < pixelCount; index += 1) {
        this.depthFrame[index] = this.depthPixels[index * 4]!;
      }
      this.policyController.setDepthImage(this.depthFrame, 106, 60);
    }

    this.syncQaState();
  }
}
