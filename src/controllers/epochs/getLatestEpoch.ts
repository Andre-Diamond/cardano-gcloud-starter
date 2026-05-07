import { Request, Response } from "express";
import { prisma } from "../../services/prisma";

export async function getLatestEpoch(_req: Request, res: Response): Promise<void> {
  try {
    const epoch = await prisma.epochInfo.findFirst({
      orderBy: { epochNo: "desc" },
    });
    if (!epoch) {
      res.status(404).json({ error: "No epoch data yet" });
      return;
    }
    res.json(epoch);
  } catch (err) {
    res.status(500).json({ error: "Internal server error" });
  }
}
