import { describe, expect, it } from "vitest";
import { mcpUrl } from "./McpSection";

describe("mcpUrl", () => {
  it("points next to the app, also in a sub-folder", () => {
    expect(mcpUrl({ protocol: "http:", host: "zima.local:8080", hostname: "zima.local", pathname: "/" })).toEqual({ url: "http://zima.local:8080/mcp", ingress: false });
    expect(mcpUrl({ protocol: "https:", host: "nas.example.com", hostname: "nas.example.com", pathname: "/partailor/index.html" })).toEqual({
      url: "https://nas.example.com/partailor/mcp",
      ingress: false,
    });
  });

  it("uses the add-on's port behind Home Assistant's sidebar", () => {
    expect(mcpUrl({ protocol: "http:", host: "homeassistant.local:8123", hostname: "homeassistant.local", pathname: "/api/hassio_ingress/abc123/" })).toEqual({
      url: "http://homeassistant.local:8080/mcp",
      ingress: true,
    });
  });
});
