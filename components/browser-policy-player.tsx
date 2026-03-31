"use client";

import { useEffect, useRef, useState } from "react";
import type { PointerEvent as ReactPointerEvent } from "react";

import { PhpParkourRuntime } from "@/lib/php-parkour/runtime";
import type { PhpParkourEnvironment, PhpParkourSnapshot } from "@/lib/php-parkour/types";
import type { BrowserPolicyRunConfig } from "@/lib/policy-package-types";

type BrowserPolicyPlayerProps = {
  config: BrowserPolicyRunConfig;
  embed?: boolean;
};

function toEnvironment(config: BrowserPolicyRunConfig): PhpParkourEnvironment {
  return {
    id: "classic",
    label: config.sceneTitle,
    sceneUrl: config.sceneUrl,
    splatTransform: {
      position: [0, 0, 0],
      quaternion: [0, 0, 0, 1],
      scale: [1, 1, 1],
    },
    mainHiddenGeomPatterns: [],
    showClassicCourseVisuals: config.showClassicCourseVisuals,
  };
}

export function BrowserPolicyPlayer({ config, embed = false }: BrowserPolicyPlayerProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const runtimeRef = useRef<PhpParkourRuntime | null>(null);
  const activeControlKeysRef = useRef<Set<"w" | "a" | "d">>(new Set());
  const [snapshot, setSnapshot] = useState<PhpParkourSnapshot | null>(null);
  const [showStandaloneChrome, setShowStandaloneChrome] = useState(!embed);

  function releaseAllControls() {
    for (const key of activeControlKeysRef.current) {
      dispatchControlKey("keyup", key);
    }
    activeControlKeysRef.current.clear();
  }

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) {
      return;
    }

    const runtime = new PhpParkourRuntime({
      canvas,
      environment: toEnvironment(config),
      policy: {
        runtimeAdapter: config.runtimeAdapter,
        modelUrl: config.modelUrl,
        depthModelUrl: config.depthModelUrl,
        controlDt: config.controlDt,
      },
      onSnapshot: setSnapshot,
    });
    runtimeRef.current = runtime;

    void runtime.init();

    return () => {
      releaseAllControls();
      runtimeRef.current = null;
      void runtime.destroy();
    };
  }, [config]);

  useEffect(() => {
    window.addEventListener("blur", releaseAllControls);
    window.addEventListener("pointerup", releaseAllControls);
    return () => {
      window.removeEventListener("blur", releaseAllControls);
      window.removeEventListener("pointerup", releaseAllControls);
    };
  }, []);

  useEffect(() => {
    if (!embed) {
      setShowStandaloneChrome(true);
      return;
    }

    try {
      setShowStandaloneChrome(window.self === window.top);
    } catch {
      setShowStandaloneChrome(false);
    }
  }, [embed]);

  const statusCopy =
    snapshot?.error
      ? snapshot.error
      : snapshot?.phase === "ready"
        ? snapshot.paused
          ? "Paused in this browser."
          : "Runtime ready."
        : "Downloading runtime assets...";

  function resetRun() {
    runtimeRef.current?.reset();
  }

  function setControlHeld(key: "w" | "a" | "d", held: boolean) {
    if (held) {
      if (activeControlKeysRef.current.has(key)) {
        return;
      }
      activeControlKeysRef.current.add(key);
      dispatchControlKey("keydown", key);
      return;
    }

    if (!activeControlKeysRef.current.has(key)) {
      return;
    }

    activeControlKeysRef.current.delete(key);
    dispatchControlKey("keyup", key);
  }

  function handleControlPointerDown(key: "w" | "a" | "d", event: ReactPointerEvent<HTMLButtonElement>) {
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    setControlHeld(key, true);
  }

  function handleControlPointerUp(key: "w" | "a" | "d", event: ReactPointerEvent<HTMLButtonElement>) {
    event.preventDefault();
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    setControlHeld(key, false);
  }

  return (
    <div className={`run-player ${embed ? "run-player-embed" : ""}`}>
      <canvas ref={canvasRef} className="run-player-canvas" />

      {showStandaloneChrome ? (
        <>
          <button type="button" className="run-player-reset-pill" onClick={resetRun}>
            Reset
          </button>

          <div className="run-player-speed-controls" aria-live="polite">
            <div className="run-player-speed-pill">Speed: {snapshot?.highSpeedMode === false ? "LOW" : "HIGH"}</div>
          </div>

          <div className="run-player-mobile-controls" aria-label="Touch controls">
            <div className="run-player-mobile-controls-row run-player-mobile-controls-row-top">
              <span className="run-player-key-spacer" aria-hidden="true" />
              <button
                type="button"
                className="run-player-control-button"
                aria-label="Forward"
                onPointerDown={(event) => handleControlPointerDown("w", event)}
                onPointerUp={(event) => handleControlPointerUp("w", event)}
                onPointerCancel={(event) => handleControlPointerUp("w", event)}
                onLostPointerCapture={() => setControlHeld("w", false)}
                onPointerLeave={(event) => {
                  if (event.buttons === 0) {
                    setControlHeld("w", false);
                  }
                }}
              >
                ▲
              </button>
              <span className="run-player-key-spacer" aria-hidden="true" />
            </div>

            <div className="run-player-mobile-controls-row">
              <button
                type="button"
                className="run-player-control-button"
                aria-label="Turn left"
                onPointerDown={(event) => handleControlPointerDown("a", event)}
                onPointerUp={(event) => handleControlPointerUp("a", event)}
                onPointerCancel={(event) => handleControlPointerUp("a", event)}
                onLostPointerCapture={() => setControlHeld("a", false)}
                onPointerLeave={(event) => {
                  if (event.buttons === 0) {
                    setControlHeld("a", false);
                  }
                }}
              >
                ◀
              </button>
              <span className="run-player-key-spacer" aria-hidden="true" />
              <button
                type="button"
                className="run-player-control-button"
                aria-label="Turn right"
                onPointerDown={(event) => handleControlPointerDown("d", event)}
                onPointerUp={(event) => handleControlPointerUp("d", event)}
                onPointerCancel={(event) => handleControlPointerUp("d", event)}
                onLostPointerCapture={() => setControlHeld("d", false)}
                onPointerLeave={(event) => {
                  if (event.buttons === 0) {
                    setControlHeld("d", false);
                  }
                }}
              >
                ▶
              </button>
            </div>
          </div>
        </>
      ) : null}

      <div className="run-player-help-card run-player-help-card-compact">
        <h3>Controls</h3>
        <div className="run-player-help-grid">
          <div className="run-player-help-row">
            <kbd>W</kbd>
            <span>Move forward</span>
          </div>
          <div className="run-player-help-row">
            <kbd>A</kbd>
            <span>Turn left</span>
          </div>
          <div className="run-player-help-row">
            <kbd>D</kbd>
            <span>Turn right</span>
          </div>
          <div className="run-player-help-row">
            <kbd>Y</kbd>
            <span>Toggle speed</span>
          </div>
          <div className="run-player-help-row">
            <kbd>SPACE</kbd>
            <span>Pause</span>
          </div>
          <div className="run-player-help-row">
            <kbd>BACKSPACE</kbd>
            <span>Reset run</span>
          </div>
        </div>
      </div>

      {showStandaloneChrome ? (
        <div className="run-player-status">
          <strong>{config.policyTitle}</strong>
          <p>
            {config.robotTitle} in {config.sceneTitle}
          </p>
          <p className={snapshot?.error ? "text-error" : "text-muted"}>{statusCopy}</p>
        </div>
      ) : null}
    </div>
  );
}

function dispatchControlKey(type: "keydown" | "keyup", key: "w" | "a" | "d") {
  const codeMap = {
    w: "KeyW",
    a: "KeyA",
    d: "KeyD",
  } as const;

  window.dispatchEvent(
    new KeyboardEvent(type, {
      key,
      code: codeMap[key],
      bubbles: true,
      cancelable: true,
    }),
  );
}
