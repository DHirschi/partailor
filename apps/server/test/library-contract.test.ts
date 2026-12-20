import { libraryContract } from "@partailor/core/library-contract";
import { afterAll } from "vitest";
import { asLibraryStore, Store } from "../src/library/store.js";

const open: Store[] = [];
afterAll(() => open.forEach((s) => s.close()));

libraryContract("SQLite", async () => {
  const store = new Store(":memory:");
  open.push(store);
  return asLibraryStore(store);
});
