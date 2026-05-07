export interface KoiosTip {
  hash:       string;
  epoch_no:   number;
  abs_slot:   number;
  epoch_slot: number;
  block_no:   number;
  block_time: number;
}

export interface KoiosEpochInfo {
  epoch_no:         number;
  out_sum:          string; // Koios returns large numbers as strings
  fees:             string;
  tx_count:         number;
  blk_count:        number;
  start_time:       number; // Unix timestamp
  end_time:         number;
  first_block_time: number;
  last_block_time:  number;
  active_stake:     string | null;
}
