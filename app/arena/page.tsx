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
  };
};

type ControlAction = "reset" | "forward-press" | "forward-release" | "left-press" | "left-release" | "right-press" | "right-release" | "stop";

export default function ArenaPage() {
  const [matchup, setMatchup] = useState<ArenaLaunchResponse | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [voteUnlocked, setVoteUnlocked] = useState(false);
  const [activeVote, setActiveVote] = useState<VoteWinner | null>(null);
  const [voting, setVoting] = useState(false);
  const [controlBusy, setControlBusy] = useState(false);
  const phpFrameRef = useRef<HTMLIFrameElement | null>(null);
  const launchStartedRef = useRef(false);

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
    const timer = window.setTimeout(() => setVoteUnlocked(true), 10_000);
    return () => window.clearTimeout(timer);
  }, [matchup]);

  useEffect(() => {
    if (!matchup) {
      return;
    }

    const timer = window.setTimeout(() => {
      void handleControl("reset");
    }, 1500);

    return () => window.clearTimeout(timer);
  }, [matchup]);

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

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
    };
  }, [matchup, controlBusy]);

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

  async function handleControl(action: ControlAction) {
    if (!matchup || controlBusy) {
      return;
    }

    setControlBusy(true);
    setErrorMessage(null);

    try {
      if (action === "reset") {
        postPhpControl({ action: "reset" });
      } else if (action === "forward-press") {
        postPhpControl({ action: "keydown", key: "w", code: "KeyW" });
      } else if (action === "forward-release") {
        postPhpControl({ action: "keyup", key: "w", code: "KeyW" });
      } else if (action === "left-press") {
        postPhpControl({ action: "keydown", key: "a", code: "KeyA" });
      } else if (action === "left-release") {
        postPhpControl({ action: "keyup", key: "a", code: "KeyA" });
      } else if (action === "right-press") {
        postPhpControl({ action: "keydown", key: "d", code: "KeyD" });
      } else if (action === "right-release") {
        postPhpControl({ action: "keyup", key: "d", code: "KeyD" });
      } else if (action === "stop") {
        postPhpControl({ action: "keyup", key: "w", code: "KeyW" });
        postPhpControl({ action: "keyup", key: "a", code: "KeyA" });
        postPhpControl({ action: "keyup", key: "d", code: "KeyD" });
      }

      await sendSonicControl(action);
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

  return (
    <main className="stack-xl arena-page-minimal">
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
          {matchup ? (
            <iframe ref={phpFrameRef} className="sim-iframe" src={matchup.left.browserUrl} title="RunRobot MJLab" allow="autoplay; fullscreen" />
          ) : (
            <div className="arena-blank" />
          )}
        </div>
        <div className="arena-screen-card">
          {matchup ? (
            <iframe className="sim-iframe" src={matchup.right.browserUrl} title="SONIC Planner Controls" allow="autoplay; fullscreen" />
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
