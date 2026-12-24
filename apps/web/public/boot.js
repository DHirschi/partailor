/*
 * Runs before the app, as a plain script that even old browsers can read (no modules, no modern syntax).
 *  1. Checks that the browser has what Partailor needs and otherwise explains which versions work.
 *  2. Shows a rescue page instead of a white one when the app fails: before it has started (a script that does not
 *     load or parse) or later (the app's error boundary calls window.partailorShowError).
 * The page offers: reload, download a backup (Partailor Online: read straight from the browser's database, without
 * the app), report the problem with the error text, and start on the overview (puts the last opened part aside).
 * Texts in English and German, picked by the browser language. Configuration comes from <meta name="partailor-boot">.
 */
(function () {
  "use strict";

  var cfg = {};
  try {
    cfg = JSON.parse(document.querySelector('meta[name="partailor-boot"]').getAttribute("content")) || {};
  } catch (e) {}
  var prefix = cfg.static ? "partailor-online." : "partailor.";
  var lang = navigator.language || "";
  try {
    lang = localStorage.getItem(prefix + "lang") || lang;
  } catch (e) {}
  var de = /^de\b/i.test(lang);
  var T = de
    ? {
        oldTitle: "Dieser Browser ist zu alt für Partailor",
        oldText: "Partailor braucht einen aktuellen Browser: Safari ab 16.4 (auch auf iPhone und iPad, also iOS/iPadOS 16.4), Chrome oder Edge ab 98, Firefox ab 114. Bitte aktualisiere den Browser oder das Gerät und öffne die Seite dann erneut.",
        oldMissing: "Es fehlt: ",
        glTitle: "3D-Grafik ist nicht verfügbar",
        glText: "Partailor zeigt Teile mit WebGL. Der Browser hat es ausgeschaltet oder die Grafikkarte wird nicht unterstützt. Prüfe die Einstellungen zur Hardware-Beschleunigung oder versuch einen anderen Browser.",
        errTitle: "Partailor ist auf einen Fehler gestoßen",
        errText: "Deine Teile sind nicht verloren. Lade die Seite neu. Klappt es dann immer noch nicht, lade zur Sicherheit eine Sicherung herunter und melde das Problem.",
        reload: "Neu laden",
        backup: "Sicherung herunterladen",
        report: "Problem melden",
        overview: "Auf Übersicht starten",
        overviewHint: "Öffnet Partailor ohne das zuletzt geöffnete Teil. Es wird nichts gelöscht.",
        backupFailed: "Sicherung nicht möglich: ",
        details: "Fehlertext",
      }
    : {
        oldTitle: "This browser is too old for Partailor",
        oldText: "Partailor needs a current browser: Safari 16.4 or later (also on iPhone and iPad, so iOS/iPadOS 16.4), Chrome or Edge 98 or later, Firefox 114 or later. Please update the browser or the device, then open the page again.",
        oldMissing: "Missing: ",
        glTitle: "3D graphics are not available",
        glText: "Partailor shows parts with WebGL. The browser has it switched off or does not support this graphics card. Check the hardware acceleration setting or try another browser.",
        errTitle: "Partailor ran into an error",
        errText: "Your parts are not lost. Reload the page. If it still does not work, download a backup to be safe and report the problem.",
        reload: "Reload",
        backup: "Download backup",
        report: "Report a problem",
        overview: "Start on the overview",
        overviewHint: "Opens Partailor without the part opened last. Nothing is deleted.",
        backupFailed: "Backup not possible: ",
        details: "Error text",
      };

  // What the app reopens on start; "Start on the overview" puts these aside under <prefix>rescued.
  var LAST_OPEN = ["part", "pane", "code.v2", "values", "chat", "plate"];

  function moduleWorkers() {
    var ok = false;
    try {
      new Worker("blob://", {
        get type() {
          ok = true;
          return "module";
        },
      });
    } catch (e) {}
    return ok;
  }

  function missingFeatures() {
    var out = [];
    if (!("noModule" in document.createElement("script"))) out.push("JavaScript modules");
    if (typeof WebAssembly !== "object") out.push("WebAssembly");
    if (typeof indexedDB === "undefined") out.push("IndexedDB");
    if (typeof structuredClone !== "function") out.push("structuredClone");
    if (typeof HTMLDialogElement !== "function") out.push("<dialog>");
    if (!Array.prototype.findLast) out.push("Array.findLast");
    if (typeof Worker !== "function" || !moduleWorkers()) out.push("module workers");
    return out;
  }

  function webgl() {
    try {
      var c = document.createElement("canvas");
      return !!(c.getContext("webgl2") || c.getContext("webgl"));
    } catch (e) {
      return false;
    }
  }

  function el(tag, attrs, children) {
    var n = document.createElement(tag);
    for (var k in attrs) {
      if (k === "onclick") n.onclick = attrs[k];
      else n.setAttribute(k, attrs[k]);
    }
    for (var i = 0; i < (children || []).length; i++) {
      var c = children[i];
      if (c) n.appendChild(typeof c === "string" ? document.createTextNode(c) : c);
    }
    return n;
  }

  var shown = false;
  function show(kind, title, text, actions, extra) {
    if (shown) return;
    shown = true;
    var box = el("main", { class: "boot-page", "data-testid": "boot-" + kind, role: "alert" }, [
      el("img", { src: "favicon.svg", alt: "", width: "40", height: "40" }),
      el("h1", {}, [title]),
      el("p", {}, [text]),
    ]);
    for (var i = 0; i < (extra || []).length; i++) box.appendChild(extra[i]);
    if (actions.length) box.appendChild(el("div", { class: "boot-actions" }, actions));
    // This script runs in <head>: the browser check fires before the page body exists.
    var place = function () {
      var root = document.getElementById("root");
      if (root) root.style.display = "none";
      document.body.appendChild(box);
    };
    if (document.body) place();
    else document.addEventListener("DOMContentLoaded", place);
  }

  // --- Backup without the app ---------------------------------------------------------------------------------

  function download(blob, name) {
    var a = el("a", { href: URL.createObjectURL(blob), download: name });
    document.body.appendChild(a);
    a.click();
    setTimeout(function () {
      URL.revokeObjectURL(a.href);
      a.remove();
    }, 1000);
  }

  function getAll(db, name) {
    return new Promise(function (resolve, reject) {
      if (!db.objectStoreNames.contains(name)) return resolve([]);
      var r = db.transaction(name, "readonly").objectStore(name).getAll();
      r.onsuccess = function () {
        resolve(r.result || []);
      };
      r.onerror = function () {
        reject(r.error);
      };
    });
  }

  /** The same file as ⚙︎ → Download backup in Partailor Online, read straight from IndexedDB. */
  function browserBackup() {
    return new Promise(function (resolve, reject) {
      var open = indexedDB.open("partailor-library");
      open.onerror = function () {
        reject(open.error);
      };
      open.onsuccess = function () {
        var db = open.result;
        Promise.all(["profiles", "printers", "parts", "versions", "feedback"].map(function (s) {
          return getAll(db, s);
        })).then(function (r) {
          db.close();
          var versions = r[3];
          var feedback = r[4];
          var parts = r[2].slice().sort(function (a, b) {
            return a.createdAt === b.createdAt ? (a.seq || 0) - (b.seq || 0) : a.createdAt < b.createdAt ? -1 : 1;
          });
          resolve({
            format: "partailor-backup",
            version: 1,
            exportedAt: new Date().toISOString(),
            profiles: r[0],
            printers: r[1],
            parts: parts.map(function (p) {
              return {
                id: p.id,
                name: p.name,
                tags: p.tags || [],
                createdAt: p.createdAt,
                updatedAt: p.updatedAt,
                versions: versions
                  .filter(function (v) {
                    return v.partId === p.id;
                  })
                  .sort(function (a, b) {
                    return a.n - b.n;
                  })
                  .map(function (v) {
                    return {
                      n: v.n,
                      code: v.code,
                      values: v.values,
                      profile: v.profile,
                      chat: v.chat,
                      thumbnail: v.thumbnail,
                      note: v.note,
                      createdAt: v.createdAt,
                      feedback: feedback
                        .filter(function (f) {
                          return f.partId === p.id && f.version === v.n;
                        })
                        .map(function (f) {
                          return { rating: f.rating, mate: f.mate, fit: f.fit, severity: f.severity, note: f.note, createdAt: f.createdAt };
                        }),
                    };
                  }),
              };
            }),
          });
        }, reject);
      };
    });
  }

  function backupButton(status) {
    if (!cfg.static) return el("a", { class: "button", href: "api/backup", download: "" }, [T.backup]);
    return el("button", {
      onclick: function () {
        browserBackup().then(
          function (b) {
            download(new Blob([JSON.stringify(b)], { type: "application/json" }), "partailor-backup-" + b.exportedAt.slice(0, 10) + ".json");
          },
          function (e) {
            status.textContent = T.backupFailed + (e && e.message ? e.message : String(e));
          },
        );
      },
    }, [T.backup]);
  }

  function reportUrl(detail) {
    var body = [
      "**What happened?**",
      "",
      "",
      "---",
      "Edition: " + (cfg.static ? "Partailor Online" : "Partailor Server"),
      "Version: " + ((cfg.commit || "").slice(0, 7) || "unknown") + (cfg.built ? " · " + cfg.built.slice(0, 10) : ""),
      "Device: " + navigator.userAgent,
      "",
      "```",
      String(detail).slice(0, 3000),
      "```",
    ].join("\n");
    return (cfg.source || "https://github.com/dhirschi/partailor").replace(/\/$/, "") + "/issues/new?body=" + encodeURIComponent(body);
  }

  function startOnOverview() {
    try {
      var rescued = {};
      for (var i = 0; i < LAST_OPEN.length; i++) {
        var key = prefix + LAST_OPEN[i];
        var value = localStorage.getItem(key);
        if (value !== null) {
          rescued[LAST_OPEN[i]] = value;
          localStorage.removeItem(key);
        }
        // The tab's own copy too, or the same part would come back (what it held is the one put aside).
        var own = sessionStorage.getItem(key);
        if (own !== null) {
          rescued[LAST_OPEN[i]] = own;
          sessionStorage.removeItem(key);
        }
      }
      localStorage.setItem(prefix + "rescued", JSON.stringify({ at: new Date().toISOString(), items: rescued }));
    } catch (e) {}
    location.reload();
  }

  function describe(error) {
    if (!error) return "unknown error";
    if (error.stack) return String(error.message || error) + "\n" + error.stack;
    return String(error.message || error);
  }

  /** The rescue page; also called by the app's error boundary. */
  window.partailorShowError = function (error) {
    var detail = describe(error);
    var status = el("p", { class: "boot-status" }, []);
    show(
      "error",
      T.errTitle,
      T.errText,
      [
        el("button", { class: "primary", onclick: function () { location.reload(); } }, [T.reload]),
        backupButton(status),
        el("a", { class: "button", href: reportUrl(detail), target: "_blank", rel: "noreferrer" }, [T.report]),
        el("button", { class: "link", onclick: startOnOverview, title: T.overviewHint }, [T.overview]),
      ],
      [status, el("details", {}, [el("summary", {}, [T.details]), el("pre", {}, [detail])])],
    );
  };

  // 1. What the browser can do.
  var missing = missingFeatures();
  if (missing.length) {
    window.__partailorUnsupported = true;
    show("unsupported", T.oldTitle, T.oldText, [], [el("p", { class: "boot-small" }, [T.oldMissing + missing.join(", ")])]);
    return;
  }
  if (!webgl()) {
    window.__partailorUnsupported = true;
    show("webgl", T.glTitle, T.glText, [el("button", { class: "primary", onclick: function () { location.reload(); } }, [T.reload])]);
    return;
  }

  // 2. Errors before the app has started (main.tsx sets __partailorStarted): a script that did not load or parse.
  function early(error, filename) {
    if (window.__partailorStarted) return;
    if (filename && filename.indexOf(location.origin) !== 0) return;
    window.partailorShowError(error);
  }
  window.addEventListener(
    "error",
    function (e) {
      // A <script> or <link> that failed to load fires on the element, seen here in the capture phase.
      var t = e.target;
      if (t && t !== window && (t.tagName === "SCRIPT" || (t.tagName === "LINK" && t.rel === "stylesheet"))) {
        early(new Error("could not load " + (t.src || t.href)), t.src || t.href);
        return;
      }
      early(e.error || new Error(e.message), e.filename);
    },
    true,
  );
  window.addEventListener("unhandledrejection", function (e) {
    early(e.reason || new Error("unhandled rejection"));
  });
})();
