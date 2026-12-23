'use strict';

// Files the running server refreshes by itself. They go to .cache/ (git-ignored), seeded from
// the committed copy in data/, so simply starting the app never dirties the working tree.

const fs = require('fs');
const path = require('path');

const DATA_DIR = path.join(__dirname, '..', 'data');
const CACHE_DIR = path.join(__dirname, '..', '.cache');

/** Path to read: the runtime copy when there is one, else the committed file. */
function readPath(file) {
  const runtime = path.join(CACHE_DIR, file);
  return fs.existsSync(runtime) ? runtime : path.join(DATA_DIR, file);
}

const readJson = (file) => JSON.parse(fs.readFileSync(readPath(file), 'utf8'));

/** Write through a temp file + rename, so a crash mid-write can't leave truncated JSON behind. */
function writeJson(file, value) {
  fs.mkdirSync(CACHE_DIR, { recursive: true });
  const target = path.join(CACHE_DIR, file);
  fs.writeFileSync(`${target}.tmp`, JSON.stringify(value));
  fs.renameSync(`${target}.tmp`, target);
}

module.exports = { readJson, writeJson, DATA_DIR, CACHE_DIR };
