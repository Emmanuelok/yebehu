import { spawnSync } from 'node:child_process';
// A separate target keeps the original Sites/Vinext build operational.
const result = spawnSync(process.execPath, ['node_modules/next/dist/bin/next', 'build', '--webpack'], {
  stdio: 'inherit', env: { ...process.env, YEBEHU_DEPLOYMENT_TARGET: 'vercel', NEXT_TELEMETRY_DISABLED: '1' },
});
if (result.error) throw result.error;
process.exit(result.status ?? 1);
