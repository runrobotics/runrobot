import Link from "next/link";

import { AppBrand } from "@/components/app-brand";
import { getLeaderboard } from "@/lib/api";
import { getSiteBaseUrl } from "@/lib/site";
import type { AssetPackId } from "@/lib/types";

export const dynamic = "force-dynamic";

const ASSET_PACKS: AssetPackId[] = ["parkour-v1", "parkour-splat-v1"];

export default async function LeaderboardPage() {
  const siteBaseUrl = getSiteBaseUrl();
  const leaderboards = await Promise.all(
    ASSET_PACKS.map(async (assetPack) => {
      try {
        const response = await getLeaderboard(assetPack);
        return { assetPack, leaderboard: response.leaderboard, error: null };
      } catch (error) {
        return {
          assetPack,
          leaderboard: null,
          error: error instanceof Error ? error.message : "Unable to load the leaderboard.",
        };
      }
    }),
  );

  return (
    <main className="stack-xl">
      <header className="site-header">
        <AppBrand subtitle="Leaderboard" />
        <div className="header-actions">
          <nav className="site-nav" aria-label="Primary">
            <Link href="/">Home</Link>
            <Link href="/arena">Arena</Link>
            <a href={`${siteBaseUrl}/dashboard`}>Dashboard</a>
            <a href={`${siteBaseUrl}/leaderboard`}>Official leaderboard</a>
          </nav>
        </div>
      </header>

      <section className="stack-md">
        <div className="section-header">
          <div className="stack-xs">
            <span className="eyebrow">Leaderboard</span>
            <h1>Simulator rankings by asset pack</h1>
            <p className="lede">
              This public page is a reference client for the aggregate leaderboard API. Official production rankings live on
              runrobot.sh and may use a more advanced ranking pipeline than the example elo.ts helper in this repo.
            </p>
          </div>
        </div>
      </section>

      <section className="surface feature-card stack-sm">
        <span className="eyebrow">Reference-only math</span>
        <h2>elo.ts is educational, not canonical</h2>
        <p className="text-muted">
          The public repo shows how pairwise Elo-style math works. The official leaderboard on runrobot.sh is computed
          server-side from production votes after private filtering, and the production methodology may be stronger than the
          demo math shown here.
        </p>
      </section>

      <section className="stack-md">
        {leaderboards.map(({ assetPack, leaderboard, error }) => (
          <article key={assetPack} className="surface feature-card stack-md">
            <div className="section-header">
              <div className="stack-xs">
                <span className="eyebrow">{assetPack}</span>
                <h2>{assetPack === "parkour-v1" ? "Classic parkour course" : "Splat-backed parkour course"}</h2>
              </div>
              {leaderboard?.winner ? <span className="badge success">Leader: {leaderboard.winner}</span> : null}
            </div>
            {error ? <p className="text-error">{error}</p> : null}
            {leaderboard ? (
              <table className="leaderboard-table">
                <thead>
                  <tr>
                    <th>Simulator</th>
                    <th>Rating</th>
                    <th>Confidence</th>
                    <th>Status</th>
                    <th>Wins</th>
                    <th>Losses</th>
                    <th>Ties</th>
                    <th>Counted votes</th>
                  </tr>
                </thead>
                <tbody>
                  {leaderboard.entries.map((entry) => (
                    <tr key={`${assetPack}-${entry.simulator}`}>
                      <td className={leaderboard.winner === entry.simulator ? "leader" : undefined}>{entry.simulator}</td>
                      <td>{entry.rating}</td>
                      <td>
                        {entry.confidence_low !== null && entry.confidence_high !== null
                          ? `${entry.confidence_low}–${entry.confidence_high}`
                          : "—"}
                      </td>
                      <td>{entry.provisional ? "Provisional" : "Ranked"}</td>
                      <td>{entry.wins}</td>
                      <td>{entry.losses}</td>
                      <td>{entry.ties}</td>
                      <td>{entry.counted_votes}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : null}
          </article>
        ))}
      </section>
    </main>
  );
}
