import axios from "axios";
import type { KoiosTip, KoiosEpochInfo } from "../types/koios.types";

const koios = axios.create({
  baseURL: process.env.KOIOS_BASE_URL ?? "https://api.koios.rest/api/v1",
  timeout: 30_000,
  headers: {
    "Content-Type": "application/json",
    ...(process.env.KOIOS_API_KEY
      ? { Authorization: `Bearer ${process.env.KOIOS_API_KEY}` }
      : {}),
  },
});

export async function fetchTip(): Promise<KoiosTip> {
  const { data } = await koios.get<KoiosTip[]>("/tip");
  return data[0];
}

export async function fetchCurrentEpoch(): Promise<KoiosEpochInfo> {
  const { data } = await koios.get<KoiosEpochInfo[]>("/epoch_info", {
    params: { _include_next_epoch: false },
  });
  return data[0];
}
