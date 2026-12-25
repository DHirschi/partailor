import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { mcpState, setMcp, type McpState } from "../system/api";

/** Address of the MCP endpoint as an assistant on another computer reaches it. */
export function mcpUrl(loc: Pick<Location, "protocol" | "host" | "hostname" | "pathname">): { url: string; ingress: boolean } {
  // Through Home Assistant's sidebar the page sits under Home Assistant's address; assistants need the add-on's port.
  if (/\/api\/hassio_ingress\//.test(loc.pathname)) return { url: `http://${loc.hostname}:8080/mcp`, ingress: true };
  const base = loc.pathname.replace(/[^/]*$/, "");
  return { url: `${loc.protocol}//${loc.host}${base}mcp`, ingress: false };
}

/** Text fields to copy from; select all on focus, since the clipboard API needs HTTPS. */
function CopyField({ label, value, rows = 1, testid }: { label: string; value: string; rows?: number; testid: string }) {
  return (
    <label className="mcp-field">
      <span className="small">{label}</span>
      <textarea readOnly rows={rows} value={value} onFocus={(e) => e.currentTarget.select()} data-testid={testid} spellCheck={false} />
    </label>
  );
}

/** Partailor Server: the MCP server for AI assistants (Claude Code, Claude Desktop, Cursor), off by default. */
export function McpSection() {
  const { t } = useTranslation();
  const [state, setState] = useState<McpState>();
  const [error, setError] = useState(false);
  useEffect(() => {
    mcpState().then(setState, () => setError(true));
  }, []);
  const change = (c: { enabled?: boolean; regenerate?: boolean; library?: boolean }) =>
    setMcp(c).then(
      (s) => {
        setState(s);
        setError(false);
      },
      () => setError(true),
    );
  if (!state && !error) return null;
  const { url, ingress } = mcpUrl(window.location);
  const token = state?.token ?? "";
  const claudeCode = `claude mcp add --transport http partailor ${url} --header "Authorization: Bearer ${token}"`;
  const desktop = JSON.stringify(
    { mcpServers: { partailor: { command: "npx", args: ["-y", "mcp-remote", url, ...(url.startsWith("http:") ? ["--allow-http"] : []), "--header", `Authorization: Bearer ${token}`] } } },
    null,
    2,
  );
  const cursor = JSON.stringify({ mcpServers: { partailor: { url, headers: { Authorization: `Bearer ${token}` } } } }, null, 2);
  return (
    <section id="settings-mcp" data-testid="mcp">
      <h3>{t("mcp.title")}</h3>
      <p className="small muted">{t("mcp.intro")}</p>
      <label className="choice">
        <input type="checkbox" checked={!!state?.enabled} disabled={!state} onChange={(e) => void change({ enabled: e.target.checked })} data-testid="mcp-enabled" />
        {t("mcp.enable")}
      </label>
      {error && <p className="small error">{t("mcp.error")}</p>}
      {state?.enabled && (
        <div className="mcp-setup" data-testid="mcp-setup">
          <label className="choice">
            <input type="checkbox" checked={!!state.library} onChange={(e) => void change({ library: e.target.checked })} data-testid="mcp-library" />
            {t("mcp.library")}
          </label>
          <p className="small muted">{t("mcp.libraryHint")}</p>
          {ingress && <p className="small">{t("mcp.ingress")}</p>}
          <CopyField label={t("mcp.url")} value={url} testid="mcp-url" />
          <CopyField label={t("mcp.token")} value={token} testid="mcp-token" />
          <CopyField label={t("mcp.claudeCode")} value={claudeCode} rows={3} testid="mcp-claude-code" />
          <details>
            <summary className="small">{t("mcp.otherApps")}</summary>
            <CopyField label={t("mcp.claudeDesktop")} value={desktop} rows={8} testid="mcp-claude-desktop" />
            <CopyField label={t("mcp.cursor")} value={cursor} rows={6} testid="mcp-cursor" />
          </details>
          <p className="small muted">{t("mcp.tokenHint")}</p>
          <button className="link" onClick={() => void change({ regenerate: true })} data-testid="mcp-regenerate">{t("mcp.regenerate")}</button>
        </div>
      )}
    </section>
  );
}
