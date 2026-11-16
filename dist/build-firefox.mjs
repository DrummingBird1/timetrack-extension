// Builds a Firefox package from the extension/ folder: dist/timetrack-firefox-v<version>.zip
//
//   node dist/build-firefox.mjs        (or:  cd dist && npm run build:firefox)
//
// Same files as the Chrome zip (build.ps1), with manifest.json rewritten for Firefox and
// manifest.json at the zip root. No dependencies, nothing in extension/ is changed.
// EXPERIMENTAL: not run in a real Firefox yet. See store-assets/BROWSER_SUPPORT.md.
//
// What differs from the Chrome manifest:
//   - background.service_worker becomes an event page: background.scripts (type "module" kept).
//   - browser_specific_settings.gecko gets an add-on id and strict_min_version
//     (the id is also what makes storage.sync work in Firefox).
//   - minimum_chrome_version, the favicon permission and use_dynamic_url (all Chrome only) are dropped.
//     The opt-in "real favicons" setting therefore does nothing in Firefox.
//   - data_collection_permissions: required ["none"] (needs Firefox 140). The only network use is the
//     optional backup to a URL the user sets themselves.
//
// An older Firefox zip in dist/ moves to archive/old-builds/ (git-ignored; never overwrites a file).

import { deflateRawSync } from "node:zlib";
import { readFileSync, writeFileSync, readdirSync, statSync, mkdirSync, renameSync, existsSync } from "node:fs";
import { join, dirname, posix } from "node:path";
import { fileURLToPath } from "node:url";

const DIST = dirname(fileURLToPath(import.meta.url));
const ROOT = join(DIST, "..");
const EXT = join(ROOT, "extension");
const GECKO_ID = "timetrack@drummingbird1.github.io"; // proposed id, not registered on AMO yet
const GECKO_MIN_VERSION = "140.0"; // data_collection_permissions needs Firefox 140
const GECKO_DATA_COLLECTION = { required: ["none"] };
const SKIP = new Set([".DS_Store", "Thumbs.db", "desktop.ini"]);

/* ---------- zip writer (deflate, no dependencies) ---------- */
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
const DOS_TIME = 0;
const DOS_DATE = (0 << 9) | (1 << 5) | 1; // 1980-01-01, fixed so rebuilding gives the same bytes

function makeZip(entries) {
  const parts = [];
  const central = [];
  let offset = 0;
  for (const { name, data } of entries) {
    const nameBuf = Buffer.from(name, "utf8");
    const comp = deflateRawSync(data, { level: 9 });
    const crc = crc32(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4); // version needed
    local.writeUInt16LE(0x0800, 6); // flags: UTF-8 names
    local.writeUInt16LE(8, 8); // method: deflate
    local.writeUInt16LE(DOS_TIME, 10);
    local.writeUInt16LE(DOS_DATE, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(comp.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    parts.push(local, nameBuf, comp);

    const cd = Buffer.alloc(46);
    cd.writeUInt32LE(0x02014b50, 0);
    cd.writeUInt16LE(20, 4); // version made by
    cd.writeUInt16LE(20, 6); // version needed
    cd.writeUInt16LE(0x0800, 8);
    cd.writeUInt16LE(8, 10);
    cd.writeUInt16LE(DOS_TIME, 12);
    cd.writeUInt16LE(DOS_DATE, 14);
    cd.writeUInt32LE(crc, 16);
    cd.writeUInt32LE(comp.length, 20);
    cd.writeUInt32LE(data.length, 24);
    cd.writeUInt16LE(nameBuf.length, 28);
    cd.writeUInt32LE(offset, 42);
    central.push(cd, nameBuf);
    offset += local.length + nameBuf.length + comp.length;
  }
  const cdBuf = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(cdBuf.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...parts, cdBuf, end]);
}

/* ---------- collect files (the children of extension/ land at the zip root) ---------- */
function collect(rel, out) {
  const abs = join(EXT, rel);
  if (statSync(abs).isDirectory()) {
    for (const f of readdirSync(abs).sort()) collect(rel ? posix.join(rel, f) : f, out);
  } else if (!SKIP.has(posix.basename(rel))) {
    out.push(rel);
  }
  return out;
}

/* ---------- the Firefox manifest ---------- */
function firefoxManifest(m) {
  const f = structuredClone(m);
  delete f.minimum_chrome_version;
  if (f.background && f.background.service_worker) {
    f.background = {
      scripts: [f.background.service_worker],
      ...(f.background.type ? { type: f.background.type } : {}),
    };
  }
  for (const key of ["permissions", "optional_permissions"]) {
    if (f[key]) {
      f[key] = f[key].filter((p) => p !== "favicon"); // Chrome-only permission
      if (!f[key].length) delete f[key];
    }
  }
  for (const war of f.web_accessible_resources || []) delete war.use_dynamic_url; // Chrome-only key
  f.browser_specific_settings = {
    gecko: { id: GECKO_ID, strict_min_version: GECKO_MIN_VERSION, data_collection_permissions: GECKO_DATA_COLLECTION },
  };
  return f;
}

/* ---------- build ---------- */
const manifest = JSON.parse(readFileSync(join(EXT, "manifest.json"), "utf8"));
const version = manifest.version;
const files = [];
for (const top of readdirSync(EXT).sort()) collect(top, files);
files.sort();

const entries = files.map((name) => ({
  name,
  data:
    name === "manifest.json"
      ? Buffer.from(JSON.stringify(firefoxManifest(manifest), null, 2) + "\n", "utf8")
      : readFileSync(join(EXT, name)),
}));

// every file the manifest points at must be in the zip
const names = new Set(files);
const fm = firefoxManifest(manifest);
const need = [
  ...(fm.background.scripts || []),
  ...Object.values(fm.icons || {}),
  fm.action && fm.action.default_popup,
  fm.options_ui && fm.options_ui.page,
].filter(Boolean);
const missing = need.filter((n) => !names.has(n));
if (missing.length) {
  console.error("Missing from the package: " + missing.join(", "));
  process.exit(1);
}

const outName = `timetrack-firefox-v${version}.zip`;
const archiveDir = join(ROOT, "archive", "old-builds");
for (const f of readdirSync(DIST)) {
  if (/^timetrack-firefox-v.*\.zip$/.test(f) && f !== outName) {
    mkdirSync(archiveDir, { recursive: true });
    if (existsSync(join(archiveDir, f))) {
      console.warn(`archive/old-builds/ already has ${f}; left it in dist/`);
    } else {
      renameSync(join(DIST, f), join(archiveDir, f));
      console.log(`Archived ${f} -> archive/old-builds/`);
    }
  }
}
const zip = makeZip(entries);
writeFileSync(join(DIST, outName), zip);
console.log(`Created dist/${outName} (${(zip.length / 1024).toFixed(1)} KB, ${entries.length} files) for version ${version}`);
console.log("EXPERIMENTAL Firefox build (needs Firefox 140+). Check it in a real Firefox before submitting.");
