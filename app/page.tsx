import Link from "next/link";

import { CodeSnippet } from "@/components/code-snippet";

export default function HomePage() {
  return (
    <main>
      <div className="shell">
        <header className="topbar">
          <div className="brand">runrobot</div>
          <nav className="navlinks">
            <Link href="/arena">Arena</Link>
            <Link href="/leaderboard">Leaderboard</Link>
          </nav>
        </header>

        <section className="hero">
          <div className="hero-copy">
            <div className="eyebrow">Simulator-first API</div>
            <h1>Launch shared simulator matchups with one API call.</h1>
            <p>
              Start php-parkour or NVIDIA SONIC on the same obstacle pack, open the returned browser URL, and compare them
              side by side with a public vote-backed leaderboard.
            </p>
            <div className="hero-actions">
              <Link className="button" href="/arena">Open arena</Link>
              <Link className="secondary-button" href="/leaderboard">View leaderboard</Link>
            </div>
          </div>
          <CodeSnippet />
        </section>

        <section className="grid-3">
          <article className="feature-card">
            <h3>Shared asset packs</h3>
            <p>
              Start with <code>parkour-v1</code> or <code>parkour-splat-v1</code>. Both route php-parkour and SONIC through the same logical course selection.
            </p>
          </article>
          <article className="feature-card">
            <h3>Two simulators</h3>
            <p>
              Launch <code>amazon/php-parkour</code> in MJLab or <code>nvidia/sonic</code> in planner mode with the same API contract.
            </p>
          </article>
          <article className="feature-card">
            <h3>Per-pack ELO</h3>
            <p>
              Arena votes update a simple head-to-head leaderboard so each shared asset pack can surface its current winner.
            </p>
          </article>
        </section>
      </div>
    </main>
  );
}
