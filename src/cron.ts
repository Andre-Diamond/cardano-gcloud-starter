import "dotenv/config";
import { startAllJobs } from "./jobs";

startAllJobs();
console.log("Cron service running");
