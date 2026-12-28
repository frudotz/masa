import { execFileSync } from 'node:child_process';

const productionLicenses = new Set([
  'Apache-2.0',
  'BSD-2-Clause',
  'BSD-3-Clause',
  'ISC',
  'MIT',
]);
const toolingLicenses = new Set([
  ...productionLicenses,
  'BlueOak-1.0.0',
  'CC0-1.0',
  'GPL-3.0-only',
  'MIT OR Apache-2.0',
  'MPL-2.0',
  'PSF-2.0',
]);

for (const [scope, allowed, flags] of [
  ['production', productionLicenses, ['--prod']],
  ['all dependencies', toolingLicenses, []],
]) {
  const report = JSON.parse(
    execFileSync(
      'corepack',
      ['pnpm', '-r', 'licenses', 'list', '--json', ...flags],
      { encoding: 'utf8' },
    ),
  );
  let count = 0;
  for (const [license, packages] of Object.entries(report)) {
    count += packages.length;
    if (!allowed.has(license)) {
      console.error(
        `${scope}: review ${license} for ${packages.map(({ name }) => name).join(', ')}`,
      );
      process.exitCode = 1;
    }
  }
  if (count === 0) throw new Error(`No licence metadata found for ${scope}`);
  console.log(
    `${scope}: checked licence metadata for ${count} dependency names`,
  );
}
