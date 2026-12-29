import { describe, expect, it } from "vitest";
import { analyticsToken, beaconTag, contentSecurityPolicy, headersFile, pageTitle, previewTags, securityTxt, siteUrl } from "./online";

describe("Partailor Online security headers", () => {
  it("allows only the page itself and the AI providers", () => {
    const csp = contentSecurityPolicy(false);
    expect(csp).toContain("script-src 'self' 'wasm-unsafe-eval';");
    expect(csp).not.toContain(" 'unsafe-eval'");
    expect(csp).not.toContain("cloudflareinsights");
    expect(csp).toContain("connect-src 'self' https://api.anthropic.com https://api.openai.com https://openrouter.ai;");
    expect(csp).toContain("frame-ancestors 'none'");
  });

  it("adds the analytics hosts only when analytics is on", () => {
    const csp = contentSecurityPolicy(true);
    expect(csp).toContain("script-src 'self' 'wasm-unsafe-eval' https://static.cloudflareinsights.com;");
    expect(csp).toMatch(/connect-src [^;]*https:\/\/cloudflareinsights\.com/);
    expect(headersFile(true)).toContain(csp);
  });

  it("accepts only a real site token", () => {
    expect(analyticsToken(undefined)).toBeUndefined();
    expect(analyticsToken("  ")).toBeUndefined();
    expect(analyticsToken("0123456789abcdef0123456789ABCDEF")).toBe("0123456789abcdef0123456789ABCDEF");
    expect(() => analyticsToken("x'><script>")).toThrow();
    expect(beaconTag("0123456789abcdef0123456789abcdef")).toContain(`data-cf-beacon='{"token":"0123456789abcdef0123456789abcdef","spa":false}'`);
  });
});

describe("link preview", () => {
  it("accepts only a plain https site address", () => {
    expect(siteUrl("https://partailor.example.workers.dev")).toBe("https://partailor.example.workers.dev/");
    expect(siteUrl(" https://a.example/app/ ")).toBe("https://a.example/app/");
    expect(siteUrl("http://a.example")).toBeUndefined();
    expect(siteUrl("https://a.example/?x=1")).toBeUndefined();
    expect(siteUrl("javascript:alert(1)")).toBeUndefined();
    expect(siteUrl("")).toBeUndefined();
    expect(siteUrl(undefined)).toBeUndefined();
  });

  it("adds Open Graph tags only with a site address", () => {
    expect(previewTags("Partailor Online", undefined)).not.toContain("og:");
    expect(previewTags("Partailor Online", undefined)).toContain('name="description"');
    const tags = previewTags("Partailor Online", "https://a.example/app/");
    expect(tags).toContain('<meta property="og:image" content="https://a.example/app/og.png" />');
    expect(tags).toContain('<meta name="twitter:card" content="summary_large_image" />');
  });

  it("says in both languages what the site is for", () => {
    expect(pageTitle("Partailor Online", true)).toBe("Partailor Online – 3D-printed parts that fit");
    expect(pageTitle("Partailor Server", false)).toBe("Partailor Server");
    const tags = previewTags("Partailor Online", undefined);
    expect(tags).toContain("3D-Druck");
    expect(/name="description" content="([^"]+)"/.exec(tags)![1]!.length).toBeLessThanOrEqual(180);
  });

  it("escapes attribute values", () => {
    expect(previewTags('A "B" <C>', "https://a.example/")).toContain('content="A &quot;B&quot; &lt;C>"');
  });
});

describe("security.txt", () => {
  it("points to private vulnerability reporting and expires in a year", () => {
    const txt = securityTxt("https://github.com/dhirschi/partailor/", "https://partailor.example.workers.dev", new Date("2026-12-13T10:00:00.123Z"));
    expect(txt).toContain("Contact: https://github.com/dhirschi/partailor/security/advisories/new\n");
    expect(txt).toContain("Expires: 2027-12-13T10:00:00Z\n");
    expect(txt).toContain("Canonical: https://partailor.example.workers.dev/.well-known/security.txt\n");
    expect(securityTxt("https://github.com/x/y", undefined)).not.toContain("Canonical");
  });
});
