"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import { AppBrand } from "@/components/app-brand";
import type {
  MatchupControlAction,
  MatchupControlDispatch,
  MatchupResource,
  MatchupSide,
  VoteWinner,
} from "@/lib/types";

type OverlayDirection = "forward" | "backward" | "left" | "right";

type MatchupEnvelope = {
  matchup: MatchupResource;
};

type MatchupControlEnvelope = {
  ok: true;
  dispatches: MatchupControlDispatch[];
};

function toErrorMessage(payload: unknown, fallback: string) {
  if (payload && typeof payload === "object" && "error" in payload) {
    const error = (payload as { error?: unknown }).error;
    if (typeof error === "string") {
      return error;
    }
    if (error && typeof error === "object" && "message" in error) {
      return String((error as { message: unknown }).message);
    }
  }

  return fallback;
}

export default function ArenaPage() {
  const [matchup, setMatchup] = useState<MatchupResource | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [launchElapsedMs, setLaunchElapsedMs] = useState(0);
  const [voteUnlocked, setVoteUnlocked] = useState(false);
  const [activeVote, setActiveVote] = useState<VoteWinner | null>(null);
  const [voting, setVoting] = useState(false);
  const [controlBusy, setControlBusy] = useState(false);
  const [controlsReady, setControlsReady] = useState(false);
  const leftFrameRef = useRef<HTMLIFrameElement | null>(null);
  const rightFrameRef = useRef<HTMLIFrameElement | null>(null);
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
        const payload = (await response.json()) as MatchupEnvelope | { error?: unknown };
        if (!response.ok) {
          throw new Error(toErrorMessage(payload, "Unable to launch the arena matchup."));
        }
        if (!("matchup" in payload)) {
          throw new Error("Arena launch response did not include a matchup.");
        }
        setMatchup(payload.matchup);
      } catch (launchError) {
        setErrorMessage(launchError instanceof Error ? launchError.message : "Unable to launch the arena matchup.");
      }
    })();
  }, []);

  const isLaunching = !matchup && !errorMessage;
  const loadingCopy =
    typeof window !== "undefined" && ["127.0.0.1", "localhost"].includes(window.location.hostname)
      ? "Local dev can take 1–2 minutes on the first matchup while Next compiles and SONIC warms on AWS A10G."
      : "The arena usually takes about 15–18 seconds to warm both panes.";

  useEffect(() => {
    if (!isLaunching) {
      setLaunchElapsedMs(0);
      return;
    }

    const startedAt = Date.now();
    setLaunchElapsedMs(0);
    const timer = window.setInterval(() => {
      setLaunchElapsedMs(Date.now() - startedAt);
    }, 250);

    return () => window.clearInterval(timer);
  }, [isLaunching]);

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
    if (!matchup) {
      setControlsReady(false);
      return;
    }

    setControlsReady(false);
    const timer = window.setTimeout(() => setControlsReady(true), 2500);
    return () => window.clearTimeout(timer);
  }, [matchup]);

  useEffect(() => {
    return () => {
      for (const interval of holdIntervalsRef.current.values()) {
        window.clearInterval(interval);
      }
      holdIntervalsRef.current.clear();
    };
  }, []);

  function dispatchToFrame(dispatch: MatchupControlDispatch) {
    if (dispatch.transport !== "browser-postmessage" || !matchup) {
      return;
    }

    const participant = dispatch.side === "left" ? matchup.left : matchup.right;
    const frame = dispatch.side === "left" ? leftFrameRef.current : rightFrameRef.current;
    if (!frame?.contentWindow || !participant.browser_url) {
      return;
    }

    frame.contentWindow.postMessage(dispatch.payload, new URL(participant.browser_url).origin);
  }

  async function handleControl(action: MatchupControlAction, side: MatchupSide) {
    if (!matchup || controlBusy || !controlsReady) {
      return;
    }

    setControlBusy(true);
    setErrorMessage(null);

    try {
      const response = await fetch("/api/arena/control", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ matchupId: matchup.id, side, action }),
      });
      const payload = (await response.json()) as MatchupControlEnvelope | { error?: unknown };
      if (!response.ok) {
        throw new Error(toErrorMessage(payload, "Unable to send controls right now."));
      }

      if (!("dispatches" in payload)) {
        throw new Error("Arena control response did not include dispatches.");
      }

      for (const dispatch of payload.dispatches ?? []) {
        dispatchToFrame(dispatch);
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
          asset_pack: matchup.asset_pack,
          left: { simulator: matchup.left.simulator, simulation_id: matchup.left.simulation_id },
          right: { simulator: matchup.right.simulator, simulation_id: matchup.right.simulation_id },
          winner,
        }),
      });
      const payload = (await response.json()) as { error?: unknown };
      if (!response.ok) {
        throw new Error(toErrorMessage(payload, "Unable to record the vote."));
      }
      setActiveVote(winner);
    } catch (voteError) {
      setErrorMessage(voteError instanceof Error ? voteError.message : "Unable to record the vote.");
    } finally {
      setVoting(false);
    }
  }

  function directionToPressAction(direction: OverlayDirection): MatchupControlAction {
    if (direction === "forward") return "forward-press";
    if (direction === "backward") return "backward-press";
    if (direction === "left") return "left-press";
    return "right-press";
  }

  function directionToReleaseAction(direction: OverlayDirection): MatchupControlAction {
    if (direction === "forward") return "forward-release";
    if (direction === "backward") return "backward-release";
    if (direction === "left") return "left-release";
    return "right-release";
  }

  function startOverlayHold(direction: OverlayDirection, side: MatchupSide) {
    const key = `hold:${side}:${direction}`;
    if (holdIntervalsRef.current.has(key)) {
      return;
    }

    void handleControl(directionToPressAction(direction), side);
    const interval = window.setInterval(() => {
      void handleControl(directionToPressAction(direction), side);
    }, 350);
    holdIntervalsRef.current.set(key, interval);
  }

  function stopOverlayHold(direction: OverlayDirection, side: MatchupSide) {
    const key = `hold:${side}:${direction}`;
    const interval = holdIntervalsRef.current.get(key);
    if (interval) {
      window.clearInterval(interval);
      holdIntervalsRef.current.delete(key);
    }
    void handleControl(directionToReleaseAction(direction), side);
  }

  function renderKey(label: string, direction: OverlayDirection, side: MatchupSide) {
    return (
      <button
        type="button"
        className="arena-key"
        onPointerDown={(event) => { event.preventDefault(); startOverlayHold(direction, side); }}
        onPointerUp={(event) => { event.preventDefault(); stopOverlayHold(direction, side); }}
        onPointerCancel={(event) => { event.preventDefault(); stopOverlayHold(direction, side); }}
        onPointerLeave={(event) => { if (event.buttons === 0) stopOverlayHold(direction, side); }}
      >
        {label}
      </button>
    );
  }

  function renderControlPad(side: MatchupSide) {
    return (
      <div className={`arena-controls-overlay arena-controls-overlay-${side}`}>
        <div className="arena-controls-row arena-controls-row-top">
          <span className="arena-key-spacer" aria-hidden="true" />
          {renderKey("W", "forward", side)}
          <span className="arena-key-spacer" aria-hidden="true" />
        </div>
        <div className="arena-controls-row">
          {renderKey("A", "left", side)}
          {side === "left" ? <span className="arena-key-spacer" aria-hidden="true" /> : renderKey("S", "backward", side)}
          {renderKey("D", "right", side)}
        </div>
      </div>
    );
  }

  const launchSeconds = Math.floor(launchElapsedMs / 1000);
  const launchSteps = [
    { label: "Creating matchup", done: launchElapsedMs >= 1500 || Boolean(matchup) },
    { label: "Loading simulators", done: launchElapsedMs >= 4500 || Boolean(matchup) },
    { label: "Preparing browser runtime", done: launchElapsedMs >= 11_000 || Boolean(matchup) },
    { label: "Opening browser panes", done: Boolean(matchup) },
  ];

  return (
    <main className="stack-lg arena-shell">
      <header className="site-header">
        <AppBrand subtitle="Robot Arena" />
        <div className="header-actions">
          <nav className="site-nav" aria-label="Primary">
            <Link href="/">Home</Link>
            <Link href="/leaderboard">Leaderboard</Link>
            <a href="https://runrobot.sh/dashboard">Dashboard</a>
          </nav>
        </div>
      </header>

      {errorMessage ? <p className="arena-error">{errorMessage}</p> : null}

      {isLaunching ? (
        <section className="surface arena-loading-card stack-md" aria-live="polite">
          <div className="stack-xs">
            <span className="eyebrow">Launching matchup</span>
            <h2>Preparing simulators</h2>
            <p className="text-muted">{loadingCopy} Elapsed: {launchSeconds}s.</p>
          </div>
          <div className="arena-loading-list">
            {launchSteps.map((step) => (
              <div key={step.label} className="arena-loading-step" data-complete={step.done ? "true" : "false"}>
                <span className="arena-loading-dot" aria-hidden="true" />
                <span>{step.label}</span>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      <section className="arena-grid">
        <div className="arena-pane surface">
          {matchup?.left.browser_url ? (
            <>
              {renderControlPad("left")}
              <iframe
                ref={leftFrameRef}
                title="Left simulator"
                src={matchup.left.browser_url}
                className="arena-frame"
                loading="eager"
                allow="autoplay; fullscreen"
              />
            </>
          ) : (
            <div className="arena-pane-placeholder">
              <span className="eyebrow">Left pane</span>
              <h3>Simulator</h3>
              <p className="text-muted">Waiting for the shared course to load.</p>
            </div>
          )}
        </div>
        <div className="arena-pane surface">
          {matchup?.right.browser_url ? (
            <>
              {renderControlPad("right")}
              <iframe
                ref={rightFrameRef}
                title="Right simulator"
                src={matchup.right.browser_url}
                className="arena-frame"
                loading="eager"
                allow="autoplay; fullscreen"
              />
            </>
          ) : (
            <div className="arena-pane-placeholder">
              <span className="eyebrow">Right pane</span>
              <h3>Simulator</h3>
              <p className="text-muted">Waiting for the browser runtime to come online.</p>
            </div>
          )}
        </div>
      </section>

      {matchup ? (
        <section className="surface arena-vote-card stack-md">
          <div className="stack-xs">
            <h2>Pick the Winner!</h2>
            <p className="text-muted">
              {voteUnlocked ? "Choose the better run for this course." : "Voting unlocks after 10 seconds of evaluation."}
            </p>
          </div>
          <div className="arena-vote-actions">
            <button
              type="button"
              className="button"
              disabled={!voteUnlocked || voting}
              data-selected={activeVote === "left" ? "true" : undefined}
              onClick={() => void submitVote("left")}
            >
              php-parkour
            </button>
            <button
              type="button"
              className="button button-secondary"
              disabled={!voteUnlocked || voting}
              data-selected={activeVote === "tie" ? "true" : undefined}
              onClick={() => void submitVote("tie")}
            >
              Tie
            </button>
            <button
              type="button"
              className="button"
              disabled={!voteUnlocked || voting}
              data-selected={activeVote === "right" ? "true" : undefined}
              onClick={() => void submitVote("right")}
            >
              SONIC
            </button>
          </div>
        </section>
      ) : null}
    </main>
  );
}
