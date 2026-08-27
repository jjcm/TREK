#!/usr/bin/env node
// Pre-generate .br (brotli, max quality) and .gz (gzip -9) siblings for the
// compressible build outputs so the server can serve them statically instead
// of re-compressing every response at runtime (at a lower quality) on the fly.
// Runs as the client postbuild step over dist/.
import { brotliCompressSync, gzipSync, constants } from 'node:zlib';
import { readdirSync, readFileSync, writeFileSync, statSync } from 'node:fs';
import path from 'node:path';

const root = process.argv[2] || path.join(process.cwd(), 'dist');
const COMPRESSIBLE = new Set(['.js', '.mjs', '.css', '.html', '.svg', '.json', '.webmanifest', '.txt', '.xml', '.map']);
// Below this size the encoding negotiation + extra file is not worth it.
const MIN_BYTES = 1024;

let files = 0;
let saved = 0;

function walk(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walk(full);
      continue;
    }
    const ext = path.extname(entry.name).toLowerCase();
    if (!COMPRESSIBLE.has(ext)) continue;
    const size = statSync(full).size;
    if (size < MIN_BYTES) continue;
    const buf = readFileSync(full);
    const br = brotliCompressSync(buf, {
      params: {
        [constants.BROTLI_PARAM_QUALITY]: constants.BROTLI_MAX_QUALITY,
        [constants.BROTLI_PARAM_SIZE_HINT]: buf.length,
      },
    });
    const gz = gzipSync(buf, { level: constants.Z_BEST_COMPRESSION });
    // Only keep siblings that actually shrink the file.
    if (br.length < size) writeFileSync(full + '.br', br);
    if (gz.length < size) writeFileSync(full + '.gz', gz);
    files++;
    saved += size - Math.min(br.length, size);
  }
}

walk(root);
console.log(`[precompress] ${files} files, ${(saved / 1024 / 1024).toFixed(1)} MiB saved (brotli) under ${root}`);
