import { describe, expect, it } from "vitest";
import type { Limits } from "./limits";
import { libraryTestApp } from "./test-app";

const SRC = "@startuml\nA -> B\n@enduml";
const limits: Limits = {
  maxDiagrams: 2,
  maxSourceBytes: 60,
  maxRevisionsPerDiagram: 2,
  maxActiveShareLinks: 2,
};

const setup = async () => {
  const { as } = await libraryTestApp(["ada", "bob"], undefined, { limits });
  return { ada: as("ada"), bob: as("bob") };
};
const mk = (c: Awaited<ReturnType<typeof setup>>["ada"], title = "d") =>
  c("POST", "/diagrams", { title, source: SRC });

describe("per-user caps through the routes", () => {
  it("caps diagrams per user and names the limit; other users are unaffected", async () => {
    const { ada, bob } = await setup();
    expect((await mk(ada)).status).toBe(201);
    expect((await mk(ada)).status).toBe(201);
    const res = await mk(ada);
    expect(res.status).toBe(422);
    expect(res.body).toMatchObject({ error: "limit_exceeded", limit: "maxDiagrams", max: 2 });
    expect(res.body.message).toContain("diagrams per user");
    expect((await mk(bob)).status).toBe(201);
  });

  it("caps source size on create and save", async () => {
    const { ada } = await setup();
    const big = `@startuml\n${"A -> B\n".repeat(20)}@enduml`;
    const created = await ada("POST", "/diagrams", { title: "d", source: big });
    expect(created.status).toBe(422);
    expect(created.body).toMatchObject({ limit: "maxSourceBytes", max: 60 });
    const d = await mk(ada);
    const saved = await ada("PUT", `/diagrams/${d.body.id}`, {
      expectedVersion: d.body.version,
      title: "d",
      source: big,
    });
    expect(saved.status).toBe(422);
    expect(saved.body).toMatchObject({ limit: "maxSourceBytes" });
  });

  it("caps revisions per diagram", async () => {
    const { ada, bob } = await setup();
    const d = await mk(ada);
    const save = async (v: number) =>
      ada("PUT", `/diagrams/${d.body.id}`, { expectedVersion: v, title: `t${v}`, source: SRC });
    const revs = (await ada("GET", `/diagrams/${d.body.id}/revisions`)).body.length;
    let version = d.body.version;
    let last = await save(version);
    for (let i = revs; i < limits.maxRevisionsPerDiagram && last.status === 200; i++) {
      version = last.body.version;
      last = await save(version);
    }
    expect(last.status).toBe(422);
    expect(last.body).toMatchObject({ limit: "maxRevisionsPerDiagram", max: 2 });
    const other = await mk(bob);
    expect(
      (
        await bob("PUT", `/diagrams/${other.body.id}`, {
          expectedVersion: other.body.version,
          title: "x",
          source: SRC,
        })
      ).status,
    ).toBe(200);
  });

  it("caps active share links per user across diagrams, and revoking frees a slot", async () => {
    const { ada, bob } = await setup();
    const d1 = await mk(ada);
    const d2 = await mk(ada);
    const s1 = await ada("POST", `/diagrams/${d1.body.id}/shares`);
    expect(s1.status).toBe(201);
    expect((await ada("POST", `/diagrams/${d2.body.id}/shares`)).status).toBe(201);
    const res = await ada("POST", `/diagrams/${d1.body.id}/shares`);
    expect(res.status).toBe(422);
    expect(res.body).toMatchObject({ limit: "maxActiveShareLinks", max: 2 });
    const b = await mk(bob);
    expect((await bob("POST", `/diagrams/${b.body.id}/shares`)).status).toBe(201);
    await ada("DELETE", `/diagrams/${d1.body.id}/shares/${s1.body.token}`);
    expect((await ada("POST", `/diagrams/${d1.body.id}/shares`)).status).toBe(201);
  });
});
