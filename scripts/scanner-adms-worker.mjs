import { setTimeout } from "node:timers/promises";

const secret = process.env.ADVISOR_LINE_DIGEST_SECRET;
if (!secret) {
  console.error("[ZKTeco ADMS] Configure ADVISOR_LINE_DIGEST_SECRET for the scanner queue worker");
  process.exit(1);
}

while (true) {
  try {
    const response = await fetch("http://app:3000/api/internal/zkteco-adms/queue", {
      method: "POST",
      headers: { Authorization: `Bearer ${secret}` },
      signal: AbortSignal.timeout(60_000),
      redirect: "error",
    });
    const result = await response.json().catch(() => null);
    if (!response.ok) {
      console.error(`[ZKTeco ADMS] Queue worker HTTP ${response.status}`);
      await setTimeout(2_000);
    } else if (result?.processed > 0) {
      console.info(`[ZKTeco ADMS] Processed ${result.processed} queued batches; ${result.pending} pending`);
      await setTimeout(250);
    } else {
      await setTimeout(500);
    }
  } catch {
    console.error("[ZKTeco ADMS] Queue worker could not reach the app");
    await setTimeout(2_000);
  }
}
