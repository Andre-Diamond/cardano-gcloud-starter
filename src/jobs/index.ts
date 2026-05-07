import cron from "node-cron";
import { syncTip } from "../services/ingestion/tip.service";
import { syncEpoch } from "../services/ingestion/epoch.service";

export function startAllJobs(): void {
  const tipSchedule   = process.env.TIP_SYNC_SCHEDULE   ?? "* * * * *";
  const epochSchedule = process.env.EPOCH_SYNC_SCHEDULE ?? "*/5 * * * *";

  cron.schedule(tipSchedule, async () => {
    console.log("[tip-sync] starting");
    try {
      await syncTip();
      console.log("[tip-sync] done");
    } catch (err) {
      console.error("[tip-sync] failed", err);
    }
  });

  cron.schedule(epochSchedule, async () => {
    console.log("[epoch-sync] starting");
    try {
      await syncEpoch();
      console.log("[epoch-sync] done");
    } catch (err) {
      console.error("[epoch-sync] failed", err);
    }
  });

  console.log("Cron jobs registered");
}
