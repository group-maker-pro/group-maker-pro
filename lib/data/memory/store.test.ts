import { runStoreContract } from "../contract";
import { createMemoryStore } from "./store";

runStoreContract("memory", async () => ({ store: createMemoryStore() }));
