import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { LimitError } from "../limits";
import { MAX_ZIP_BYTES, TransferError, type TransferService } from "../services/transfer";
import { error, limitError } from "./errors";
import type { AuthEnv } from "./require-auth";

/** Zip export and import. Mounted behind the auth guard: both only touch the signed-in user's data. */
export function transferRoutes(transfer: TransferService) {
  const app = new Hono<AuthEnv>();

  app.get("/export.zip", async (c) => {
    const zip = await transfer.exportZip(c.get("user").id);
    return c.body(zip as Uint8Array<ArrayBuffer>, 200, {
      "content-type": "application/zip",
      "content-disposition": 'attachment; filename="diagrams.zip"',
    });
  });

  app.post(
    "/import",
    // Multipart framing adds a little to the zip itself.
    bodyLimit({
      maxSize: MAX_ZIP_BYTES + 64 * 1024,
      onError: (c) => c.json(error("too_large", "upload is too large"), 413),
    }),
    async (c) => {
      const form = await c.req.parseBody().catch(() => null);
      const file = form?.file;
      if (!(file instanceof File)) {
        return c.json(error("invalid_request", "expected a multipart `file` field"), 422);
      }
      try {
        const result = await transfer.importZip(
          c.get("user").id,
          new Uint8Array(await file.arrayBuffer()),
        );
        return c.json(result);
      } catch (err) {
        if (err instanceof LimitError) return c.json(limitError(err), 422);
        if (err instanceof TransferError) {
          return c.json(error(err.kind, err.message), err.kind === "too_large" ? 413 : 422);
        }
        throw err;
      }
    },
  );

  return app;
}
