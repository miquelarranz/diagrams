import { templateStoreContract } from "./templates-contract";
import { createMemoryTemplateStore } from "./templates-memory";

templateStoreContract("memory", async () => ({
  store: createMemoryTemplateStore(),
  newUser: async () => crypto.randomUUID(),
}));
