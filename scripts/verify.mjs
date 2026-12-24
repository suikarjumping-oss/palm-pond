// npm run verify：本機能跑的檢查一次跑完。NOT RUN 不算通過。
import { spawnSync } from 'node:child_process';

const checks = [
  ['lockfile', 'npm ci --dry-run'],
  ['types', 'npx tsc -b'],
  ['lint', 'npm run lint'],
  ['test', 'npm test'],
  ['build', 'npm run build'],
  ['browser', 'node scripts/browser-check.mjs'],
  ['audit', 'npm audit'],
];

const results = checks.map(([name, command]) => {
  console.log(`\n=== ${name}: ${command}`);
  const run = spawnSync(command, { shell: true, encoding: 'utf8' });
  const output = `${run.stdout}${run.stderr}`;
  process.stdout.write(output);
  let status = run.status === 0 ? 'PASS' : 'FAIL';
  const offline = name === 'audit' && /ENOTFOUND|ECONNREFUSED|ETIMEDOUT|EAI_AGAIN|audit endpoint returned an error/.test(output);
  if (run.status !== 0 && ((name === 'browser' && run.status === 2) || offline)) status = 'NOT RUN';
  return [name, status];
});

console.log('\n--- verify ---');
for (const [name, status] of results) console.log(`${status.padEnd(8)}${name}`);
process.exit(results.every(([, status]) => status === 'PASS') ? 0 : 1);
