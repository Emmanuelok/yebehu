/** Optional GitHub-run infrastructure setup, using a repository secret token. */
const token = process.env.VERCEL_TOKEN;
const team = process.env.VERCEL_TEAM_ID;
if (!token || !team) throw new Error('Set VERCEL_TOKEN and VERCEL_TEAM_ID in the infrastructure environment.');
const repository = 'Emmanuelok/yebehu';
const name = 'yebehu';
async function api(path, method = 'GET', body) {
  const response = await fetch('https://api.vercel.com' + path + (path.includes('?') ? '&' : '?') + 'teamId=' + encodeURIComponent(team), {
    method, headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(30000),
  });
  if (response.status === 404 && method === 'GET') return null;
  if (!response.ok) throw new Error('Vercel infrastructure request failed (' + response.status + '). Check team access and the Vercel GitHub installation.');
  return response.json();
}
const settings = { framework: 'nextjs', nodeVersion: '22.x', buildCommand: 'npm run build:vercel', installCommand: 'npm ci --no-audit --no-fund' };
let project = await api('/v9/projects/' + name);
if (!project) {
  project = await api('/v11/projects', 'POST', { name, ...settings, gitRepository: { type: 'github', repo: repository }, ssoProtection: { deploymentType: 'all' } });
} else {
  if (project.link?.type !== 'github' || project.link?.org + '/' + project.link?.repo !== repository) throw new Error('An existing yebehu project is not connected to the intended repository. Connect Emmanuelok/yebehu in that project’s Git settings before retrying.');
  await api('/v9/projects/' + encodeURIComponent(project.id), 'PATCH', settings);
}
console.log('Vercel project is configured and connected to ' + repository + '.');
console.log('Project ID: ' + project.id);
console.log('Configure environment secrets and migrate the intended database before enabling participation.');
