export interface LiveScan {
  id: string;
  direction: "in" | "out";
  alreadyRecorded: boolean;
  firstName: string;
  time: string;
  visibleForMs: number;
}

export interface LiveScanResponse {
  scan: LiveScan | null;
  history: LiveScan[];
  slideSeconds?: number;
  nextReport?: string;
  reportActive?: boolean;
  slides?: string[];
  paused: boolean;
  showHistory: boolean;
}
