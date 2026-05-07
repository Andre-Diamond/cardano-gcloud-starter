import { prisma } from "../prisma";
import { fetchCurrentEpoch } from "../koios";

export async function syncEpoch(): Promise<void> {
  const e = await fetchCurrentEpoch();

  await prisma.epochInfo.upsert({
    where: { epochNo: e.epoch_no },
    update: {
      txCount:       e.tx_count,
      blkCount:      e.blk_count,
      lastBlockTime: new Date(e.last_block_time * 1000),
      activeStake:   e.active_stake ? BigInt(e.active_stake) : null,
      syncedAt:      new Date(),
    },
    create: {
      epochNo:        e.epoch_no,
      outSum:         BigInt(e.out_sum),
      fees:           BigInt(e.fees),
      txCount:        e.tx_count,
      blkCount:       e.blk_count,
      startTime:      new Date(e.start_time * 1000),
      endTime:        new Date(e.end_time * 1000),
      firstBlockTime: new Date(e.first_block_time * 1000),
      lastBlockTime:  new Date(e.last_block_time * 1000),
      activeStake:    e.active_stake ? BigInt(e.active_stake) : null,
    },
  });
}
