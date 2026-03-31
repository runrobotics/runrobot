i# runrobot

Open-source tooling for packaging robot policies and collecting robot data in a standard, production-ready format.

A policy is a trained, packaged, and published software program.

With runrobot, the same policy package should run:

- in the browser
- in simulation
- on a robot
- on RunRobot Cloud (for collecting data)
- on an on-prem deployment of RunRobot Cloud (for collecting data)

If a policy runs on the RunRobot platform, the same packaged policy can also collect human preference data through arena-style evaluation.

Human preference and other data collection for policies is supported on the cloud platform and on-prem platform today.

## Highlights

- Package a policy with a small, explicit surface: `policy.yaml`, `robot.yaml`, `scene.yaml`, and a validator.
- Standardize the deploy contract, not the training stack.
- Run the same packaged policy in the browser, in headless simulation, and on the robot.
- Validate package conformance before publishing to a shared platform.
- Collect human preference data on the exact packaged policy when it runs on RunRobot Cloud or an on-prem deployment of RunRobot Cloud.
- Deploy on your own infrastructure or on the RunRobot platform.

## Why are we building this?

It is too hard to ship robot policies.

Training stacks vary.
Export formats vary.
Runtime assumptions vary.
Robot control semantics vary.
Scene assumptions vary.

Observation order is often hidden in code.
Joint ordering is often hidden in adapters.
Reset behavior is often hidden in launch scripts.
Control conversion is often hidden in robot-specific wrappers.

A browser demo is one system.
Headless evaluation is another system.
Hardware deployment is another system.
They drift apart.

Preference data is hard to trust when it is not attached to the exact packaged policy that a human saw.

Most robotics teams still integrate one policy at a time.
That does not scale.

runrobot is meant to fix that boundary.
You should add runtimes rarely.
You should add policies constantly.

## How it works

The intended package layout is simple:

```text
my-policy/
  policy.yaml
  robot.yaml
  scene.yaml
  validator.py
```

`policy.yaml` defines the runtime contract for the policy:

- runtime kind and version
- model locations
- optional auxiliary models
- observation term order, history, scaling, and clipping
- action decoding
- command schema
- latency and warmup expectations
- reset expectations

`robot.yaml` defines the robot contract:

- MuJoCo model and assets
- actuator semantics
- joint ordering
- sensors
- body names
- default pose
- camera mounts
- control conversion rules such as `joint_position_pd` or `direct_torque`

`scene.yaml` defines the scene contract:

- MuJoCo XML path
- asset bundle
- randomization knobs
- spawn and reset rules
- deterministic seed inputs

The validator checks that the package is conformant before it reaches shared evaluation or deployment surfaces.

The target workflow is:

1. Train a policy with any stack you want.
2. Export into the runrobot package contract.
3. Validate the package locally.
4. Run the package in the browser.
5. Publish the package to RunRobot Cloud or an on-prem deployment of RunRobot Cloud.
6. Collect human preference data on that exact packaged policy if it runs on the platform.

## Example manifests

`policy.yaml`

```yaml
version: "1"
name: g1-walk
runtime:
  kind: browser.mujoco.onnx
  version: "1"
models:
  policy: ./artifacts/policy.onnx
command:
  type: velocity
```

`robot.yaml`

```yaml
version: "1"
name: unitree-g1
mujoco:
  model: ./robots/g1.xml
control:
  mode: joint_position_pd
```

`scene.yaml`

```yaml
version: "1"
name: flat-ground
mujoco:
  xml: ./scenes/flat.xml
```

## Boundary

`runrobot` is the open-source package and runtime layer.

The long-term open-source boundary includes:

- the package contract
- local validation
- reference browser and simulation runtimes
- client-side and self-hostable integration surfaces
- the path from local package to hosted preference collection on the RunRobot platform

`runrobot-cloud` is the canonical hosted production system.
It owns:

- hosted dashboards
- hosted APIs
- session serving
- arena orchestration
- production preference data storage
- vote filtering and ranking
- anti-abuse and anti-cheat systems
- private backend infrastructure

This repo does not include:

- the private hosted control plane
- production vote storage
- production ranking systems
- anti-abuse systems
- private backend infrastructure

Human preference data collection is only supported when a packaged policy is running on RunRobot Cloud or an on-prem deployment of RunRobot Cloud (for on-prem robot data collection only)
Preference collection for policies runs only on the cloud deployed policies for purposes of the robot policy leaderboard.

## Development

Install:

```bash
pnpm install
```

Run locally:

```bash
pnpm dev --port 3200
```

Build:

```bash
pnpm build
```

## First contributor

<img src="./public/chase-brignac.png" width="144" alt="Chase Brignac" />

Chase Brignac


