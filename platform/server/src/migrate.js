'use strict';
/**
 * Database migrations.
 *   npm run migrate          create the database if needed and apply every pending migration
 *   npm run migrate:status   list applied and pending migrations
 */
const fs = require('fs'), path = require('path');
const db = require('./db');

(async () => {
  const status = process.argv.includes('--status');
  try {
    await db.init();                                    // creates the database and applies pending migrations
    const { rows } = await db.query('SELECT name, applied_at FROM schema_migrations ORDER BY name');
    const files = fs.readdirSync(path.join(__dirname, '..', 'migrations')).filter(f => /^\d+.*\.sql$/.test(f)).sort();
    for (const f of files) {
      const r = rows.find(x => x.name === f);
      console.log(`${r ? 'applied ' : 'PENDING '} ${f}${r ? '  (' + new Date(r.applied_at).toISOString() + ')' : ''}`);
    }
    if (!status) console.log(`\nDatabase is up to date (${rows.length} migrations).`);
  } catch (e) {
    console.error('Migration failed:', e.message);
    process.exitCode = 1;
  } finally { await db.close(); }
})();
