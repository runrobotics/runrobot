import * as THREE from "three";
import { Vector3 } from "three";

export class DragStateManager {
  constructor(scene, renderer, camera, container, controls) {
    this.scene = scene;
    this.renderer = renderer;
    this.camera = camera;
    this.mousePos = new THREE.Vector2();
    this.raycaster = new THREE.Raycaster();
    this.raycaster.params.Line.threshold = 0.1;
    this.grabDistance = 0.0;
    this.active = false;
    this.physicsObject = null;
    this.controls = controls;

    this.arrow = new THREE.ArrowHelper(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 0), 15, 0x666666);
    this.arrow.setLength(15, 3, 1);
    this.scene.add(this.arrow);
    this.arrow.line.material.transparent = true;
    this.arrow.cone.material.transparent = true;
    this.arrow.line.material.opacity = 0.5;
    this.arrow.cone.material.opacity = 0.5;
    this.arrow.visible = false;

    this.previouslySelected = null;
    this.higlightColor = 0xff0000;

    this.localHit = new Vector3();
    this.worldHit = new Vector3();
    this.currentWorld = new Vector3();

    this.boundPointerHandler = this.onPointer.bind(this);
    this.container = container;
    container.addEventListener("pointerdown", this.boundPointerHandler, true);
    document.addEventListener("pointermove", this.boundPointerHandler, true);
    document.addEventListener("pointerup", this.boundPointerHandler, true);
    document.addEventListener("pointerout", this.boundPointerHandler, true);
    container.addEventListener("dblclick", this.boundPointerHandler, false);
  }

  dispose() {
    this.container?.removeEventListener("pointerdown", this.boundPointerHandler, true);
    this.container?.removeEventListener("dblclick", this.boundPointerHandler, false);
    document.removeEventListener("pointermove", this.boundPointerHandler, true);
    document.removeEventListener("pointerup", this.boundPointerHandler, true);
    document.removeEventListener("pointerout", this.boundPointerHandler, true);
    this.arrow.removeFromParent();
  }

  updateRaycaster(x, y) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.mousePos.x = ((x - rect.left) / rect.width) * 2 - 1;
    this.mousePos.y = -((y - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.mousePos, this.camera);
  }

  start(x, y) {
    this.physicsObject = null;
    this.updateRaycaster(x, y);
    const intersects = this.raycaster.intersectObjects(this.scene.children);
    for (let index = 0; index < intersects.length; index += 1) {
      const object = intersects[index].object;
      if (object.bodyID && object.bodyID > 0) {
        this.physicsObject = object;
        this.grabDistance = intersects[0].distance;
        const hit = this.raycaster.ray.origin.clone();
        hit.addScaledVector(this.raycaster.ray.direction, this.grabDistance);
        this.arrow.position.copy(hit);
        this.active = true;
        this.controls.enabled = false;
        this.localHit = object.worldToLocal(hit.clone());
        this.worldHit.copy(hit);
        this.currentWorld.copy(hit);
        this.arrow.visible = true;
        break;
      }
    }
  }

  move(x, y) {
    if (this.active) {
      this.updateRaycaster(x, y);
      const hit = this.raycaster.ray.origin.clone();
      hit.addScaledVector(this.raycaster.ray.direction, this.grabDistance);
      this.currentWorld.copy(hit);
      this.update();
    }
  }

  update() {
    if (this.worldHit && this.localHit && this.currentWorld && this.arrow && this.physicsObject) {
      this.worldHit.copy(this.localHit);
      this.physicsObject.localToWorld(this.worldHit);
      this.arrow.position.copy(this.worldHit);
      this.arrow.setDirection(this.currentWorld.clone().sub(this.worldHit).normalize());
      this.arrow.setLength(this.currentWorld.clone().sub(this.worldHit).length());
    }
  }

  end() {
    this.physicsObject = null;
    this.active = false;
    this.controls.enabled = true;
    this.arrow.visible = false;
    this.mouseDown = false;
  }

  onPointer(event) {
    if (event.type === "pointerdown") {
      this.start(event.clientX, event.clientY);
      this.mouseDown = true;
    } else if (event.type === "pointermove" && this.mouseDown) {
      if (this.active) {
        this.move(event.clientX, event.clientY);
      }
    } else if (event.type === "pointerup") {
      this.end(event);
    }

    if (event.type === "dblclick") {
      this.start(event.clientX, event.clientY);
      this.doubleClick = true;
      if (this.physicsObject) {
        if (this.physicsObject === this.previouslySelected) {
          this.physicsObject.material.emissive.setHex(0x000000);
          this.previouslySelected = null;
        } else {
          if (this.previouslySelected) {
            this.previouslySelected.material.emissive.setHex(0x000000);
          }
          this.physicsObject.material.emissive.setHex(this.higlightColor);
          this.previouslySelected = this.physicsObject;
        }
      } else if (this.previouslySelected) {
        this.previouslySelected.material.emissive.setHex(0x000000);
        this.previouslySelected = null;
      }
    }
  }
}
