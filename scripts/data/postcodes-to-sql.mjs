#!/usr/bin/env node
/**
 * Turns a postcode CSV (Australia Post's licensed geocoded postcode file, or any
 * file with the same information) into SQL for public.postcode_locations, used by
 * distance matching (migration 20261207090000). Run the output in the Supabase
 * SQL editor; it can be re-run (rows are upserted).
 *
 *   node scripts/data/postcodes-to-sql.mjs <input.csv> [out-dir]
 *
 * Column names are matched loosely: postcode | pcode; locality | suburb | place_name;
 * state | state_code; lat | latitude; long | lon | lng | longitude.
 * Rows without coordinates, a 4-digit postcode or a known state are skipped.
 * Output: files of up to 3,000 rows each (a comfortable size for the SQL editor).
 * The licensed file itself must never be committed to the repository.
 */
import fs from "node:fs";
import path from "node:path";

const [, , input, outDir = "postcodes-sql"] = process.argv;
if (!input) {
  console.error("Usage: node scripts/data/postcodes-to-sql.mjs <input.csv> [out-dir]");
  process.exit(1);
}

/** Small CSV parser: quoted fields, doubled quotes, commas and line breaks inside quotes. */
function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") {
      row.push(field);
      field = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else field += c;
  }
  if (field || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((x) => x.trim() !== ""));
}

const STATES = new Set(["ACT", "NSW", "NT", "QLD", "SA", "TAS", "VIC", "WA", "OT"]);
const norm = (h) => h.trim().toLowerCase().replace(/^﻿/, "").replace(/[\s-]+/g, "_");
const pick = (header, names) => header.findIndex((h) => names.includes(norm(h)));

const rows = parseCsv(fs.readFileSync(input, "utf8"));
const header = rows.shift() ?? [];
const col = {
  postcode: pick(header, ["postcode", "pcode", "post_code"]),
  locality: pick(header, ["locality", "suburb", "place_name", "locality_name"]),
  state: pick(header, ["state", "state_code", "state_abbr"]),
  lat: pick(header, ["lat", "latitude"]),
  lng: pick(header, ["long", "lon", "lng", "longitude"]),
};
const missing = Object.entries(col)
  .filter(([, i]) => i < 0)
  .map(([k]) => k);
if (missing.length) {
  console.error(`Couldn't find columns: ${missing.join(", ")}. The header was: ${header.join(", ")}`);
  process.exit(1);
}

const seen = new Map();
let skipped = 0;
for (const r of rows) {
  const postcode = (r[col.postcode] ?? "").trim().padStart(4, "0");
  const locality = (r[col.locality] ?? "").trim().replace(/\s+/g, " ");
  const state = (r[col.state] ?? "").trim().toUpperCase();
  const lat = Number(r[col.lat]);
  const lng = Number(r[col.lng]);
  const ok = /^\d{4}$/.test(postcode) && locality.length >= 2 && locality.length <= 80 && STATES.has(state) && lat >= -55 && lat <= -9 && lng >= 72 && lng <= 168;
  if (!ok) {
    skipped++;
    continue;
  }
  // "CABOOLTURE SOUTH" → "Caboolture South"
  const name = locality.toLowerCase().replace(/(^|[\s\-'(])([a-z])/g, (_, a, b) => a + b.toUpperCase());
  seen.set(`${postcode}|${name.toLowerCase()}`, { postcode, name, state, lat, lng });
}

const all = [...seen.values()].sort((a, b) => a.postcode.localeCompare(b.postcode) || a.name.localeCompare(b.name));
const q = (s) => `'${s.replace(/'/g, "''")}'`;
fs.mkdirSync(outDir, { recursive: true });
const CHUNK = 3000;
for (let i = 0; i < all.length; i += CHUNK) {
  const part = all.slice(i, i + CHUNK);
  const sql =
    `-- postcode_locations ${i + 1} to ${i + part.length} of ${all.length} (from ${path.basename(input)})\n` +
    `insert into public.postcode_locations (postcode, locality, state, latitude, longitude) values\n` +
    part.map((x) => `(${q(x.postcode)}, ${q(x.name)}, ${q(x.state)}, ${x.lat.toFixed(5)}, ${x.lng.toFixed(5)})`).join(",\n") +
    `\non conflict (postcode, locality) do update set state = excluded.state, latitude = excluded.latitude, longitude = excluded.longitude;\n`;
  fs.writeFileSync(path.join(outDir, `postcodes-${String(i / CHUNK + 1).padStart(2, "0")}.sql`), sql);
}
console.log(`${all.length} suburbs in ${Math.ceil(all.length / CHUNK)} file(s) in ${outDir}; ${skipped} rows skipped.`);
