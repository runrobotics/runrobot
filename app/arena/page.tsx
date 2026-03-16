"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import { AppBrand } from "@/components/app-brand";
import type { VoteWinner } from "@/lib/types";

type ArenaLaunchResponse = {
  assetPack: "parkour-v1" | "parkour-splat-v1";
  left: {
    simulator: "amazon/php-parkour";
    simulationId: string;
    browserUrl: string;
  };
  right: {
    simulator: "nvidia/sonic";
    simulationId: string;
    browserUrl: string;
    controlUrl: string | null;
    walkReady?: boolean;
  };
};

type ControlAction = "reset" | "forward-ready" | "forward-press" | "forward-release" | "backward-ready" | "backward-press" | "backward-release" | "left-press" | "left-release" | "right-press" | "right-release" | "stop";
type OverlayDirection = "forward" | "backward" | "left" | "right";
type OverlayTarget = "left" | "right";

export default function ArenaPage() {
  const [matchup, setMatchup] = useState<ArenaLaunchResponse | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [voteUnlocked, setVoteUnlocked] = useState(false);
  const [activeVote, setActiveVote] = useState<VoteWinner | null>(null);
  const [voting, setVoting] = useState(false);
  const [controlBusy, setControlBusy] = useState(false);
  const [controlsReady, setControlsReady] = useState(false);
  const [sonicSetupCompleted, setSonicSetupCompleted] = useState(false);
  const phpFrameRef = useRef<HTMLIFrameElement | null>(null);
  const pageRef = useRef<HTMLElement | null>(null);
  const launchStartedRef = useRef(false);
  const holdIntervalsRef = useRef<Map<string, number>>(new Map());

  useEffect(() => {
    if (launchStartedRef.current) {
      return;
    }
    launchStartedRef.current = true;

    void (async () => {
      try {
        const response = await fetch("/api/arena/launch", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ assetPack: "parkour-v1" }),
        });
        const payload = await response.json();
        if (!response.ok) {
          throw new Error(typeof payload.error === "string" ? payload.error : "Unable to launch the arena matchup.");
        }
        setMatchup(payload as ArenaLaunchResponse);
      } catch (launchError) {
        setErrorMessage(launchError instanceof Error ? launchError.message : "Unable to launch the arena matchup.");
      }
    })();
  }, []);

  useEffect(() => {
    if (!matchup) {
      setVoteUnlocked(false);
      return;
    }

    setVoteUnlocked(false);
    setActiveVote(null);
    const timer = window.setTimeout(() => setVoteUnlocked(true), 10_000);
    return () => window.clearTimeout(timer);
  }, [matchup]);

  useEffect(() => {
    setControlsReady(false);
    setSonicSetupCompleted(Boolean(matchup?.right.walkReady));
  }, [matchup]);

  useEffect(() => {
    if (!matchup) {
      return;
    }

    const timer = window.setTimeout(() => {
      setControlsReady(true);
      pageRef.current?.focus();
    }, 2500);

    return () => window.clearTimeout(timer);
  }, [matchup]);

  useEffect(() => {
    const armKeyboard = () => {
      pageRef.current?.focus();
    };

    document.addEventListener("pointerdown", armKeyboard, true);
    return () => {
      document.removeEventListener("pointerdown", armKeyboard, true);
    };
  }, []);

  useEffect(() => {
    if (!matchup) {
      return;
    }

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.repeat || event.metaKey || event.ctrlKey || event.altKey) {
        return;
      }
      if (event.target instanceof HTMLElement) {
        const tag = event.target.tagName;
        if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") {
          return;
        }
      }

      if (event.key === "w" || event.key === "W") {
        void handleControl("forward-press");
        event.preventDefault();
      } else if (event.key === "a" || event.key === "A") {
        void handleControl("left-press");
        event.preventDefault();
      } else if (event.key === "d" || event.key === "D") {
        void handleControl("right-press");
        event.preventDefault();
      } else if (event.key === "Backspace") {
        void handleControl("reset");
        event.preventDefault();
      } else if (event.key === "r" || event.key === "R") {
        void handleControl("stop");
        event.preventDefault();
      }
    };

    const onKeyUp = (event: KeyboardEvent) => {
      if (event.key === "w" || event.key === "W") {
        void handleControl("forward-release");
        event.preventDefault();
      } else if (event.key === "a" || event.key === "A") {
        void handleControl("left-release");
        event.preventDefault();
      } else if (event.key === "d" || event.key === "D") {
        void handleControl("right-release");
        event.preventDefault();
      }
    };

    document.addEventListener("keydown", onKeyDown, true);
    document.addEventListener("keyup", onKeyUp, true);
    return () => {
      document.removeEventListener("keydown", onKeyDown, true);
      document.removeEventListener("keyup", onKeyUp, true);
    };
  }, [matchup, controlBusy, controlsReady, sonicSetupCompleted]);

  function postPhpControl(message: Record<string, unknown>) {
    const frame = phpFrameRef.current;
    if (!frame?.contentWindow || !matchup) {
      return;
    }

    const targetOrigin = new URL(matchup.left.browserUrl).origin;
    frame.contentWindow.postMessage({ type: "runrobot-control", ...message }, targetOrigin);
  }

  async function sendSonicControl(action: ControlAction) {
    if (!matchup?.right.controlUrl) {
      return;
    }

    await fetch("/api/arena/control", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        controlUrl: matchup.right.controlUrl,
        action,
      }),
    });
  }

  async function handleControl(action: ControlAction, target: OverlayTarget | "both" = "both") {
    if (!matchup || controlBusy || !controlsReady) {
      return;
    }

    setControlBusy(true);
    setErrorMessage(null);

    try {
      if (target !== "right" && action === "reset") {
        postPhpControl({ action: "reset" });
      } else if (target !== "right" && action === "forward-press") {
        postPhpControl({ action: "keydown", key: "w", code: "KeyW" });
      } else if (target !== "right" && action === "forward-release") {
        postPhpControl({ action: "keyup", key: "w", code: "KeyW" });
      } else if (target !== "right" && action === "left-press") {
        postPhpControl({ action: "keydown", key: "a", code: "KeyA" });
      } else if (target !== "right" && action === "left-release") {
        postPhpControl({ action: "keyup", key: "a", code: "KeyA" });
      } else if (target !== "right" && action === "right-press") {
        postPhpControl({ action: "keydown", key: "d", code: "KeyD" });
      } else if (target !== "right" && action === "right-release") {
        postPhpControl({ action: "keyup", key: "d", code: "KeyD" });
      } else if (target !== "right" && action === "stop") {
        postPhpControl({ action: "keyup", key: "w", code: "KeyW" });
        postPhpControl({ action: "keyup", key: "a", code: "KeyA" });
        postPhpControl({ action: "keyup", key: "d", code: "KeyD" });
      }

      if (target !== "left") {
        const sonicAction =
          action === "forward-press" && !sonicSetupCompleted
            ? "forward-ready"
            : action === "backward-press" && !sonicSetupCompleted
              ? "backward-ready"
              : action;
        await sendSonicControl(sonicAction);
        if (action === "reset") {
          setSonicSetupCompleted(false);
        }
        if (sonicAction === "forward-ready" || sonicAction === "backward-ready") {
          setSonicSetupCompleted(true);
        }
      }
    } catch (controlError) {
      setErrorMessage(controlError instanceof Error ? controlError.message : "Unable to send controls right now.");
    } finally {
      window.setTimeout(() => setControlBusy(false), 80);
    }
  }

  async function submitVote(winner: VoteWinner) {
    if (!matchup || !voteUnlocked || voting) {
      return;
    }

    setVoting(true);
    setErrorMessage(null);

    try {
      const response = await fetch("/api/arena/vote", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          asset_pack: matchup.assetPack,
          left: { simulator: matchup.left.simulator, simulation_id: matchup.left.simulationId },
          right: { simulator: matchup.right.simulator, simulation_id: matchup.right.simulationId },
          winner,
        }),
      });
      const payload = await response.json();
      if (!response.ok) {
        throw new Error(typeof payload.error === "string" ? payload.error : "Unable to record the vote.");
      }
      setActiveVote(winner);
    } catch (voteError) {
      setErrorMessage(voteError instanceof Error ? voteError.message : "Unable to record the vote.");
    } finally {
      setVoting(false);
    }
  }

  function directionToPressAction(direction: OverlayDirection): ControlAction {
    if (direction === "forward") return "forward-press";
    if (direction === "backward") return "backward-press";
    if (direction === "left") return "left-press";
    return "right-press";
  }

  function directionToReleaseAction(direction: OverlayDirection): ControlAction {
    if (direction === "forward") return "forward-release";
    if (direction === "backward") return "backward-release";
    if (direction === "left") return "left-release";
    return "right-release";
  }

  function startOverlayHold(direction: OverlayDirection, target: OverlayTarget) {
    const key = `hold:${target}:${direction}`;
    if (holdIntervalsRef.current.has(key)) {
      return;
    }

    void handleControl(directionToPressAction(direction), target);
    const interval = window.setInterval(() => {
      void handleControl(directionToPressAction(direction), target);
    }, 350);
    holdIntervalsRef.current.set(key, interval);
  }

  function stopOverlayHold(direction: OverlayDirection, target: OverlayTarget) {
    const key = `hold:${target}:${direction}`;
    const interval = holdIntervalsRef.current.get(key);
    if (interval) {
      window.clearInterval(interval);
      holdIntervalsRef.current.delete(key);
    }
    void handleControl(directionToReleaseAction(direction), target);
  }

  function renderControlPad(side: "left" | "right") {
    return (
      <div className={`arena-controls-overlay arena-controls-overlay-${side}`}>
        <div className="arena-controls-row arena-controls-row-top">
          <span className="arena-key-spacer" aria-hidden="true" />
          <button
            type="button"
            className="arena-key"
            onPointerDown={(event) => { event.preventDefault(); startOverlayHold("forward", side); }}
            onPointerUp={(event) => { event.preventDefault(); stopOverlayHold("forward", side); }}
            onPointerCancel={(event) => { event.preventDefault(); stopOverlayHold("forward", side); }}
            onPointerLeave={(event) => { if (event.buttons === 0) stopOverlayHold("forward", side); }}
          >
            W
          </button>
          <span className="arena-key-spacer" aria-hidden="true" />
        </div>
        <div className="arena-controls-row">
          {side === "left" ? (
            <button
              type="button"
              className="arena-key"
              onPointerDown={(event) => { event.preventDefault(); startOverlayHold("left", side); }}
              onPointerUp={(event) => { event.preventDefault(); stopOverlayHold("left", side); }}
              onPointerCancel={(event) => { event.preventDefault(); stopOverlayHold("left", side); }}
              onPointerLeave={(event) => { if (event.buttons === 0) stopOverlayHold("left", side); }}
            >
              A
            </button>
          ) : (
            <button
              type="button"
              className="arena-key"
              onPointerDown={(event) => { event.preventDefault(); startOverlayHold("backward", side); }}
              onPointerUp={(event) => { event.preventDefault(); stopOverlayHold("backward", side); }}
              onPointerCancel={(event) => { event.preventDefault(); stopOverlayHold("backward", side); }}
              onPointerLeave={(event) => { if (event.buttons === 0) stopOverlayHold("backward", side); }}
            >
              S
            </button>
          )}
          {side === "left" ? (
            <span className="arena-key-spacer" aria-hidden="true" />
          ) : (
            <button
              type="button"
              className="arena-key"
              onPointerDown={(event) => { event.preventDefault(); startOverlayHold("left", side); }}
              onPointerUp={(event) => { event.preventDefault(); stopOverlayHold("left", side); }}
              onPointerCancel={(event) => { event.preventDefault(); stopOverlayHold("left", side); }}
              onPointerLeave={(event) => { if (event.buttons === 0) stopOverlayHold("left", side); }}
            >
              A
            </button>
          )}
          <button
            type="button"
            className="arena-key"
            onPointerDown={(event) => { event.preventDefault(); startOverlayHold("right", side); }}
            onPointerUp={(event) => { event.preventDefault(); stopOverlayHold("right", side); }}
            onPointerCancel={(event) => { event.preventDefault(); stopOverlayHold("right", side); }}
            onPointerLeave={(event) => { if (event.buttons === 0) stopOverlayHold("right", side); }}
          >
            D
          </button>
        </div>
      </div>
    );
  }

  return (
    <main ref={pageRef} className="stack-xl arena-page-minimal" tabIndex={0}>
      <header className="site-header arena-header-minimal">
        <AppBrand subtitle="Arena" />
        <div className="header-actions">
          <nav className="site-nav" aria-label="Primary">
            <Link href="/">Home</Link>
            <Link href="/leaderboard">Leaderboard</Link>
            <Link href="/dashboard">Dashboard</Link>
          </nav>
        </div>
      </header>

      <section className="arena-stage-clean">
        <div className="arena-screen-card">
          {renderControlPad("left")}
          {matchup ? (
            <iframe ref={phpFrameRef} className="sim-iframe" src={matchup.left.browserUrl} title="RunRobot MJLab" allow="autoplay; fullscreen" tabIndex={-1} />
          ) : (
            <div className="arena-blank" />
          )}
        </div>
        <div className="arena-screen-card">
          {renderControlPad("right")}
          {matchup ? (
            <iframe className="sim-iframe" src={matchup.right.browserUrl} title="SONIC Planner Controls" allow="autoplay; fullscreen" tabIndex={-1} />
          ) : (
            <div className="arena-blank" />
          )}
        </div>
      </section>

      {errorMessage ? (
        <section className="surface feature-card stack-sm">
          <p className="text-error">{errorMessage}</p>
        </section>
      ) : null}

      {voteUnlocked && matchup ? (
        <section className="surface feature-card stack-md arena-vote-card-minimal">
          <div className="stack-xs vote-card-heading">
            <span className="eyebrow">Arena vote</span>
            <h2>Pick the Winner!</h2>
          </div>
          <div className="vote-actions centered-actions">
            <button className={`button button-secondary ${activeVote === "left" ? "vote-button-active" : ""}`} type="button" disabled={voting} onClick={() => void submitVote("left")}>php-parkour</button>
            <button className={`button button-secondary ${activeVote === "tie" ? "vote-button-active" : ""}`} type="button" disabled={voting} onClick={() => void submitVote("tie")}>Tie</button>
            <button className={`button button-secondary ${activeVote === "right" ? "vote-button-active" : ""}`} type="button" disabled={voting} onClick={() => void submitVote("right")}>SONIC</button>
          </div>
        </section>
      ) : null}
    </main>
  );
}
