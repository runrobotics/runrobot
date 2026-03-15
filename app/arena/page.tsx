"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { createSimulation, getLeaderboard, getSimulation, submitVote } from "@/lib/api";
import { applyEloMatch, DEFAULT_ELO_K, DEFAULT_ELO_RATING } from "@/lib/elo";
import type { AssetPackId, Leaderboard, SimulationResource, SimulatorId, VoteWinner } from "@/lib/types";

const DEFAULT_ASSET_PACK: AssetPackId = "parkour-v1";
const MATCHUP: [SimulatorId, SimulatorId] = ["amazon/php-parkour", "nvidia/sonic"];
const ASSET_PACK_OPTIONS: Array<{ id: AssetPackId; label: string; description: string }> = [
  {
    id: "parkour-v1",
    label: "parkour-v1",
    description: "Shared parkour lane with the current course in both simulators.",
  },
  {
    id: "parkour-splat-v1",
    label: "parkour-splat-v1",
    description: "The same matchup with the richer splat-backed php-parkour environment.",
  },
];

async function waitForReady(simulation: SimulationResource, token: string) {
  if (simulation.status === "ready") {
    return simulation;
  }

  let current = simulation;
  for (let attempt = 0; attempt < 25; attempt += 1) {
    await new Promise((resolve) => window.setTimeout(resolve, 1500));
    const next = await getSimulation(current.id, token);
    current = next.simulation;
    if (current.status === "ready" || current.status === "failed") {
      break;
    }
  }

  return current;
}

export default function ArenaPage() {
  const [token, setToken] = useState("");
  const [assetPack, setAssetPack] = useState<AssetPackId>(DEFAULT_ASSET_PACK);
  const [leftSimulation, setLeftSimulation] = useState<SimulationResource | null>(null);
  const [rightSimulation, setRightSimulation] = useState<SimulationResource | null>(null);
  const [leaderboard, setLeaderboard] = useState<Leaderboard | null>(null);
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState("Paste an API token and launch both simulators on the same asset pack.");
  const [error, setError] = useState<string | null>(null);
  const [lastVote, setLastVote] = useState<VoteWinner | null>(null);
  const tokenInputRef = useRef<HTMLInputElement | null>(null);
  const assetSelectRef = useRef<HTMLSelectElement | null>(null);
  const launchButtonRef = useRef<HTMLButtonElement | null>(null);
  const voteLeftRef = useRef<HTMLButtonElement | null>(null);
  const voteTieRef = useRef<HTMLButtonElement | null>(null);
  const voteRightRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    const cached = window.localStorage.getItem("runrobot.apiToken");
    if (cached) {
      setToken(cached);
      if (tokenInputRef.current) {
        tokenInputRef.current.value = cached;
      }
    }
  }, []);

  useEffect(() => {
    const input = tokenInputRef.current;
    if (!input) {
      return;
    }

    const syncToken = () => setToken(input.value);
    input.addEventListener("input", syncToken);
    input.addEventListener("change", syncToken);
    return () => {
      input.removeEventListener("input", syncToken);
      input.removeEventListener("change", syncToken);
    };
  }, []);

  useEffect(() => {
    const select = assetSelectRef.current;
    if (!select) {
      return;
    }

    const syncAssetPack = () => setAssetPack(select.value as AssetPackId);
    select.addEventListener("input", syncAssetPack);
    select.addEventListener("change", syncAssetPack);
    return () => {
      select.removeEventListener("input", syncAssetPack);
      select.removeEventListener("change", syncAssetPack);
    };
  }, []);

  useEffect(() => {
    void getLeaderboard(assetPack)
      .then((response) => setLeaderboard(response.leaderboard))
      .catch(() => setLeaderboard(null));
  }, [assetPack]);

  const projected = useMemo(() => {
    const leftRating = leaderboard?.entries.find((entry) => entry.simulator === MATCHUP[0])?.rating ?? DEFAULT_ELO_RATING;
    const rightRating = leaderboard?.entries.find((entry) => entry.simulator === MATCHUP[1])?.rating ?? DEFAULT_ELO_RATING;
    return {
      leftWins: applyEloMatch(leftRating, rightRating, "left", DEFAULT_ELO_K),
      rightWins: applyEloMatch(leftRating, rightRating, "right", DEFAULT_ELO_K),
      tie: applyEloMatch(leftRating, rightRating, "tie", DEFAULT_ELO_K),
    };
  }, [leaderboard]);

  const launch = useCallback(async () => {
    const currentToken = tokenInputRef.current?.value.trim() ?? token.trim();
    const currentAssetPack = (assetSelectRef.current?.value as AssetPackId | undefined) ?? assetPack;

    if (!currentToken) {
      setError("An API token is required to launch simulator sessions.");
      return;
    }

    setLoading(true);
    setError(null);
    setLastVote(null);
    setLeftSimulation(null);
    setRightSimulation(null);
    setStatus(`Creating php-parkour and SONIC sessions for ${currentAssetPack}...`);
    window.localStorage.setItem("runrobot.apiToken", currentToken);

    try {
      const [leftCreated, rightCreated] = await Promise.allSettled([
        createSimulation(
          {
            simulator: MATCHUP[0],
            robot: "unitree/g1",
            assets: currentAssetPack,
            target: "browser",
            startup: "ready",
          },
          currentToken,
        ),
        createSimulation(
          {
            simulator: MATCHUP[1],
            robot: "unitree/g1",
            assets: currentAssetPack,
            target: "browser",
            startup: "ready",
          },
          currentToken,
        ),
      ]);

      const failures: string[] = [];
      let leftReady: SimulationResource | null = null;
      let rightReady: SimulationResource | null = null;

      if (leftCreated.status === "fulfilled") {
        leftReady = await waitForReady(leftCreated.value.simulation, currentToken);
      } else {
        failures.push(`php-parkour: ${leftCreated.reason instanceof Error ? leftCreated.reason.message : "launch failed"}`);
      }

      if (rightCreated.status === "fulfilled") {
        rightReady = await waitForReady(rightCreated.value.simulation, currentToken);
      } else {
        failures.push(`SONIC: ${rightCreated.reason instanceof Error ? rightCreated.reason.message : "launch failed"}`);
      }

      setLeftSimulation(leftReady);
      setRightSimulation(rightReady);

      if (leftReady && rightReady) {
        setStatus("Both simulators are live. Compare behavior and cast a vote.");
      } else if (leftReady || rightReady) {
        setStatus("One simulator is live. The other failed to launch.");
      } else {
        setStatus("Neither simulator launched successfully.");
      }

      if (failures.length) {
        setError(failures.join(" | "));
      }
    } catch (launchError) {
      setError(launchError instanceof Error ? launchError.message : "Failed to launch one or more simulator sessions.");
      setStatus("Launch failed before either simulator became ready.");
    } finally {
      setLoading(false);
    }
  }, [assetPack, token]);

  useEffect(() => {
    const button = launchButtonRef.current;
    if (!button) {
      return;
    }

    const handleLaunch = (event: Event) => {
      event.preventDefault();
      void launch();
    };

    button.addEventListener("click", handleLaunch);
    return () => {
      button.removeEventListener("click", handleLaunch);
    };
  }, [launch]);

  const vote = useCallback(async (winner: VoteWinner) => {
    if (!leftSimulation || !rightSimulation) {
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const response = await submitVote({
        asset_pack: assetPack,
        left: { simulator: leftSimulation.simulator, simulation_id: leftSimulation.id },
        right: { simulator: rightSimulation.simulator, simulation_id: rightSimulation.id },
        winner,
      }, token.trim() || undefined);
      setLeaderboard(response.leaderboard);
      setLastVote(winner);
      setStatus("Vote recorded. The leaderboard now reflects the updated head-to-head result.");
    } catch (voteError) {
      setError(voteError instanceof Error ? voteError.message : "Unable to submit vote.");
    } finally {
      setLoading(false);
    }
  }, [assetPack, leftSimulation, rightSimulation, token]);

  useEffect(() => {
    const handlers: Array<[HTMLButtonElement | null, VoteWinner]> = [
      [voteLeftRef.current, "left"],
      [voteTieRef.current, "tie"],
      [voteRightRef.current, "right"],
    ];

    const cleanups = handlers
      .filter((entry): entry is [HTMLButtonElement, VoteWinner] => Boolean(entry[0]))
      .map(([button, winner]) => {
        const handleVote = (event: Event) => {
          event.preventDefault();
          void vote(winner);
        };
        button.addEventListener("click", handleVote);
        return () => button.removeEventListener("click", handleVote);
      });

    return () => {
      cleanups.forEach((cleanup) => cleanup());
    };
  }, [vote]);

  const assetPackMeta = ASSET_PACK_OPTIONS.find((entry) => entry.id === assetPack) ?? ASSET_PACK_OPTIONS[0];

  return (
    <main>
      <div className="shell">
        <header className="topbar">
          <div className="brand">runrobot</div>
          <nav className="navlinks">
            <a href="/">Home</a>
            <a href="/leaderboard">Leaderboard</a>
          </nav>
        </header>

        <section className="dual-grid">
          <aside className="panel">
            <h2 className="section-title">Arena</h2>
            <p>{assetPackMeta.description}</p>
            <div className="inputs">
              <label>
                <div className="label">RunRobot API token</div>
                <input
                  className="input"
                  ref={tokenInputRef}
                  onChange={(event) => setToken(event.target.value)}
                  placeholder="Paste your bearer token"
                  type="password"
                  value={token}
                />
              </label>
              <label>
                <div className="label">Asset pack</div>
                <select className="select" onChange={(event) => setAssetPack(event.target.value as AssetPackId)} ref={assetSelectRef} value={assetPack}>
                  {ASSET_PACK_OPTIONS.map((option) => (
                    <option key={option.id} value={option.id}>{option.label}</option>
                  ))}
                </select>
              </label>
              <button className="launch-button" disabled={loading} ref={launchButtonRef} type="button">
                {loading ? "Working..." : "Launch matchup"}
              </button>
              <div className="status-line">{status}</div>
              {error ? <div className="error-text">{error}</div> : null}
            </div>
          </aside>

          <section className="split-view">
            <article className="iframe-card">
              <h3>amazon/php-parkour</h3>
              <p>MJLab browser runtime on the selected shared asset pack.</p>
              <div className="iframe-shell">
                {leftSimulation?.browser_url ? (
                  <iframe className="sim-iframe" src={leftSimulation.browser_url} title="php-parkour" />
                ) : (
                  <div className="placeholder">Launch the arena to load php-parkour.</div>
                )}
              </div>
            </article>

            <article className="iframe-card">
              <h3>nvidia/sonic</h3>
              <p>Planner-mode SONIC session, primed and ready for forward input.</p>
              <div className="iframe-shell">
                {rightSimulation?.browser_url ? (
                  <iframe className="sim-iframe" src={rightSimulation.browser_url} title="SONIC" />
                ) : (
                  <div className="placeholder">Launch the arena to load SONIC.</div>
                )}
              </div>
            </article>
          </section>
        </section>

        <section className="grid-3" style={{ paddingTop: 0 }}>
          <article className="vote-card">
            <h2 className="section-title">Cast vote</h2>
            <p>Choose the better run for this asset pack. Ties are supported.</p>
            <div className="vote-actions">
              <button className={lastVote === "left" ? "vote-button vote-button-active" : "vote-button"} ref={voteLeftRef} type="button">
                php-parkour wins
              </button>
              <button className={lastVote === "tie" ? "vote-button vote-button-active" : "vote-button"} ref={voteTieRef} type="button">
                Tie
              </button>
              <button className={lastVote === "right" ? "vote-button vote-button-active" : "vote-button"} ref={voteRightRef} type="button">
                SONIC wins
              </button>
            </div>
          </article>

          <article className="feature-card">
            <h3>Projected next ratings</h3>
            <p>Current public ELO uses K={DEFAULT_ELO_K}. These are the resulting ratings if the next vote lands in each bucket.</p>
            <p className="table-meta">php-parkour win: {projected.leftWins.left} / {projected.leftWins.right}</p>
            <p className="table-meta">Tie: {projected.tie.left} / {projected.tie.right}</p>
            <p className="table-meta">SONIC win: {projected.rightWins.left} / {projected.rightWins.right}</p>
          </article>

          <article className="feature-card">
            <h3>Current leader</h3>
            <p>
              {leaderboard?.winner ? `${leaderboard.winner} leads ${leaderboard.asset_pack}.` : "The matchup is tied or has no votes yet."}
            </p>
            <p className="table-meta">Leaderboard updates after every submitted vote.</p>
          </article>
        </section>
      </div>
    </main>
  );
}
