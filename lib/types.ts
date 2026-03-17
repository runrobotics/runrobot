export type SimulatorId = "amazon/php-parkour" | "nvidia/sonic";
export type RobotId = "unitree/g1";
export type AssetPackId = "parkour-v1" | "parkour-splat-v1";
export type SimulationStartup = "ready";
export type SimulationStatus = "starting" | "ready" | "failed";
export type VoteWinner = "left" | "right" | "tie";
export type MatchupSide = "left" | "right";
export type MatchupControlAction =
  | "reset"
  | "forward-press"
  | "forward-release"
  | "backward-press"
  | "backward-release"
  | "left-press"
  | "left-release"
  | "right-press"
  | "right-release"
  | "stop";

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

export type CreateMatchupRequest = {
  asset_pack: AssetPackId;
  robot: RobotId;
  startup: SimulationStartup;
};

export type MatchupParticipant = {
  side: MatchupSide;
  simulator: SimulatorId;
  simulation_id: string;
  browser_url: string | null;
  supported_actions: MatchupControlAction[];
};

export type MatchupResource = {
  id: string;
  status: SimulationStatus;
  asset_pack: AssetPackId;
  robot: RobotId;
  startup: SimulationStartup;
  vote_unlock_at: string | null;
  expires_at: string | null;
  left: MatchupParticipant;
  right: MatchupParticipant;
};

export type CreateMatchupControlRequest = {
  side: MatchupSide;
  action: MatchupControlAction;
};

export type MatchupControlDispatch = {
  side: MatchupSide;
  transport: "browser-postmessage" | "api";
  payload: Record<string, unknown>;
};

export type MatchupControlResponse = {
  ok: true;
  dispatches: MatchupControlDispatch[];
};

export type LeaderboardEntry = {
  simulator: SimulatorId;
  rating: number;
  wins: number;
  losses: number;
  ties: number;
  votes: number;
  counted_votes: number;
  confidence_low: number | null;
  confidence_high: number | null;
  provisional: boolean;
};

export type Leaderboard = {
  asset_pack: AssetPackId;
  updated_at: string | null;
  winner: SimulatorId | null;
  methodology_version: string;
  entries: LeaderboardEntry[];
};

export type VoteRequest = {
  asset_pack: AssetPackId;
  left: { simulator: SimulatorId; simulation_id: string };
  right: { simulator: SimulatorId; simulation_id: string };
  winner: VoteWinner;
};
