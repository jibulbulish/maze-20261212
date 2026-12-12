// Tidewick hand-in program.
// Copies game/ and screenshots/ from this repository into the output
// directory (/output in the grader, MAKEFUN_OUTPUT_DIR elsewhere) and
// writes dossier.json there with the kit's buildDossier, byte for byte
// reproducible across runs: files are copied in sorted order and nothing
// time- or machine-dependent is written.

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const repoRoot = dirname(fileURLToPath(import.meta.url));
const outputDir = resolve(process.env.MAKEFUN_OUTPUT_DIR || '/output');

for (const part of ['game', 'screenshots']) {
  const source = join(repoRoot, part);
  if (!existsSync(source)) {
    throw new Error(`missing ${part}/ beside main.ts`);
  }
}

mkdirSync(outputDir, { recursive: true });
for (const part of ['game', 'screenshots']) {
  cpSync(join(repoRoot, part), join(outputDir, part), {
    recursive: true,
    dereference: false,
    force: true,
  });
}

const dossier = buildDossier(outputDir, {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 256 * 1024 },
  game_max_files: 993,
  game_max_bytes: 48 * 1024 * 1024,
  game_path_max_bytes: 1000,
});
writeFileSync(join(outputDir, 'dossier.json'), dossier);
console.log(`tidewick: wrote game/, screenshots/ and dossier.json (${dossier.length} bytes) to ${outputDir}`);
