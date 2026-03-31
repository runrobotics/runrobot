import * as THREE from "three";

import { Reflector } from "./reflector.js";

function cleanRelativePath(input) {
  return input.replace(/^\.?\//, "").replace(/\\/g, "/");
}

function joinRelativePath(prefix, path) {
  if (!prefix) {
    return cleanRelativePath(path);
  }

  const normalizedPrefix = prefix.replace(/\/+$/, "");
  const normalizedPath = cleanRelativePath(path);
  if (!normalizedPrefix) {
    return normalizedPath;
  }
  return `${normalizedPrefix}/${normalizedPath}`;
}

function dirname(path) {
  const cleanPath = cleanRelativePath(path);
  const slashIndex = cleanPath.lastIndexOf("/");
  return slashIndex >= 0 ? cleanPath.slice(0, slashIndex) : "";
}

function resolveFsRelativePath(fromPath, nextPath) {
  const base = dirname(fromPath);
  const raw = nextPath.replace(/\\/g, "/");
  const joined = raw.startsWith("/") ? raw.slice(1) : base ? `${base}/${raw}` : raw;
  const parts = joined.split("/");
  const normalized = [];
  for (const part of parts) {
    if (!part || part === ".") {
      continue;
    }
    if (part === "..") {
      normalized.pop();
      continue;
    }
    normalized.push(part);
  }
  return normalized.join("/");
}

function toAbsoluteBrowserUrl(input, fallbackBase = "https://runrobot.local/") {
  try {
    return new URL(input).toString();
  } catch {}

  const browserBase = typeof window !== "undefined"
    ? window.location.href
    : typeof globalThis.location?.href === "string"
      ? globalThis.location.href
      : fallbackBase;

  return new URL(input, browserBase).toString();
}

export function extractSceneDependencyPaths(xml) {
  const meshDirMatch = xml.match(/<compiler[^>]*\bmeshdir=["']([^"']+)["']/i);
  const textureDirMatch = xml.match(/<compiler[^>]*\btexturedir=["']([^"']+)["']/i);
  const meshDir = meshDirMatch ? cleanRelativePath(meshDirMatch[1] ?? "") : null;
  const textureDir = textureDirMatch ? cleanRelativePath(textureDirMatch[1] ?? "") : null;

  const includes = [];
  const assets = new Set();
  const includePattern = /<include\b[^>]*\bfile=["']([^"']+)["'][^>]*>/gi;
  const assetPattern = /<(mesh|texture|hfield|skin)\b[^>]*\bfile=["']([^"']+)["'][^>]*>/gi;

  for (const match of xml.matchAll(includePattern)) {
    const rawPath = match[1];
    if (!rawPath || /^[a-z]+:/i.test(rawPath)) {
      continue;
    }
    includes.push(cleanRelativePath(rawPath));
  }

  for (const match of xml.matchAll(assetPattern)) {
    const tagName = match[1]?.toLowerCase();
    const rawPath = match[2];
    if (!rawPath || /^[a-z]+:/i.test(rawPath) || rawPath.startsWith("/")) {
      continue;
    }

    const prefix = tagName === "mesh" ? meshDir : tagName === "texture" ? textureDir : null;
    assets.add(joinRelativePath(prefix, rawPath));
  }

  return {
    includes,
    assets: Array.from(assets).sort(),
  };
}

export function resolveSceneAssetUrl(sceneUrl, relativePath) {
  return new URL(relativePath, toAbsoluteBrowserUrl(sceneUrl)).pathname;
}

function ensureFsDir(fs, path) {
  const segments = path.split("/").filter(Boolean);
  let current = "";
  for (const segment of segments) {
    current = `${current}/${segment}`;
    try {
      fs.mkdir(current);
    } catch {}
  }
}

function isBinaryPath(path) {
  return /\.(?:png|jpg|jpeg|gif|webp|bmp|stl|STL|obj|skn|ktx2|bin)$/i.test(path);
}

async function writeAssetFile(fetchImpl, fs, fsRoot, sourceUrl, targetPath) {
  const response = await fetchImpl(sourceUrl, { cache: "force-cache" });
  if (!response.ok) {
    throw new Error(`Unable to load MuJoCo asset: ${sourceUrl}`);
  }

  const fsPath = `${fsRoot}/${targetPath}`;
  ensureFsDir(fs, dirname(fsPath));

  if (isBinaryPath(targetPath)) {
    fs.writeFile(fsPath, new Uint8Array(await response.arrayBuffer()));
  } else {
    fs.writeFile(fsPath, await response.text());
  }
}

export async function mountSceneToVirtualFs(fetchImpl, fs, sceneUrl, fsRoot = "/runrobot", entryPath = "scene.xml") {
  ensureFsDir(fs, fsRoot);
  const queuedScenes = [{ sourceUrl: toAbsoluteBrowserUrl(sceneUrl), targetPath: entryPath }];
  const seenScenes = new Set();
  const seenAssets = new Set();

  while (queuedScenes.length > 0) {
    const next = queuedScenes.shift();
    if (!next || seenScenes.has(next.targetPath)) {
      continue;
    }
    seenScenes.add(next.targetPath);

    const response = await fetchImpl(next.sourceUrl, { cache: "no-store" });
    if (!response.ok) {
      throw new Error(`Unable to load MuJoCo scene: ${next.sourceUrl}`);
    }

    const xmlText = await response.text();
    const fsScenePath = `${fsRoot}/${next.targetPath}`;
    ensureFsDir(fs, dirname(fsScenePath));
    fs.writeFile(fsScenePath, xmlText);

    const dependencies = extractSceneDependencyPaths(xmlText);
    for (const includePath of dependencies.includes) {
      const targetPath = resolveFsRelativePath(next.targetPath, includePath);
      if (seenScenes.has(targetPath)) {
        continue;
      }
      queuedScenes.push({
        sourceUrl: new URL(includePath, next.sourceUrl).toString(),
        targetPath,
      });
    }

    for (const assetPath of dependencies.assets) {
      const targetPath = resolveFsRelativePath(next.targetPath, assetPath);
      if (seenAssets.has(targetPath)) {
        continue;
      }
      seenAssets.add(targetPath);
      await writeAssetFile(fetchImpl, fs, fsRoot, new URL(assetPath, next.sourceUrl).toString(), targetPath);
    }
  }

  return `${fsRoot}/${entryPath}`;
}

function createNameReader(model, namesArray, decoder, prefix) {
  const addressList = model[`name_${prefix}adr`];
  if (!addressList) {
    return () => "";
  }

  return (index) => {
    const startIndex = addressList[index];
    if (!Number.isFinite(startIndex)) {
      return "";
    }

    let endIndex = startIndex;
    while (endIndex < namesArray.length && namesArray[endIndex] !== 0) {
      endIndex += 1;
    }

    return decoder.decode(namesArray.subarray(startIndex, endIndex));
  };
}

function toThreeMeshMaterial(model, geomIndex, texture, color) {
  const matId = model.geom_matid[geomIndex];
  const usesByteColor = color[0] > 1.0 || color[1] > 1.0 || color[2] > 1.0 || color[3] > 1.0;
  const colorScale = usesByteColor ? 1.0 / 255.0 : 1.0;
  const alpha = usesByteColor ? color[3] / 255.0 : color[3];

  return new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(color[0] * colorScale, color[1] * colorScale, color[2] * colorScale),
    transparent: alpha < 1.0,
    opacity: alpha,
    specularIntensity: matId !== -1 ? model.mat_specular[matId] : undefined,
    reflectivity: matId !== -1 ? model.mat_reflectance[matId] : undefined,
    roughness: matId !== -1 ? 1.0 - model.mat_shininess[matId] : undefined,
    metalness: matId !== -1 ? 0.1 : undefined,
    map: texture,
  });
}

function maybeCreateTexture(model, geomIndex) {
  const matId = model.geom_matid[geomIndex];
  if (matId === -1) {
    return undefined;
  }

  const mjNTEXROLE = 10;
  const mjTEXROLE_RGB = 1;
  const texId = model.mat_texid[(matId * mjNTEXROLE) + mjTEXROLE_RGB];
  if (texId === -1) {
    return undefined;
  }

  const width = model.tex_width[texId];
  const height = model.tex_height[texId];
  const offset = model.tex_adr[texId];
  const channels = model.tex_nchannel[texId];
  const texData = model.tex_data;
  const rgbaArray = new Uint8Array(width * height * 4);
  for (let pixel = 0; pixel < width * height; pixel += 1) {
    rgbaArray[(pixel * 4) + 0] = texData[offset + ((pixel * channels) + 0)];
    rgbaArray[(pixel * 4) + 1] = channels > 1 ? texData[offset + ((pixel * channels) + 1)] : rgbaArray[(pixel * 4) + 0];
    rgbaArray[(pixel * 4) + 2] = channels > 2 ? texData[offset + ((pixel * channels) + 2)] : rgbaArray[(pixel * 4) + 0];
    rgbaArray[(pixel * 4) + 3] = channels > 3 ? texData[offset + ((pixel * channels) + 3)] : 255;
  }

  const texture = new THREE.DataTexture(rgbaArray, width, height, THREE.RGBAFormat, THREE.UnsignedByteType);
  if (texId === 2) {
    texture.repeat = new THREE.Vector2(50, 50);
  } else {
    texture.repeat = new THREE.Vector2(model.mat_texrepeat[(matId * 2) + 0], model.mat_texrepeat[(matId * 2) + 1]);
  }
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.needsUpdate = true;
  return texture;
}

function createGeometryFromGeom(mujoco, model, geomIndex, meshCache, getMeshName) {
  const type = model.geom_type[geomIndex];
  const size = [
    model.geom_size[(geomIndex * 3) + 0],
    model.geom_size[(geomIndex * 3) + 1],
    model.geom_size[(geomIndex * 3) + 2],
  ];

  let geometry = new THREE.SphereGeometry(size[0] * 0.5);
  let meshName = "";

  if (type === mujoco.mjtGeom.mjGEOM_PLANE.value) {
    return { geometry: new THREE.PlaneGeometry(300, 300), meshName, type, size, isPlane: true };
  }
  if (type === mujoco.mjtGeom.mjGEOM_SPHERE.value) {
    geometry = new THREE.SphereGeometry(size[0]);
  } else if (type === mujoco.mjtGeom.mjGEOM_CAPSULE.value) {
    geometry = new THREE.CapsuleGeometry(size[0], size[1] * 2.0, 20, 20);
  } else if (type === mujoco.mjtGeom.mjGEOM_ELLIPSOID.value) {
    geometry = new THREE.SphereGeometry(1);
  } else if (type === mujoco.mjtGeom.mjGEOM_CYLINDER.value) {
    geometry = new THREE.CylinderGeometry(size[0], size[0], size[1] * 2.0);
  } else if (type === mujoco.mjtGeom.mjGEOM_BOX.value) {
    geometry = new THREE.BoxGeometry(size[0] * 2.0, size[2] * 2.0, size[1] * 2.0);
  } else if (type === mujoco.mjtGeom.mjGEOM_MESH.value) {
    const meshId = model.geom_dataid[geomIndex];
    meshName = getMeshName(meshId);
    if (!meshCache[meshId]) {
      geometry = new THREE.BufferGeometry();

      const vertexBuffer = model.mesh_vert.subarray(
        model.mesh_vertadr[meshId] * 3,
        (model.mesh_vertadr[meshId] + model.mesh_vertnum[meshId]) * 3,
      );
      for (let offset = 0; offset < vertexBuffer.length; offset += 3) {
        const temp = vertexBuffer[offset + 1];
        vertexBuffer[offset + 1] = vertexBuffer[offset + 2];
        vertexBuffer[offset + 2] = -temp;
      }

      const normalBuffer = model.mesh_normal.subarray(
        model.mesh_normaladr[meshId] * 3,
        (model.mesh_normaladr[meshId] + model.mesh_normalnum[meshId]) * 3,
      );
      for (let offset = 0; offset < normalBuffer.length; offset += 3) {
        const temp = normalBuffer[offset + 1];
        normalBuffer[offset + 1] = normalBuffer[offset + 2];
        normalBuffer[offset + 2] = -temp;
      }

      const uvBuffer = model.mesh_texcoord.subarray(
        model.mesh_texcoordadr[meshId] * 2,
        (model.mesh_texcoordadr[meshId] + model.mesh_texcoordnum[meshId]) * 2,
      );
      const faceToVertexBuffer = model.mesh_face.subarray(
        model.mesh_faceadr[meshId] * 3,
        (model.mesh_faceadr[meshId] + model.mesh_facenum[meshId]) * 3,
      );
      const faceToUvBuffer = model.mesh_facetexcoord.subarray(
        model.mesh_faceadr[meshId] * 3,
        (model.mesh_faceadr[meshId] + model.mesh_facenum[meshId]) * 3,
      );
      const faceToNormalBuffer = model.mesh_facenormal.subarray(
        model.mesh_faceadr[meshId] * 3,
        (model.mesh_faceadr[meshId] + model.mesh_facenum[meshId]) * 3,
      );

      const swizzledUvBuffer = new Float32Array((vertexBuffer.length / 3) * 2);
      const swizzledNormalBuffer = new Float32Array(vertexBuffer.length);
      for (let triangle = 0; triangle < faceToVertexBuffer.length / 3; triangle += 1) {
        const vi0 = faceToVertexBuffer[(triangle * 3) + 0];
        const vi1 = faceToVertexBuffer[(triangle * 3) + 1];
        const vi2 = faceToVertexBuffer[(triangle * 3) + 2];
        const uvi0 = faceToUvBuffer[(triangle * 3) + 0];
        const uvi1 = faceToUvBuffer[(triangle * 3) + 1];
        const uvi2 = faceToUvBuffer[(triangle * 3) + 2];
        const nvi0 = faceToNormalBuffer[(triangle * 3) + 0];
        const nvi1 = faceToNormalBuffer[(triangle * 3) + 1];
        const nvi2 = faceToNormalBuffer[(triangle * 3) + 2];

        swizzledUvBuffer[(vi0 * 2) + 0] = uvBuffer[(uvi0 * 2) + 0];
        swizzledUvBuffer[(vi0 * 2) + 1] = uvBuffer[(uvi0 * 2) + 1];
        swizzledUvBuffer[(vi1 * 2) + 0] = uvBuffer[(uvi1 * 2) + 0];
        swizzledUvBuffer[(vi1 * 2) + 1] = uvBuffer[(uvi1 * 2) + 1];
        swizzledUvBuffer[(vi2 * 2) + 0] = uvBuffer[(uvi2 * 2) + 0];
        swizzledUvBuffer[(vi2 * 2) + 1] = uvBuffer[(uvi2 * 2) + 1];

        swizzledNormalBuffer[(vi0 * 3) + 0] = normalBuffer[(nvi0 * 3) + 0];
        swizzledNormalBuffer[(vi0 * 3) + 1] = normalBuffer[(nvi0 * 3) + 1];
        swizzledNormalBuffer[(vi0 * 3) + 2] = normalBuffer[(nvi0 * 3) + 2];
        swizzledNormalBuffer[(vi1 * 3) + 0] = normalBuffer[(nvi1 * 3) + 0];
        swizzledNormalBuffer[(vi1 * 3) + 1] = normalBuffer[(nvi1 * 3) + 1];
        swizzledNormalBuffer[(vi1 * 3) + 2] = normalBuffer[(nvi1 * 3) + 2];
        swizzledNormalBuffer[(vi2 * 3) + 0] = normalBuffer[(nvi2 * 3) + 0];
        swizzledNormalBuffer[(vi2 * 3) + 1] = normalBuffer[(nvi2 * 3) + 1];
        swizzledNormalBuffer[(vi2 * 3) + 2] = normalBuffer[(nvi2 * 3) + 2];
      }

      geometry.setAttribute("position", new THREE.BufferAttribute(vertexBuffer, 3));
      geometry.setAttribute("normal", new THREE.BufferAttribute(swizzledNormalBuffer, 3));
      geometry.setAttribute("uv", new THREE.BufferAttribute(swizzledUvBuffer, 2));
      geometry.setIndex(Array.from(faceToVertexBuffer));
      geometry.computeVertexNormals();
      meshCache[meshId] = geometry;
    }

    geometry = meshCache[meshId];
  }

  return { geometry, meshName, type, size, isPlane: false };
}

export function loadSceneIntoThree(mujoco, filename, parent) {
  if (parent.data != null) {
    parent.data.delete();
    parent.model = null;
    parent.data = null;
  }

  parent.model = mujoco.MjModel.loadFromXML(filename);
  parent.data = new mujoco.MjData(parent.model);
  parent.headLinkMesh = null;

  const model = parent.model;
  const data = parent.data;
  const decoder = new TextDecoder("utf-8");
  const namesArray = new Uint8Array(model.names);
  const getGeomName = createNameReader(model, namesArray, decoder, "geom");
  const getMeshName = createNameReader(model, namesArray, decoder, "mesh");
  const getBodyName = createNameReader(model, namesArray, decoder, "body");

  const mujocoRoot = new THREE.Group();
  mujocoRoot.name = "MuJoCo Root";
  parent.scene.add(mujocoRoot);

  const bodies = {};
  const meshes = {};
  const lights = [];
  parent.renderMeshes = [];

  for (let bodyIndex = 0; bodyIndex < model.nbody; bodyIndex += 1) {
    const bodyGroup = new THREE.Group();
    bodyGroup.name = getBodyName(bodyIndex);
    bodyGroup.bodyID = bodyIndex;
    bodyGroup.has_custom_mesh = false;
    bodies[bodyIndex] = bodyGroup;
  }

  for (let geomIndex = 0; geomIndex < model.ngeom; geomIndex += 1) {
    if (!(model.geom_group[geomIndex] < 3)) {
      continue;
    }

    const bodyIndex = model.geom_bodyid[geomIndex];
    const geomName = getGeomName(geomIndex);
    const bodyName = bodies[bodyIndex]?.name ?? "";

    const { geometry, meshName, type, size, isPlane } = createGeometryFromGeom(
      mujoco,
      model,
      geomIndex,
      meshes,
      getMeshName,
    );

    let color = [
      model.geom_rgba[(geomIndex * 4) + 0],
      model.geom_rgba[(geomIndex * 4) + 1],
      model.geom_rgba[(geomIndex * 4) + 2],
      model.geom_rgba[(geomIndex * 4) + 3],
    ];
    const terrainBoxColors = {
      terrain_box_2: [0.2, 0.5, 0.9, 1.0],
      terrain_box_3: [0.2, 0.8, 0.4, 1.0],
      terrain_box_4: [0.95, 0.75, 0.2, 1.0],
      terrain_box_5: [0.9, 0.3, 0.3, 1.0],
    };
    if (Object.prototype.hasOwnProperty.call(terrainBoxColors, geomName)) {
      color = terrainBoxColors[geomName];
    } else if (model.geom_matid[geomIndex] !== -1) {
      const matId = model.geom_matid[geomIndex];
      color = [
        model.mat_rgba[(matId * 4) + 0],
        model.mat_rgba[(matId * 4) + 1],
        model.mat_rgba[(matId * 4) + 2],
        model.mat_rgba[(matId * 4) + 3],
      ];
    }

    const texture = maybeCreateTexture(model, geomIndex);
    const material = toThreeMeshMaterial(model, geomIndex, texture, color);

    let mesh;
    if (isPlane) {
      if (texture) {
        texture.wrapS = THREE.RepeatWrapping;
        texture.wrapT = THREE.RepeatWrapping;
        texture.repeat.set(texture.repeat.x * 30, texture.repeat.y * 30);
        texture.needsUpdate = true;
      }
      mesh = new Reflector(geometry, { clipBias: 0.003, texture });
      mesh.rotateX(-Math.PI / 2);
    } else {
      mesh = new THREE.Mesh(geometry, material);
    }

    mesh.castShadow = geomIndex !== 0;
    mesh.receiveShadow = type !== 7;
    mesh.bodyID = bodyIndex;
    mesh.layers.enable(1);

    const isFinishMarker = geomName.startsWith("finish_") || bodyName === "finish_marker";
    if (geomName === "head_link" || meshName === "head_link" || isFinishMarker) {
      mesh.layers.disable(1);
      if (geomName === "head_link" || meshName === "head_link") {
        parent.headLinkMesh = mesh;
      }
    }

    mesh.userData.phpParkour = {
      geomName,
      meshName,
      bodyName,
      geomType: type,
      isFinishMarker,
    };

    bodies[bodyIndex].add(mesh);
    parent.renderMeshes.push(mesh);
    getPosition(model.geom_pos, geomIndex, mesh.position);
    if (!isPlane) {
      getQuaternion(model.geom_quat, geomIndex, mesh.quaternion);
    }
    if (type === mujoco.mjtGeom.mjGEOM_ELLIPSOID.value) {
      mesh.scale.set(size[0], size[2], size[1]);
    }
  }

  const tendonMaterial = new THREE.MeshPhongMaterial({ color: new THREE.Color(0.8, 0.3, 0.3) });
  mujocoRoot.cylinders = new THREE.InstancedMesh(new THREE.CylinderGeometry(1, 1, 1), tendonMaterial, 1023);
  mujocoRoot.cylinders.receiveShadow = true;
  mujocoRoot.cylinders.castShadow = true;
  mujocoRoot.add(mujocoRoot.cylinders);

  mujocoRoot.spheres = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 10, 10), tendonMaterial, 1023);
  mujocoRoot.spheres.receiveShadow = true;
  mujocoRoot.spheres.castShadow = true;
  mujocoRoot.add(mujocoRoot.spheres);

  for (let lightIndex = 0; lightIndex < model.nlight; lightIndex += 1) {
    let light = new THREE.DirectionalLight();
    if (model.light_type[lightIndex] === 0) {
      light = new THREE.SpotLight();
      light.angle = 1.51;
    } else if (model.light_type[lightIndex] === 2) {
      light = new THREE.PointLight();
    } else if (model.light_type[lightIndex] === 3) {
      light = new THREE.HemisphereLight();
    }

    light.angle = 1.11;
    light.decay = model.light_attenuation[lightIndex] * 100;
    light.penumbra = 0.5;
    light.castShadow = true;
    light.intensity = light.intensity * 3.14;
    light.shadow.mapSize.width = 1024;
    light.shadow.mapSize.height = 1024;
    light.shadow.camera.near = 0.1;
    light.shadow.camera.far = 10;
    if (bodies[0]) {
      bodies[0].add(light);
    } else {
      mujocoRoot.add(light);
    }
    lights.push(light);
  }

  if (model.nlight === 0) {
    mujocoRoot.add(new THREE.DirectionalLight());
  }

  for (let bodyIndex = 0; bodyIndex < model.nbody; bodyIndex += 1) {
    if (bodyIndex === 0 || !bodies[0]) {
      mujocoRoot.add(bodies[bodyIndex]);
    } else {
      bodies[0].add(bodies[bodyIndex]);
    }
  }

  parent.mujocoRoot = mujocoRoot;
  return [model, data, bodies, lights];
}

export function drawTendonsAndFlex(mujocoRoot, model, data) {
  if (!mujocoRoot?.cylinders) {
    return;
  }

  const identityQuat = new THREE.Quaternion();
  const transformMatrix = new THREE.Matrix4();
  let numWraps = 0;

  for (let tendonIndex = 0; tendonIndex < model.ntendon; tendonIndex += 1) {
    const startWrapIndex = data.ten_wrapadr[tendonIndex];
    const radius = model.tendon_width[tendonIndex];
    for (let wrapIndex = startWrapIndex; wrapIndex < startWrapIndex + data.ten_wrapnum[tendonIndex] - 1; wrapIndex += 1) {
      const tendonStart = getPosition(data.wrap_xpos, wrapIndex, new THREE.Vector3());
      const tendonEnd = getPosition(data.wrap_xpos, wrapIndex + 1, new THREE.Vector3());
      const tendonAverage = new THREE.Vector3().addVectors(tendonStart, tendonEnd).multiplyScalar(0.5);

      const validStart = tendonStart.length() > 0.01;
      const validEnd = tendonEnd.length() > 0.01;

      if (validStart) {
        mujocoRoot.spheres.setMatrixAt(numWraps, transformMatrix.compose(tendonStart, identityQuat, new THREE.Vector3(radius, radius, radius)));
      }
      if (validEnd) {
        mujocoRoot.spheres.setMatrixAt(numWraps + 1, transformMatrix.compose(tendonEnd, identityQuat, new THREE.Vector3(radius, radius, radius)));
      }
      if (validStart && validEnd) {
        transformMatrix.compose(
          tendonAverage,
          identityQuat.setFromUnitVectors(new THREE.Vector3(0, 1, 0), tendonEnd.clone().sub(tendonStart).normalize()),
          new THREE.Vector3(radius, tendonStart.distanceTo(tendonEnd), radius),
        );
        mujocoRoot.cylinders.setMatrixAt(numWraps, transformMatrix);
        numWraps += 1;
      }
    }
  }

  let sphereIndex = numWraps;
  const tempPosition = new THREE.Vector3();
  const tempScale = new THREE.Vector3();
  for (let flexIndex = 0; flexIndex < model.nflex; flexIndex += 1) {
    for (let vertexIndex = 0; vertexIndex < model.flex_vertnum[flexIndex]; vertexIndex += 1) {
      const flexVertexIndex = model.flex_vertadr[flexIndex] + vertexIndex;
      getPosition(data.flexvert_xpos, flexVertexIndex, tempPosition);
      transformMatrix.compose(tempPosition, identityQuat, tempScale.set(0.01, 0.01, 0.01));
      mujocoRoot.spheres.setMatrixAt(sphereIndex, transformMatrix);
      sphereIndex += 1;
    }
  }

  mujocoRoot.cylinders.count = numWraps;
  mujocoRoot.spheres.count = sphereIndex;
  mujocoRoot.cylinders.instanceMatrix.needsUpdate = true;
  mujocoRoot.spheres.instanceMatrix.needsUpdate = true;
}

export function getPosition(buffer, index, target, swizzle = true) {
  if (swizzle) {
    return target.set(
      buffer[(index * 3) + 0],
      buffer[(index * 3) + 2],
      -buffer[(index * 3) + 1],
    );
  }

  return target.set(
    buffer[(index * 3) + 0],
    buffer[(index * 3) + 1],
    buffer[(index * 3) + 2],
  );
}

export function getQuaternion(buffer, index, target, swizzle = true) {
  if (swizzle) {
    return target.set(
      -buffer[(index * 4) + 1],
      -buffer[(index * 4) + 3],
      buffer[(index * 4) + 2],
      -buffer[(index * 4) + 0],
    );
  }

  return target.set(
    buffer[(index * 4) + 0],
    buffer[(index * 4) + 1],
    buffer[(index * 4) + 2],
    buffer[(index * 4) + 3],
  );
}

export function toMujocoPos(target) {
  return target.set(target.x, -target.z, target.y);
}

export function standardNormal() {
  return Math.sqrt(-2.0 * Math.log(Math.random())) * Math.cos(2.0 * Math.PI * Math.random());
}
