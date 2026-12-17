import { shareStoreContract } from "./shares-contract";
import { createMemoryShareStore } from "./shares-memory";

shareStoreContract("memory", async () => ({
  store: createMemoryShareStore(),
  newUser: async () => crypto.randomUUID(),
  newDiagram: async () => crypto.randomUUID(),
}));
