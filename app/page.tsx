import Link from "next/link";

import { AppBrand } from "@/components/app-brand";
import { listPolicyPackages } from "@/lib/policy-packages";

const packageLayout = `my-policy/
  policy.yaml
  robot.yaml
  scene.yaml
  validator.py`;

export default async function HomePage() {
  const packages = await listPolicyPackages();

  return (
    <main className="stack-xl">
      <header className="site-header">
        <AppBrand subtitle="Policy packages for robots" />
        <div className="header-actions">
          <nav className="site-nav" aria-label="Primary">
            <Link href="/policies/php-parkour">PHP Parkour</Link>
            <a href="https://runrobot.sh">RunRobot Cloud</a>
          </nav>
        </div>
      </header>

      <section className="hero hero-grid">
        <div className="hero-copy stack-lg">
          <div className="stack-md">
            <h1>
              Package a policy.
              <br />
              Run it everywhere.
            </h1>
            <p className="lede">
              runrobot is the open-source package and browser runtime layer for robot policies. The package boundary is
              the product: <code>policy.yaml</code>, <code>robot.yaml</code>, <code>scene.yaml</code>, and a validator.
            </p>
          </div>

          <div className="row">
            <Link className="button" href="/policies/php-parkour">
              Run PHP Parkour
            </Link>
            <a className="button button-secondary" href="https://runrobot.sh">
              Open RunRobot Cloud
            </a>
          </div>
        </div>

        <article className="snippet-panel">
          <div className="snippet-shell">
            <div className="snippet-tabbar">
              <div className="snippet-tabs" role="tablist" aria-label="Package contract">
                <button type="button" className="snippet-tab is-active" aria-selected="true">
                  Package
                </button>
              </div>
            </div>
            <div className="snippet-code-surface">
              <pre className="snippet-pre">
                <code className="snippet-code">{packageLayout}</code>
              </pre>
            </div>
          </div>
        </article>
      </section>

      <section className="catalog-grid">
        <article className="surface feature-card official-card stack-sm">
          <div className="official-card-top">
            <span className="official-badge">runrobot</span>
            <span className="official-role">Open-source boundary</span>
          </div>
          <h2>What lives here</h2>
          <p className="text-muted">
            Package manifests, conformance validation, the browser runtime, and the reference local workflow for a
            runnable policy.
          </p>
        </article>

        <article className="surface feature-card official-card stack-sm">
          <div className="official-card-top">
            <span className="official-badge">runrobot-cloud</span>
            <span className="official-role">Hosted control plane</span>
          </div>
          <h2>What stays there</h2>
          <p className="text-muted">
            Publishing APIs, arena orchestration, preference collection, robot sessions, rankings, hosted dashboards,
            and private backend infrastructure.
          </p>
        </article>

        <article className="surface feature-card official-card stack-sm">
          <div className="official-card-top">
            <span className="official-badge">Contract</span>
            <span className="official-role">Add runtimes rarely</span>
          </div>
          <h2>Add policies constantly</h2>
          <p className="text-muted">
            Training stacks stay flexible. Internal architectures stay flexible. Export once into the package contract
            and let the platform do the integration work.
          </p>
        </article>
      </section>

      <section className="stack-md">
        <div className="section-header">
          <div className="stack-xs">
            <span className="eyebrow">Packages</span>
            <h2>Current runnable packages</h2>
          </div>
        </div>
        <div className="catalog-grid">
          {packages.map((bundle) => (
            <article key={bundle.slug} className="surface feature-card stack-sm">
              <div className="row">
                <span className="badge">{bundle.policy.runtime.kind}</span>
                <span className="badge">{bundle.robot.robot.key}</span>
              </div>
              <h3>{bundle.policy.metadata.title}</h3>
              <p className="text-muted">{bundle.policy.metadata.description}</p>
              <div className="row">
                <Link className="button" href={`/policies/${bundle.slug}`}>
                  Open package
                </Link>
              </div>
            </article>
          ))}
        </div>
      </section>
    </main>
  );
}
