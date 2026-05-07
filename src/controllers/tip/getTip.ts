import { Request, Response } from "express";
import { prisma } from "../../services/prisma";

export async function getTip(_req: Request, res: Response): Promise<void> {
  try {
    const tip = await prisma.blockTip.findFirst({
      orderBy: { blockNo: "desc" },
    });
    if (!tip) {
      res.status(404).json({ error: "No tip data yet" });
      return;
    }
    res.json(tip);
  } catch (err) {
    res.status(500).json({ error: "Internal server error" });
  }
}
