import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll } from "vitest";

/** A temp data folder per call, removed after the file's tests. The first user is the owner. */
export function tempData() {
  const dirs: string[] = [];
  afterAll(async () => {
    await Promise.all(dirs.map((d) => rm(d, { recursive: true, force: true })));
  });
  return async () => {
    const root = await mkdtemp(path.join(tmpdir(), "diagrams-fs-"));
    dirs.push(root);
    const ids = ["local"];
    const newUser = async () => ids.shift() ?? crypto.randomUUID();
    return { root, owner: "local", newUser };
  };
}
