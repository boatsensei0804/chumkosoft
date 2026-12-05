export interface LiveScan {
  id: string;
  direction: "in" | "out";
  alreadyRecorded: boolean;
  firstName: string;
  time: string;
  visibleForMs: number;
}

export interface LiveScanCursor {
  at: string;
  id?: string;
}

export interface LiveReportRoom {
  id: string;
  code: string;
  total: number;
  present: number;
  left: number;
}

export interface LiveScanResponse {
  updates?: { cursor: LiveScanCursor; scans: LiveScan[]; showName: boolean; showTime: boolean };
  scan: LiveScan | null;
  history: LiveScan[];
  slideSeconds?: number;
  nextReport?: string;
  reportActive?: boolean;
  slides?: string[];
  paused: boolean;
  showHistory: boolean;
}
