export type SimulatorId = "amazon/php-parkour" | "nvidia/sonic";
export type RobotId = "unitree/g1";
export type AssetPackId = "parkour-v1" | "parkour-splat-v1";
export type SimulationStartup = "ready";
export type SimulationStatus = "starting" | "ready" | "failed";
export type VoteWinner = "left" | "right" | "tie";

export type SimulationCatalog = {
  defaults: {
    simulator: SimulatorId;
    robot: RobotId;
    assets: AssetPackId;
    target: "browser";
    startup: SimulationStartup;
  };
  simulators: Array<{
    id: SimulatorId;
    owner: string;
    name: string;
    title: string;
    description: string;
  }>;
  robots: Array<{
    id: RobotId;
    owner: string;
    name: string;
    title: string;
    description: string;
  }>;
  asset_packs: Array<{
    id: AssetPackId;
    title: string;
    description: string;
    simulators: SimulatorId[];
    startup_modes: SimulationStartup[];
    preview_environment?: string;
  }>;
};

export type CreateSimulationRequest = {
  simulator: SimulatorId;
  robot: RobotId;
  assets: AssetPackId;
  target: "browser";
  startup: SimulationStartup;
};

export type SimulationResource = {
  id: string;
  status: SimulationStatus;
  simulator: SimulatorId;
  robot: RobotId;
  assets: AssetPackId;
  target: "browser";
  browser_url: string | null;
  debug_url: string | null;
  expires_at: string | null;
};

export type LeaderboardEntry = {
  simulator: SimulatorId;
  rating: number;
  wins: number;
  losses: number;
  ties: number;
  votes: number;
};

export type Leaderboard = {
  asset_pack: AssetPackId;
  updated_at: string | null;
  winner: SimulatorId | null;
  entries: LeaderboardEntry[];
};

export type VoteRequest = {
  asset_pack: AssetPackId;
  left: { simulator: SimulatorId; simulation_id: string };
  right: { simulator: SimulatorId; simulation_id: string };
  winner: VoteWinner;
};
