import { z } from "zod";

/** `mode` is "local" for the single-user filesystem setup (no accounts, no share links). */
export const healthSchema = z.object({
  status: z.literal("ok"),
  mode: z.enum(["local", "hosted"]).optional(),
});
export type Health = z.infer<typeof healthSchema>;
