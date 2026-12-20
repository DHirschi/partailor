/** "Report a problem": a new GitHub issue with the version and device already filled in. */
import { EDITION, SOURCE_URL } from "./mode";

export function issueUrl(o: { commit?: string | undefined; built?: string | undefined; userAgent: string; source?: string }): string {
  const version = [o.commit ? o.commit.slice(0, 7) : "", o.built ? o.built.slice(0, 10) : ""].filter(Boolean).join(" · ") || "unknown";
  const body = [
    "**What happened?**",
    "",
    "",
    "**What did you expect?**",
    "",
    "",
    "**Steps to reproduce**",
    "1. ",
    "",
    "---",
    `Edition: Partailor ${EDITION}`,
    `Version: ${version}`,
    `Device: ${o.userAgent}`,
  ].join("\n");
  const url = new URL(`${(o.source ?? SOURCE_URL).replace(/\/$/, "")}/issues/new`);
  url.searchParams.set("body", body);
  return url.toString();
}

/** The link for this app: the build's commit and time, this browser. */
export function reportUrl(): string {
  return issueUrl({ commit: __APP_BUILD__.commit, built: __APP_BUILD__.built, userAgent: typeof navigator === "undefined" ? "" : navigator.userAgent });
}
