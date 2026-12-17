import { libraryStoreContract } from "./library-contract";
import { createMemoryLibraryStore } from "./library-memory";

libraryStoreContract("memory", async () => ({
  store: createMemoryLibraryStore(),
  newUser: async () => crypto.randomUUID(),
}));
