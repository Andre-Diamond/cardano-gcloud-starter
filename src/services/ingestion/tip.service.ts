import { prisma } from "../prisma";
import { fetchTip } from "../koios";

export async function syncTip(): Promise<void> {
  const tip = await fetchTip();

  await prisma.blockTip.upsert({
    where: { hash: tip.hash },
    update: { syncedAt: new Date() },
    create: {
      hash:      tip.hash,
      epochNo:   tip.epoch_no,
      absSlot:   tip.abs_slot,
      epochSlot: tip.epoch_slot,
      blockNo:   tip.block_no,
      blockTime: tip.block_time,
    },
  });
}
