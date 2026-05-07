import { Router } from "express";
import { cacheControl } from "../middleware/cache.middleware";
import { getLatestEpoch } from "../controllers/epochs/getLatestEpoch";

export const epochsRouter = Router();

epochsRouter.get("/latest", cacheControl(60), getLatestEpoch);
