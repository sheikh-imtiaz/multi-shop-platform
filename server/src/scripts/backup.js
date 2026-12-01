// Week 11 Day 55 - Daily database backup.
// Saves a gzipped mysqldump in server/backups and keeps the newest 7 files.
// Run by hand:     npm run db:backup
// Daily in cPanel: Cron Jobs -> "0 2 * * *  cd /home/USER/msop/server && /usr/local/bin/node src/scripts/backup.js"
// (use the node path shown in your cPanel "Setup Node.js App" page)
require('dotenv').config();
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { spawn } = require('child_process');

const KEEP = Number(process.env.BACKUP_KEEP) || 7;
const DIR = process.env.BACKUP_DIR || path.join(__dirname, '..', '..', 'backups');

fs.mkdirSync(DIR, { recursive: true });
const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
const file = path.join(DIR, `${process.env.DB_NAME}-${stamp}.sql.gz`);

// Password goes in an environment variable, not on the command line (other users could see it in "ps")
const dump = spawn(
  'mysqldump',
  ['-h', process.env.DB_HOST || 'localhost', '-P', String(process.env.DB_PORT || 3306), '-u', process.env.DB_USER, '--single-transaction', '--routines', process.env.DB_NAME],
  { env: { ...process.env, MYSQL_PWD: process.env.DB_PASS || '' } }
);

const out = fs.createWriteStream(file);
dump.stdout.pipe(zlib.createGzip()).pipe(out);
let errorText = '';
dump.stderr.on('data', (d) => {
  errorText += d;
});

dump.on('close', (code) => {
  if (code !== 0) {
    console.error('Backup failed:', errorText.trim());
    fs.rmSync(file, { force: true });
    process.exitCode = 1;
    return;
  }
  out.on('finish', () => {
    console.log('Backup saved:', file);
    // Delete old backups, keep the newest KEEP files
    const files = fs
      .readdirSync(DIR)
      .filter((f) => f.endsWith('.sql.gz'))
      .map((f) => ({ f, t: fs.statSync(path.join(DIR, f)).mtimeMs }))
      .sort((a, b) => b.t - a.t);
    files.slice(KEEP).forEach(({ f }) => fs.rmSync(path.join(DIR, f)));
  });
});
