// The Firebase config is kept out of the repository (see README, "Firebase config").
//
//   node scripts/ensure-config.mjs            after `npm install`: a fresh clone gets a copy of the
//                                             example, so the app builds and demo mode works
//   node scripts/ensure-config.mjs --deploy   before a deploy: refuses to publish a build made
//                                             with that copy — the live site would reach nothing
import { copyFileSync, existsSync, readFileSync, readdirSync } from 'node:fs';

const config = new URL('../src/app/core/firebase-config.ts', import.meta.url);
const example = new URL('../src/app/core/firebase-config.example.ts', import.meta.url);
const built = new URL('../dist/ra-sad-rodis/browser/', import.meta.url);
/** Appears in the example only. */
const PLACEHOLDER = 'your-project-id';

function stop(message) {
  console.error(`\n${message}\n`);
  process.exit(1);
}

if (process.argv.includes('--deploy')) {
  const scripts = existsSync(built) ? readdirSync(built).filter((f) => f.endsWith('.js')) : [];
  if (!scripts.length) stop('Nothing to deploy: run `npm run build` first.');
  if (scripts.some((f) => readFileSync(new URL(f, built), 'utf8').includes(PLACEHOLDER)))
    stop(
      'This build was made with the placeholder Firebase config.\n' +
        'Put the real values into src/app/core/firebase-config.ts, run `npm run build`, then deploy.',
    );
} else if (!existsSync(config)) {
  copyFileSync(example, config);
  console.log(
    'Created src/app/core/firebase-config.ts from the example. Demo mode works as it is;\n' +
      'for the real project, replace the placeholders (see README, "Firebase config").',
  );
}
