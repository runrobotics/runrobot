import Link from "next/link";

import { getLeaderboard } from "@/lib/api";
import type { AssetPackId } from "@/lib/types";

export const dynamic = "force-dynamic";

const ASSET_PACKS: AssetPackId[] = ["parkour-v1", "parkour-splat-v1"];

export default async function LeaderboardPage() {
  const leaderboards = await Promise.all(
    ASSET_PACKS.map(async (assetPack) => {
      try {
        const response = await getLeaderboard(assetPack);
        return { assetPack, leaderboard: response.leaderboard, error: null };
      } catch (loadError) {
        return {
          assetPack,
          leaderboard: null,
          error: loadError instanceof Error ? loadError.message : "Unable to load the leaderboard.",
        };
      }
    }),
  );

  return (
    <main>
      <div className="shell">
        <header className="topbar">
          <div className="brand">runrobot</div>
          <nav className="navlinks">
            <Link href="/">Home</Link>
            <Link href="/arena">Arena</Link>
          </nav>
        </header>

        <section className="dual-grid" style={{ gridTemplateColumns: "minmax(0, 1fr)" }}>
          <div className="leaderboard-card">
            <h2 className="section-title">Asset-pack leaderboard</h2>
            <p>Each shared course tracks php-parkour vs SONIC independently.</p>
          </div>
          {leaderboards.map(({ assetPack, leaderboard, error }) => (
            <div className="leaderboard-card" key={assetPack}>
              <h3 style={{ marginTop: 0 }}>{assetPack}</h3>
              {error ? <p className="error-text">{error}</p> : null}
              {leaderboard ? (
                <>
                  <p className="table-meta">
                    {leaderboard.winner ? `Current winner: ${leaderboard.winner}` : "Current result: tied"}
                  </p>
                  <table className="leaderboard-table">
                    <thead>
                      <tr>
                        <th>Simulator</th>
                        <th>Rating</th>
                        <th>Wins</th>
                        <th>Losses</th>
                        <th>Ties</th>
                        <th>Total votes</th>
                      </tr>
                    </thead>
                    <tbody>
                      {leaderboard.entries.map((entry) => (
                        <tr key={`${assetPack}-${entry.simulator}`}>
                          <td className={leaderboard.winner === entry.simulator ? "leader" : undefined}>{entry.simulator}</td>
                          <td>{entry.rating}</td>
                          <td>{entry.wins}</td>
                          <td>{entry.losses}</td>
                          <td>{entry.ties}</td>
                          <td>{entry.votes}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </>
              ) : null}
            </div>
          ))}
        </section>
      </div>
    </main>
  );
}
