export interface ScanSettingView {
  scanStartTime: string;
  lateAfterTime: string;
  dismissalTime: string | null;
}

export interface KioskAccountRow {
  id: string;
  email: string;
  isActive: boolean;
  createdAt: string;
}
