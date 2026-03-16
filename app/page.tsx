import Link from "next/link";

import { AppBrand } from "@/components/app-brand";
import { CodeSnippet } from "@/components/code-snippet";
import { SignInLink } from "@/components/sign-in-link";
import { getApiBaseUrl, getSiteBaseUrl } from "@/lib/site";

export default function HomePage() {
  const apiBaseUrl = getApiBaseUrl();
  const siteBaseUrl = getSiteBaseUrl();
  const signInHref = `${siteBaseUrl}/api/auth/signin?callbackUrl=${encodeURIComponent(`${siteBaseUrl}/dashboard`)}`;

  return (
    <main className="stack-xl">
      <header className="site-header">
        <AppBrand subtitle="Run Your Robot Fast" />
        <div className="header-actions">
          <nav className="site-nav" aria-label="Primary">
            <Link href="/arena">Arena</Link>
            <Link href="/leaderboard">Leaderboard</Link>
            <a href={`${siteBaseUrl}/dashboard`}>Dashboard</a>
          </nav>
          <SignInLink href={signInHref} />
        </div>
      </header>

      <section className="hero hero-grid">
        <div className="hero-copy stack-lg">
          <div className="stack-md">
            <h1>
              Run robots
              <br />
              with an API.
            </h1>
            <p className="lede">
              Launch php-parkour and NVIDIA SONIC on the same shared course, compare them side by side, and keep your
              simulator workflows tied to one developer-facing API.
            </p>
          </div>
          <div className="row">
            <SignInLink href={signInHref} />
            <Link className="button button-secondary" href="/arena">
              Try Robot in Browser
            </Link>
          </div>
        </div>

        <CodeSnippet apiBaseUrl={apiBaseUrl} />
      </section>

      <section className="catalog-grid">
        <article className="surface feature-card official-card stack-sm">
          <div className="official-card-top">
            <span className="official-badge">Simulator-first</span>
            <span className="official-role">Shared API contract</span>
          </div>
          <h2>Shared asset packs</h2>
          <p className="text-muted">
            Start with <code>parkour-v1</code> and <code>parkour-splat-v1</code>. The API chooses the simulator-specific
            scene wiring so php-parkour and SONIC line up on the same course.
          </p>
        </article>

        <article className="surface feature-card official-card stack-sm">
          <div className="official-card-top">
            <span className="official-badge">Arena</span>
            <span className="official-role">Head to head</span>
          </div>
          <h2>Compare simulators directly</h2>
          <p className="text-muted">
            Open both simulators side by side, broadcast the same controls to each, and vote after a short hands-on
            evaluation window.
          </p>
        </article>

        <article className="surface feature-card official-card stack-sm">
          <div className="official-card-top">
            <span className="official-badge">Dashboard</span>
            <span className="official-role">Developer access</span>
          </div>
          <h2>Generate and track API keys</h2>
          <p className="text-muted">
            Sign in with GitHub, create your own RunRobot key, and see how many simulation launch requests you have made.
          </p>
        </article>
      </section>
    </main>
  );
}
