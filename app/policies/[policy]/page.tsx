import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { AppBrand } from "@/components/app-brand";
import { BrowserPolicyPlayer } from "@/components/browser-policy-player";
import { loadPolicyPackage, toBrowserPolicyRunConfig } from "@/lib/policy-packages";

type Props = {
  params: Promise<{
    policy: string;
  }>;
  searchParams: Promise<{
    embed?: string;
  }>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { policy } = await params;
  const bundle = await loadPolicyPackage(policy);
  return {
    title: bundle ? `${bundle.policy.metadata.title} | runrobot` : `${policy} | runrobot`,
  };
}

export default async function PolicyPage({ params, searchParams }: Props) {
  const [{ policy }, resolvedSearchParams] = await Promise.all([params, searchParams]);
  const bundle = await loadPolicyPackage(policy);
  if (!bundle) {
    notFound();
  }

  const config = toBrowserPolicyRunConfig(bundle);
  const embed = resolvedSearchParams.embed === "1";

  if (embed) {
    return <BrowserPolicyPlayer config={config} embed />;
  }

  return (
    <main className="stack-xl">
      <header className="site-header">
        <AppBrand subtitle="Policy package" />
        <div className="header-actions">
          <nav className="site-nav" aria-label="Primary">
            <Link href="/">Home</Link>
            <Link href="/policies/php-parkour">PHP Parkour</Link>
            <a href="https://runrobot.sh">RunRobot Cloud</a>
          </nav>
        </div>
      </header>

      <section className="surface feature-card stack-md">
        <span className="eyebrow">First package</span>
        <h1>{bundle.policy.metadata.title}</h1>
        <p className="lede">
          {bundle.policy.metadata.description}
        </p>
        <div className="row">
          <span className="badge">{bundle.policy.runtime.kind}</span>
          <span className="badge">{bundle.robot.robot.key}</span>
          <span className="badge">{bundle.scene.metadata.title}</span>
        </div>
      </section>

      <BrowserPolicyPlayer config={config} />

      <section className="catalog-grid">
        <article className="surface feature-card stack-sm">
          <span className="eyebrow">policy.yaml</span>
          <h2>Runtime contract</h2>
          <p className="text-muted">
            {bundle.policy.runtime.kind} via <code>{bundle.policy.runtime.adapter}</code> with velocity commands and
            ONNX metadata as the observation source of truth.
          </p>
          <p className="text-muted">
            <code>{`packages/${bundle.slug}/policy.yaml`}</code>
          </p>
        </article>

        <article className="surface feature-card stack-sm">
          <span className="eyebrow">robot.yaml</span>
          <h2>Robot contract</h2>
          <p className="text-muted">
            {bundle.robot.metadata.title} uses <code>{bundle.robot.control.conversion}</code> and reads
            <code> {bundle.robot.sensors.orientation}</code> plus <code>{bundle.robot.sensors.angularVelocity}</code>.
          </p>
          <p className="text-muted">
            <code>{`packages/${bundle.slug}/robot.yaml`}</code>
          </p>
        </article>

        <article className="surface feature-card stack-sm">
          <span className="eyebrow">scene.yaml</span>
          <h2>Scene contract</h2>
          <p className="text-muted">
            Classic parkour stays deterministic by keying resets off{" "}
            <code>{bundle.scene.spawn.deterministicSeedInputs.join(", ")}</code>.
          </p>
          <p className="text-muted">
            <code>{`packages/${bundle.slug}/scene.yaml`}</code>
          </p>
        </article>
      </section>

      <section className="surface feature-card stack-sm">
        <span className="eyebrow">Validator</span>
        <h2>Conformance run</h2>
        <p className="text-muted">
          This package is valid only if the robot contract, scene contract, and hosted assets stay aligned.
        </p>
        <pre className="token-secret">
          <code>pnpm validate:php-parkour</code>
        </pre>
      </section>
    </main>
  );
}
