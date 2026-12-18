import express from 'express'
import { DatabaseSync } from 'node:sqlite'
import { mkdirSync } from 'node:fs'
import { blank, validate } from '../src/ledger.js'
import { demo } from './demo.js'

const KEEP = 50 // snapshots kept per workspace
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
const get = db.prepare('SELECT version, ledger FROM workspaces WHERE name=?')
const update = db.prepare('UPDATE workspaces SET version=version+1, ledger=? WHERE name=? AND version=?')
const record = db.prepare('INSERT OR IGNORE INTO history VALUES (?,?,?,?,?,?)')
const prune = db.prepare(
  'DELETE FROM history WHERE name=? AND version NOT IN (SELECT version FROM history WHERE name=? ORDER BY version DESC LIMIT ?)',
)
const list = db.prepare(
  'SELECT version, saved_at, label, entries FROM history WHERE name=? ORDER BY version DESC',
)
const snapshot = db.prepare('SELECT ledger FROM history WHERE name=? AND version=?')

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
// Save a new version and its snapshot atomically.
// Returns the new version, or 0 if `version` is stale.
function commit(key, version, ledger, label, text = JSON.stringify(ledger)) {
  return transaction(() => {
    if (!update.run(text, key, version).changes) return 0
    record.run(key, version + 1, new Date().toISOString(), label, ledger.entries.length, text)
    prune.run(key, key, KEEP)
    return version + 1
  })
}

for (const [key, create] of [
  ['demo', demo],
  ['business', blank],
]) {
  transaction(() => {
    if (!get.get(key)) {
      const value = create()
      validate(value)
      db.prepare('INSERT INTO workspaces VALUES (?,1,?)').run(key, JSON.stringify(value))
    }
    // Seeds history for new workspaces and for data files created before history existed.
    const { version, ledger } = get.get(key)
    const label = version === 1 ? 'Workspace created' : 'Earliest saved version'
    record.run(key, version, new Date().toISOString(), label, entriesOf(ledger), ledger)
  })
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
app.get('/api/:key', (req, res) => {
  const { version, ledger } = get.get(req.params.key)
  res.json({ version, db: JSON.parse(ledger) })
})
app.put('/api/:key', json, (req, res) => {
  const { version, db: ledger, label: text } = body(req)
  integer(version, 'version')
  const message = label(text, 'Saved changes')
  check(ledger)
  const next = commit(req.params.key, version, ledger, message)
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
  const ledger = JSON.parse(row.ledger)
  check(ledger) // snapshots were valid when saved; re-check in case the rules have tightened
  const next = commit(req.params.key, version, ledger, `Restored version ${target}`, row.ledger)
  if (!next) throw fail(409, STALE)
  res.json({ version: next, db: ledger })
})
app.post('/api/:key/reset', json, (req, res) => {
  if (req.params.key !== 'demo') throw fail(404, 'Only the demo workspace can be reset.')
  const { version } = body(req)
  integer(version, 'version')
  const ledger = demo()
  check(ledger)
  const next = commit('demo', version, ledger, 'Demo data reset')
  if (!next) throw fail(409, STALE)
  res.json({ version: next, db: ledger })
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
