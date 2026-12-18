import express from 'express'
import { DatabaseSync } from 'node:sqlite'
import { mkdirSync, writeFileSync, renameSync, readdirSync, statSync, rmSync, existsSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { blank, validate, normalize, today } from '../src/ledger.js'
import { demo } from './demo.js'

// History retention: the newest KEEP snapshots, trimmed further so they total at most HISTORY_BYTES,
// but never fewer than MIN_KEEP. A ledger near the 20 MB request limit would otherwise keep ~1 GB.
const KEEP = 50
const MIN_KEEP = 5
const HISTORY_BYTES = Number(process.env.HISTORY_BYTES) || 200 * 1024 * 1024
const dir = process.env.DATA_DIR || 'data'
mkdirSync(dir, { recursive: true })
const db = new DatabaseSync(dir + '/ledger.sqlite')
db.exec('PRAGMA busy_timeout = 5000')
db.exec(
  'CREATE TABLE IF NOT EXISTS workspaces (name TEXT PRIMARY KEY, version INTEGER NOT NULL, ledger TEXT NOT NULL)',
)
// Added later: data files from older builds only have `workspaces`, so this must stay additive.
db.exec(`CREATE TABLE IF NOT EXISTS history (
  name TEXT NOT NULL, version INTEGER NOT NULL, saved_at TEXT NOT NULL, label TEXT NOT NULL,
  entries INTEGER NOT NULL, ledger TEXT NOT NULL, PRIMARY KEY (name, version))`)
// `size` (UTF-8 bytes of the snapshot) arrived after `history`; add and backfill it once, so pruning
// never has to read the snapshots themselves.
if (!db.prepare('PRAGMA table_info(history)').all().some((c) => c.name === 'size')) {
  db.exec('ALTER TABLE history ADD COLUMN size INTEGER')
  db.exec('UPDATE history SET size = length(CAST(ledger AS BLOB)) WHERE size IS NULL')
}
const get = db.prepare('SELECT version, ledger FROM workspaces WHERE name=?')
const update = db.prepare('UPDATE workspaces SET version=version+1, ledger=? WHERE name=? AND version=?')
const record = db.prepare(
  'INSERT OR IGNORE INTO history (name, version, saved_at, label, entries, ledger, size) VALUES (?,?,?,?,?,?,?)',
)
// Newest first: drop a snapshot beyond the KEEP newest, or beyond MIN_KEEP once the running total
// of newer snapshots (itself included) exceeds HISTORY_BYTES.
const prune = db.prepare(`DELETE FROM history WHERE name=? AND version IN (
  SELECT version FROM (
    SELECT version, ROW_NUMBER() OVER newest AS n, SUM(size) OVER newest AS total
    FROM history WHERE name=? WINDOW newest AS (ORDER BY version DESC ROWS UNBOUNDED PRECEDING))
  WHERE n > ? OR (n > ? AND total > ?))`)
const list = db.prepare(
  'SELECT version, saved_at, label, entries FROM history WHERE name=? ORDER BY version DESC',
)
const snapshot = db.prepare('SELECT ledger FROM history WHERE name=? AND version=?')

// What GET serves: the stored ledger with defaults filled (normalize), so data saved by older builds
// reaches the client complete. Cached per version; saves prime it with the text they stored.
const served = new Map()
function current(key) {
  const row = get.get(key)
  let cached = served.get(key)
  if (!cached || cached.version !== row.version) {
    let text = row.ledger
    try {
      text = JSON.stringify(normalize(JSON.parse(text)))
    } catch {
      // Serve unreadable data as stored; the client reports it.
    }
    served.set(key, (cached = { version: row.version, text }))
  }
  return cached
}

// Automatic local backups: one JSON file per workspace per WAT day (the same format as a downloaded
// backup), written on start and after the first save of each day. Keeps the newest DAILY files plus
// the newest file of each of the latest MONTHLY months. A failed backup never fails a save.
const DAILY = 14
const MONTHLY = 12
const backups = resolve(dir, 'backups')
const backupFile = /^(\w+)-(\d{4}-\d\d-\d\d)\.json$/
function backupsOf(key) {
  let files = []
  try {
    files = readdirSync(backups)
  } catch {
    return []
  }
  return files
    .map((file) => backupFile.exec(file))
    .filter((m) => m && m[1] === key)
    .map(([file, , date]) => ({ file, date }))
    .sort((a, b) => (a.date < b.date ? 1 : -1))
}
function backup(key, text) {
  try {
    const file = join(backups, key + '-' + today() + '.json')
    if (existsSync(file)) return
    mkdirSync(backups, { recursive: true })
    writeFileSync(file + '.tmp', text)
    renameSync(file + '.tmp', file)
    const list = backupsOf(key),
      keep = new Set(list.slice(0, DAILY).map((b) => b.file)),
      months = new Set()
    for (const b of list) {
      const month = b.date.slice(0, 7)
      if (months.has(month) || months.size >= MONTHLY) continue
      months.add(month)
      keep.add(b.file)
    }
    for (const b of list) if (!keep.has(b.file)) rmSync(join(backups, b.file), { force: true })
  } catch (error) {
    console.error('Automatic backup failed: ' + error.message)
  }
}

function transaction(fn) {
  db.exec('BEGIN IMMEDIATE')
  try {
    const result = fn()
    db.exec('COMMIT')
    return result
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
}
const entriesOf = (text) => JSON.parse(text).entries?.length || 0
const bytes = (text) => Buffer.byteLength(text, 'utf8')
// Save a new version and its snapshot atomically. The ledger is serialized once (or not at all when
// the caller already has its text) and the same string feeds both rows.
// Returns the new version, or 0 if `version` is stale.
function commit(key, version, ledger, label, text = JSON.stringify(ledger)) {
  const next = transaction(() => {
    if (!update.run(text, key, version).changes) return 0
    const at = new Date().toISOString()
    record.run(key, version + 1, at, label, ledger.entries.length, text, bytes(text))
    prune.run(key, key, KEEP, MIN_KEEP, HISTORY_BYTES)
    return version + 1
  })
  if (next) served.set(key, { version: next, text })
  return next
}
// Every save goes through here with a normalized ledger, so stored text never carries unknown keys,
// and the first save of a day leaves that day's backup.
function save(key, version, ledger, label) {
  const next = commit(key, version, ledger, label)
  if (next) backup(key, served.get(key).text)
  return next
}

for (const [key, create] of [
  ['demo', demo],
  ['business', blank],
]) {
  transaction(() => {
    if (!get.get(key)) {
      const value = normalize(create())
      validate(value)
      db.prepare('INSERT INTO workspaces VALUES (?,1,?)').run(key, JSON.stringify(value))
    }
    // Seeds history for new workspaces and for data files created before history existed.
    const { version, ledger } = get.get(key)
    const label = version === 1 ? 'Workspace created' : 'Earliest saved version'
    record.run(key, version, new Date().toISOString(), label, entriesOf(ledger), ledger, bytes(ledger))
  })
  backup(key, current(key).text)
}

const fail = (status, message) => Object.assign(new Error(message), { status, expose: true })
const STALE = 'The ledger changed in another tab. Refresh before saving again.'
function body(req) {
  if (req.body === undefined) {
    // express.json() leaves req.body unset for non-JSON bodies; an empty body reads as {}.
    if (req.headers['transfer-encoding'] || Number(req.headers['content-length']) > 0)
      throw fail(415, 'Send the request body as JSON.')
    return {}
  }
  if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body))
    throw fail(400, 'The request body must be a JSON object.')
  return req.body
}
function integer(value, name) {
  if (!Number.isSafeInteger(value) || value < 1) throw fail(400, `Missing or invalid ${name}.`)
  return value
}
function label(value, fallback) {
  if (value == null) return fallback
  if (typeof value !== 'string') throw fail(400, 'The change description must be text.')
  return value.trim().slice(0, 120) || fallback
}
function check(ledger) {
  try {
    validate(ledger)
  } catch (error) {
    // Only plain Errors from validate() carry user-facing messages; others mean malformed input.
    throw fail(400, error.constructor === Error ? error.message : 'Invalid ledger format.')
  }
}

const app = express()
app.disable('x-powered-by')
app.use((req, res, next) => {
  if (
    !['localhost', '127.0.0.1', '[::1]'].includes(req.hostname) ||
    (req.headers.origin && req.headers.origin !== 'http://' + req.headers.host)
  )
    return res.status(403).json({ error: 'Open CropLedger from this computer only.' })
  res.setHeader('X-Frame-Options', 'DENY')
  next()
})
app.use('/api/:key', (req, res, next) => {
  res.setHeader('Cache-Control', 'no-store')
  if (!['business', 'demo'].includes(req.params.key)) throw fail(404, 'Unknown workspace.')
  next()
})
const json = express.json({ limit: '20mb' })
// The stored text is sent as is: parsing and re-serializing a large ledger cost more than the query.
app.get('/api/:key', (req, res) => {
  const { version, text } = current(req.params.key)
  res.type('json').send('{"version":' + version + ',"db":' + text + '}')
})
app.put('/api/:key', json, (req, res) => {
  const { version, db: raw, label: text } = body(req)
  integer(version, 'version')
  const message = label(text, 'Saved changes')
  const ledger = normalize(raw)
  check(ledger)
  const next = save(req.params.key, version, ledger, message)
  if (!next) throw fail(409, STALE)
  res.json({ version: next })
})
app.get('/api/:key/history', (req, res) => {
  const { version: current } = get.get(req.params.key)
  const versions = list.all(req.params.key).map((v) => ({
    version: v.version,
    savedAt: v.saved_at,
    label: v.label,
    entries: v.entries,
    current: v.version === current,
  }))
  res.json({ versions })
})
app.post('/api/:key/restore', json, (req, res) => {
  const { version, target } = body(req)
  integer(version, 'version')
  integer(target, 'target version')
  const row = snapshot.get(req.params.key, target)
  if (!row) throw fail(404, `Version ${target} is no longer available.`)
  // Snapshots from older builds lack newer optional fields; normalize fills them in. They were valid
  // when saved, but re-check in case the rules have tightened.
  const ledger = normalize(JSON.parse(row.ledger))
  check(ledger)
  const next = save(req.params.key, version, ledger, `Restored version ${target}`)
  if (!next) throw fail(409, STALE)
  res.json({ version: next, db: ledger })
})
app.post('/api/:key/reset', json, (req, res) => {
  if (req.params.key !== 'demo') throw fail(404, 'Only the demo workspace can be reset.')
  const { version } = body(req)
  integer(version, 'version')
  const ledger = normalize(demo())
  check(ledger)
  const next = save('demo', version, ledger, 'Demo data reset')
  if (!next) throw fail(409, STALE)
  res.json({ version: next, db: ledger })
})
// Where the automatic backups are and which exist (newest first). Contents are not served.
app.get('/api/:key/backups', (req, res) => {
  res.json({
    dir: backups,
    backups: backupsOf(req.params.key).map(({ file, date }) => {
      let size = 0
      try {
        size = statSync(join(backups, file)).size
      } catch {
        // Removed meanwhile.
      }
      return { file, date, size }
    }),
  })
})
app.use('/api', () => {
  throw fail(404, 'Unknown API route.')
})
app.use(express.static(process.env.STATIC_DIR || 'dist'))
// Express 5 routes thrown errors here. API callers always get JSON `{ error }`.
app.use((error, req, res, next) => {
  if (res.headersSent) return next(error)
  const status = error.status || error.statusCode || 500
  if (status >= 500) console.error(error)
  const message =
    error.type === 'entity.parse.failed'
      ? 'The request body is not valid JSON.'
      : error.type === 'entity.too.large'
        ? 'The ledger exceeds the 20 MB storage limit. Download a backup.'
        : error.expose && status < 500
          ? error.message
          : 'Unexpected server error. Try again.'
  if (/^\/api(\/|$)/.test(req.path)) res.status(status).json({ error: message })
  else res.status(status).type('text').send(message)
})

const port = Number(process.env.PORT || 5397)
const server = app.listen(port, '127.0.0.1', (error) => {
  if (error) throw error
  console.log('CropLedger at http://127.0.0.1:' + server.address().port)
})
