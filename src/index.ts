import "dotenv/config";
import express from "express";
import helmet from "helmet";
import cors from "cors";
import compression from "compression";
import { tipRouter } from "./routes/tip.route";
import { epochsRouter } from "./routes/epochs.route";
import { startAllJobs } from "./jobs";

const app = express();

// GCP Cloud Run sits behind a proxy
app.set("trust proxy", 1);

app.use(helmet());
app.use(cors());
app.use(compression());
app.use(express.json());

app.get("/health", (_req, res) => res.json({ status: "ok" }));

app.use("/tip",    tipRouter);
app.use("/epochs", epochsRouter);

app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error(err);
  res.status(500).json({ error: "Internal server error" });
});

if (process.env.DISABLE_CRON_IN_API !== "true") {
  startAllJobs();
}

const port = Number(process.env.PORT ?? 3000);
app.listen(port, () => console.log(`API listening on port ${port}`));
