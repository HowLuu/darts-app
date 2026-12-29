/*
 * Tests von Kern, Spielzustand und Datenbank-Aufbau in Node (ohne Zusatzprogramme):  node tests/run-core.mjs
 * Dieselben Tests laufen ohne Node im Browser: start-tests.bat
 */
import { readFile } from 'node:fs/promises';
import { runAll, setReader } from './core/all.js';
import './state/all.js';
import './data/all.js';

setReader((path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8'));

let suite = '';
const results = await runAll((r) => {
  if (r.suite !== suite) console.log(`\n${(suite = r.suite)}`);
  console.log(`  ${r.ok ? 'OK    ' : 'FEHLER'} ${r.name}${r.ok ? '' : `\n         ${r.message}`}`);
});
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed} Prüfungen bestanden, ${failed} fehlgeschlagen.`);
if (failed) process.exit(1);
