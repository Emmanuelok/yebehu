export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs' || !process.env.DATABASE_URL || process.env.NEXT_PHASE === 'phase-production-build') return;
  const [{ migrate }, { listen }, { startJobs }, { seed, plain }] = await Promise.all([import('./server/migrate'), import('./server/live'), import('./server/jobs'), import('./server/seed')]);
  console.log('migrations', await migrate()); console.log('questions', JSON.stringify(await seed()).slice(0, 600)); console.log('plainer names', await plain().catch((e) => e.message)); listen(); startJobs();
}
