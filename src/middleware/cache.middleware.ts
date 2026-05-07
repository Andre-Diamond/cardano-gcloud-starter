import { Request, Response, NextFunction } from "express";

export function cacheControl(maxAge: number) {
  return (_req: Request, res: Response, next: NextFunction) => {
    res.on("finish", () => {
      if (res.statusCode >= 200 && res.statusCode < 300) {
        res.setHeader("Cache-Control", `public, max-age=${maxAge}`);
      } else {
        res.setHeader("Cache-Control", "no-store");
      }
    });
    next();
  };
}
