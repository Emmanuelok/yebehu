import { deploymentErrors } from './deployment-config.mjs';
const errors = deploymentErrors(process.env);
if (errors.length) { console.error(errors.join('\n')); process.exitCode = 1; }
else console.log('Required deployment configuration is present. Values were not printed.');
