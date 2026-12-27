// Clears test play before the site opens. It refuses if anyone has opened an account, or if more guests came by than expected.
import pg from 'pg';
const c = new pg.Client({ connectionString: process.env.DATABASE_URL }); await c.connect();
const has = (await c.query(`select to_regclass('public.profiles') t`)).rows[0].t; if (!has) { console.log('fresh: nothing there yet'); process.exit(0); }
const p = (await c.query(`select count(*) filter (where not guest)::int people, count(*) filter (where guest)::int guests, (select count(*)::int from trades) trades from profiles`)).rows[0], most = Number(process.env.FRESH_GUESTS ?? 0);
if (p.people > 0 || p.guests > most) { console.log('fresh: left alone', JSON.stringify(p)); process.exit(0); }
await c.query('drop schema public cascade; create schema public;'); console.log('fresh: cleared', JSON.stringify(p)); await c.end();
