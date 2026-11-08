import { MINUTE, blockTypes } from "@schedule/agenda";
import { z } from "zod";
import { applyPatch } from "../services/agenda";
import { adminProcedure, router } from "../trpc";

const LONGEST_BLOCK = 14 * 24 * 60 * MINUTE;

const id = z.string().regex(/^[\w-]{8,64}$/);
const instant = z
  .number()
  .int()
  .refine((value) => value % MINUTE === 0);

const block = z
  .object({
    id,
    start: instant,
    end: instant,
    type: z.enum(blockTypes).nullable(),
  })
  .refine(
    (value) => value.end > value.start && value.end - value.start <= LONGEST_BLOCK,
  );

/**
 * Every change to the agenda is one patch, from a gesture or a command, and undoing
 * is the patch that goes the other way. The admin works out the patch with the rules
 * in @schedule/agenda, and this API keeps the one rule that protects the data: busy
 * blocks never overlap.
 */
export const agendaRouter = router({
  change: adminProcedure
    .input(
      z.object({
        puts: z.array(block).max(500),
        removes: z.array(id).max(500),
      }),
    )
    .mutation(({ ctx, input }) => applyPatch(ctx.env.DB, input)),
});
