import { Router } from "express";
import { cacheControl } from "../middleware/cache.middleware";
import { getTip } from "../controllers/tip/getTip";

export const tipRouter = Router();

tipRouter.get("/", cacheControl(30), getTip);
