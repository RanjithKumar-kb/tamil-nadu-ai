import { closeDb, getDb } from '../server/db/client.ts';
import { importDatasetIfEmpty } from '../server/db/importer.ts';

const force = process.argv.includes('--force');
const db = getDb();
const result = importDatasetIfEmpty(db, force);
console.log('CSV Import Result:', JSON.stringify(result, null, 2));
closeDb();
