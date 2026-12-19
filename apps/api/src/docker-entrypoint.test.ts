import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const script = fileURLToPath(new URL("../../../docker-entrypoint.sh", import.meta.url));
const run = (...args: string[]) =>
  spawnSync("sh", [script, ...args], {
    encoding: "utf8",
    env: { ...process.env, START_PLANTUML: "true" },
  });

describe("docker-entrypoint.sh", () => {
  it("runs the command it is given instead of the server", () => {
    const r = run("echo", "migrated");
    expect(r.status).toBe(0);
    expect(r.stdout).toBe("migrated\n");
  });

  it("passes the exit code of the command through", () => {
    expect(run("sh", "-c", "exit 7").status).toBe(7);
  });
});
