/**
 * Minimal 3MF writer (3MF Core Specification 1.x), unit = millimetre.
 * Bambu Studio, PrusaSlicer and Cura open the geometry. Per-object print settings go into
 * Metadata/model_settings.config, which Bambu Studio and OrcaSlicer read even from other programs' files.
 */
import { strToU8, zipSync } from "fflate";
import type { IndexedMesh } from "./mesh.js";

export interface ThreeMfObject {
  name: string;
  mesh: IndexedMesh;
  /** Slicer settings for this object (Bambu Studio keys, e.g. wall_loops: "3"). */
  settings?: Record<string, string>;
  /** 0-based build plate in Bambu Studio, when the file has several (see plate.ts). */
  plate?: number;
}

export interface ThreeMfOptions {
  title?: string;
  /** Free-form metadata, e.g. the OpenSCAD source or parameter values. */
  metadata?: Record<string, string>;
}

const CONTENT_TYPES = `<?xml version="1.0" encoding="UTF-8"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/>
</Types>
`;

const RELS = `<?xml version="1.0" encoding="UTF-8"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/>
</Relationships>
`;

export function write3mf(objects: ThreeMfObject[], options: ThreeMfOptions = {}): Uint8Array {
  if (objects.length === 0) throw new Error("3MF needs at least one object");
  const model = buildModelXml(objects, options);
  const files: Record<string, Uint8Array> = {
    "[Content_Types].xml": strToU8(CONTENT_TYPES),
    "_rels/.rels": strToU8(RELS),
    "3D/3dmodel.model": strToU8(model),
  };
  if (objects.some((o) => (o.settings && Object.keys(o.settings).length > 0) || o.plate)) {
    files["Metadata/model_settings.config"] = strToU8(buildModelSettings(objects));
  }
  return zipSync(files, { level: 6 });
}

/** Bambu Studio's per-object settings: object ids match the 3D model, each object is one part. */
export function buildModelSettings(objects: ThreeMfObject[]): string {
  const parts: string[] = ['<?xml version="1.0" encoding="UTF-8"?>\n<config>\n'];
  objects.forEach((obj, i) => {
    const id = i + 1;
    parts.push(`  <object id="${id}">\n    <metadata key="name" value="${escapeXml(obj.name)}"/>\n`);
    for (const [key, value] of Object.entries(obj.settings ?? {})) {
      parts.push(`    <metadata key="${escapeXml(key)}" value="${escapeXml(value)}"/>\n`);
    }
    parts.push(`    <part id="${id}" subtype="normal_part">\n      <metadata key="name" value="${escapeXml(obj.name)}"/>\n    </part>\n  </object>\n`);
  });
  // Several plates: Bambu Studio and OrcaSlicer read which objects belong on which plate.
  const plates = Math.max(...objects.map((o) => o.plate ?? 0)) + 1;
  if (plates > 1) {
    for (let p = 0; p < plates; p++) {
      parts.push(`  <plate>\n    <metadata key="plater_id" value="${p + 1}"/>\n    <metadata key="plater_name" value=""/>\n    <metadata key="locked" value="false"/>\n`);
      objects.forEach((obj, i) => {
        if ((obj.plate ?? 0) !== p) return;
        parts.push(`    <model_instance>\n      <metadata key="object_id" value="${i + 1}"/>\n      <metadata key="instance_id" value="0"/>\n    </model_instance>\n`);
      });
      parts.push("  </plate>\n");
    }
  }
  parts.push("</config>\n");
  return parts.join("");
}

export function buildModelXml(objects: ThreeMfObject[], options: ThreeMfOptions = {}): string {
  const parts: string[] = [];
  parts.push('<?xml version="1.0" encoding="UTF-8"?>\n');
  parts.push('<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02">\n');
  const meta: Record<string, string> = { Application: "Partailor", ...(options.title ? { Title: options.title } : {}), ...options.metadata };
  for (const [key, value] of Object.entries(meta)) {
    parts.push(` <metadata name="${escapeXml(key)}">${escapeXml(value)}</metadata>\n`);
  }
  parts.push(" <resources>\n");
  objects.forEach((obj, i) => {
    const { vertices, triangles } = obj.mesh;
    parts.push(`  <object id="${i + 1}" name="${escapeXml(obj.name)}" type="model">\n   <mesh>\n    <vertices>\n`);
    for (let v = 0; v < vertices.length; v += 3) {
      parts.push(`     <vertex x="${num(vertices[v]!)}" y="${num(vertices[v + 1]!)}" z="${num(vertices[v + 2]!)}"/>\n`);
    }
    parts.push("    </vertices>\n    <triangles>\n");
    for (let t = 0; t < triangles.length; t += 3) {
      parts.push(`     <triangle v1="${triangles[t]}" v2="${triangles[t + 1]}" v3="${triangles[t + 2]}"/>\n`);
    }
    parts.push("    </triangles>\n   </mesh>\n  </object>\n");
  });
  parts.push(" </resources>\n <build>\n");
  objects.forEach((_, i) => parts.push(`  <item objectid="${i + 1}"/>\n`));
  parts.push(" </build>\n</model>\n");
  return parts.join("");
}

function num(n: number): string {
  return String(Math.round(n * 1e6) / 1e6);
}

function escapeXml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;")
    // XML 1.0 forbids most control characters, even escaped.
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "");
}
