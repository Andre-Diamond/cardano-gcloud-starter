import { Request, Response, NextFunction } from "express";

export function apiKeyAuth(req: Request, res: Response, next: NextFunction): void {
  const required = process.env.SERVER_API_KEY;
  if (!required) return next(); // dev mode: no key configured → allow all

  const provided = req.headers["x-api-key"];
  if (provided !== required) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  next();
}
