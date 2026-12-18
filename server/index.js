import express from 'express'
import { DatabaseSync } from 'node:sqlite'
import { mkdirSync } from 'node:fs'
import { blank, validate } from '../src/ledger.js'
import { demo } from './demo.js'

const dir = process.env.DATA_DIR || 'data'
mkdirSync(dir, { recursive: true })
const db = new DatabaseSync(dir + '/ledger.sqlite')
db.exec(
  'CREATE TABLE IF NOT EXISTS workspaces (name TEXT PRIMARY KEY, version INTEGER NOT NULL, ledger TEXT NOT NULL)',
)
const get = db.prepare('SELECT version, ledger FROM workspaces WHERE name=?')
const update = db.prepare('UPDATE workspaces SET version=version+1, ledger=? WHERE name=? AND version=?')
for (const [key, create] of [
  ['demo', demo],
  ['business', blank],
]) {
  if (!get.get(key)) {
    const value = create()
    validate(value)
    db.prepare('INSERT INTO workspaces VALUES (?,1,?)').run(key, JSON.stringify(value))
  }
}
const app = express()
app.disable('x-powered-by')
app.use((req, res, next) => {
  if (!['localhost', '127.0.0.1', '[::1]'].includes(req.hostname)) return res.sendStatus(403)
  if (req.headers.origin && req.headers.origin !== 'http://' + req.headers.host)
    return res.sendStatus(403)
  res.setHeader('X-Frame-Options', 'DENY')
  next()
})
app.use('/api/:key', (req, res, next) => {
  res.setHeader('Cache-Control', 'no-store')
  if (!['business', 'demo'].includes(req.params.key)) return res.sendStatus(404)
  next()
})
app.get('/api/:key', (req, res) => {
  const { version, ledger } = get.get(req.params.key)
  res.json({ version, db: JSON.parse(ledger) })
})
app.put('/api/:key', express.json({ limit: '20mb' }), (req, res) => {
  if (!req.is('application/json')) return res.sendStatus(415)
  const { version, db: ledger } = req.body
  try {
    validate(ledger)
  } catch (error) {
    return res
      .status(400)
      .json({ error: error instanceof TypeError ? 'Invalid ledger format.' : error.message })
  }
  if (!update.run(JSON.stringify(ledger), req.params.key, version).changes)
    return res
      .status(409)
      .json({ error: 'The ledger changed in another tab. Refresh before saving again.' })
  res.json({ version: version + 1 })
})
const port = Number(process.env.PORT || 5397)
app.use(express.static(process.env.STATIC_DIR || 'dist'))
app.listen(port, '127.0.0.1', (error) => {
  if (error) throw error
  console.log('CropLedger at http://127.0.0.1:' + port)
})
