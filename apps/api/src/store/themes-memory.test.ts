import { themeStoreContract } from "./themes-contract";
import { createMemoryThemeStore } from "./themes-memory";

themeStoreContract("memory", async () => ({
  store: createMemoryThemeStore(),
  newUser: async () => crypto.randomUUID(),
}));
