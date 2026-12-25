import "fake-indexeddb/auto";
import { libraryContract } from "@partailor/core/library-contract";
import { defaultProfile } from "@partailor/core";
import { describe, expect, it } from "vitest";
import { BrowserLibrary, deleteLibraryDb } from "./browser";

let n = 0;
libraryContract("IndexedDB", () => BrowserLibrary.open(`test-${++n}`));

describe("BrowserLibrary", () => {
  it("can be deleted while it is open", async () => {
    const a = await BrowserLibrary.open("doomed");
    await a.createPart("Weg", { code: "cube(1);", values: {}, profile: defaultProfile("PLA") });
    await deleteLibraryDb("doomed");
    const b = await BrowserLibrary.open("doomed");
    expect(await b.listParts()).toEqual([]);
    b.close();
  });

  it("keeps the library when the database is opened again", async () => {
    const a = await BrowserLibrary.open("reopen");
    const { id } = await a.createPart("Bleibt", { code: "cube(1);", values: {}, profile: defaultProfile("PLA") });
    a.close();
    const b = await BrowserLibrary.open("reopen");
    expect((await b.getPart(id))!.name).toBe("Bleibt");
    b.close();
  });

  it("adds the stores that came later to a version-1 database and keeps its parts", async () => {
    const open = indexedDB.open("v1", 1);
    open.onupgradeneeded = () => {
      const db = open.result;
      db.createObjectStore("profiles", { keyPath: "id" });
      db.createObjectStore("parts", { keyPath: "id" });
      db.createObjectStore("versions", { keyPath: ["partId", "n"] });
      db.createObjectStore("feedback", { keyPath: "id", autoIncrement: true }).createIndex("partId", "partId");
    };
    const old = await new Promise<IDBDatabase>((resolve, reject) => {
      open.onsuccess = () => resolve(open.result);
      open.onerror = () => reject(open.error);
    });
    old.close();
    const lib = await BrowserLibrary.open("v1");
    const { id } = await lib.createPart("Alt", { code: "cube(1);", values: {}, profile: defaultProfile("PLA") });
    await lib.putPrinter({ name: "Ender 5", volume: [220, 220, 300], speed: "slow" });
    expect((await lib.getPart(id))!.name).toBe("Alt");
    expect((await lib.listPrinters()).map((p) => p.name)).toEqual(["Ender 5"]);
    await lib.putMaterial({ name: "PETG-CF", base: "PETG" });
    expect((await lib.listMaterials()).map((m) => m.name)).toEqual(["PETG-CF"]);
    await lib.addProbeRating("p", { kind: "round", size: [8], fit: "slide", mate: "external", clearance: 0.3, rating: "fits" });
    expect(await lib.probeRatings("p")).toHaveLength(1);
    lib.close();
  });
});
