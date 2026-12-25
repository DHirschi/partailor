import { downloadBlob } from "../download";
import { library, type RestoreResult } from "./api";
import { loadPrinters } from "../printers";
import { loadMaterials } from "../materials";
import { loadScadLibs } from "../scadLibs";
import { loadCosts } from "../costs";
import { noteBackedUp } from "./reminder";
import i18n from "../i18n";
import { toast } from "../toast";

/** Downloads the whole library as a backup file, built in the browser (browser-only library). */
export async function downloadLibraryBackup() {
  const backup = await library.exportBackup();
  downloadBlob(new Blob([JSON.stringify(backup)], { type: "application/json" }), `partailor-backup-${backup.exportedAt.slice(0, 10)}.json`);
  noteBackedUp();
  toast(i18n.t("toast.backup"));
}

/** Adds a backup file to the library (never overwrites); reloads the printers, materials, libraries and costs it may have added. */
export async function restoreLibraryFile(file: File): Promise<RestoreResult> {
  let data: unknown;
  try {
    data = JSON.parse(await file.text());
  } catch {
    throw new Error(i18n.t("backup.notJson"));
  }
  const result = await library.restoreBackup(data);
  void loadPrinters();
  void loadMaterials();
  void loadScadLibs();
  void loadCosts();
  return result;
}
