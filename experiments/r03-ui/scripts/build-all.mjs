import { execSync } from 'node:child_process';

const targets = [
  'build:root-history',
  'build:subpath-history',
  'build:root-hash',
  'build:subpath-hash',
  'build:baseline'
];

for (const script of targets) {
  console.log(`\n>>> npm run ${script}`);
  execSync(`npm run ${script}`, { stdio: 'inherit' });
}
