import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { demo } from './demo.js'
import { blank, validate } from '../src/ledger.js'

// Each test runs its own server (TEST_SERVER may point at the release bundle) on an OS-assigned
// port with its own data folder, so the tests can run concurrently.
async function start(dir, env = {}) {
  const child = spawn(process.execPath, [process.env.TEST_SERVER || 'server/index.js'], {
    windowsHide: true,
    env: { ...process.env, DATA_DIR: dir, PORT: '0', NODE_NO_WARNINGS: '1', ...env },
    stdio: ['ignore', 'pipe', 'inherit'],
  })
  const port = await new Promise((resolve, reject) => {
    let text = ''
    child.stdout.on('data', (chunk) => {
      const match = /127\.0\.0\.1:(\d+)/.exec((text += chunk))
      if (match) resolve(Number(match[1]))
    })
    child.once('exit', (code) => reject(Error('Server exited with code ' + code)))
  })
  const base = 'http://127.0.0.1:' + port + '/api/'
  const call = async (path, method = 'GET', body, headers = {}) => {
    const init = { method, headers: { ...headers } }
    if (body !== undefined) {
      init.body = typeof body === 'string' ? body : JSON.stringify(body)
      init.headers['Content-Type'] ??= 'application/json'
    }
    const res = await fetch(base + path, init)
    const type = res.headers.get('content-type') || ''
    return { status: res.status, headers: res.headers, json: type.includes('json') ? await res.json() : null }
  }
  return {
    base,
    call,
    read: async (key) => (await call(key)).json,
    save: (key, db, version, label) => call(key, 'PUT', { db, version, label }),
    restore: (key, version, target) => call(key + '/restore', 'POST', { version, target }),
    history: async (key) => (await call(key + '/history')).json.versions,
    async stop() {
      if (child.exitCode !== null) return
      const done = new Promise((resolve) => child.once('exit', resolve))
      child.kill()
      await done
    },
  }
}
function workspace(fn) {
  return async () => {
    const dir = mkdtempSync(join(tmpdir(), 'crop-ledger-'))
    try {
      await fn(dir)
    } finally {
      rmSync(dir, { recursive: true, force: true, maxRetries: 5 })
    }
  }
}

describe('API', { concurrency: true }, () => {
  test(
    'SQLite persists writes, isolates workspaces, blocks stale saves and rejects overdrafts',
    workspace(async (dir) => {
      let server = await start(dir)
      try {
        const { version, db: empty } = await server.read('business')
        assert.equal(empty.entries.length, 0)
        const db = demo()
        db.profile.business = 'Test trading'
        assert.deepEqual((await server.save('business', db, version)).json, { version: version + 1 })
        const stale = await server.save('business', empty, version)
        assert.equal(stale.status, 409)
        assert.match(stale.json.error, /another tab/)
        db.entries.at(-1).units = 900000000
        const overdraft = await server.save('business', db, version + 1)
        assert.equal(overdraft.status, 400)
        assert.match(overdraft.json.error, /Insufficient/)
        await server.stop()
        server = await start(dir)
        const saved = await server.read('business')
        assert.equal(saved.version, version + 1)
        assert.equal(saved.db.profile.business, 'Test trading')
        assert.equal(validate(saved.db).stock[0].qty, 9000000)
        assert.notEqual((await server.read('demo')).db.profile.business, 'Test trading')
      } finally {
        await server.stop()
      }
    }),
  )

  test(
    'errors are JSON with the right status',
    workspace(async (dir) => {
      const server = await start(dir)
      try {
        const { call } = server
        const { version, db } = await server.read('business')
        const cases = [
          [['business', 'PUT', '{"version": 1, "db": '], 400, /not valid JSON/],
          [['business', 'PUT', 'version=1', { 'Content-Type': 'text/plain' }], 415, /JSON/],
          [['business', 'PUT'], 400, /version/],
          [['business', 'PUT', []], 400, /JSON object/],
          [['business', 'PUT', { db }], 400, /version/],
          [['business', 'PUT', { version: String(version), db }], 400, /version/],
          [['business', 'PUT', { version: version + 0.5, db }], 400, /version/],
          [['business', 'PUT', { version: 0, db }], 400, /version/],
          [['business', 'PUT', { version }], 400, /Invalid ledger format/],
          [['business', 'PUT', { version, db: [] }], 400, /Invalid ledger format/],
          [['business', 'PUT', { version, db: { ...db, entries: [{}] } }], 400, /./],
          [['business', 'PUT', { version, db, label: 5 }], 400, /description/],
          [['nope'], 404, /Unknown workspace/],
          [['nope/history'], 404, /Unknown workspace/],
          [['business/elsewhere'], 404, /Unknown API route/],
          [['business', 'DELETE'], 404, /Unknown API route/],
          [['business/history', 'POST', {}], 404, /Unknown API route/],
          [['business/reset', 'POST', { version }], 404, /Only the demo/],
          [['demo/reset', 'POST', { version: 'x' }], 400, /version/],
          [['business/restore', 'POST', { version }], 400, /target/],
          [['business/restore', 'POST', { version, target: 99 }], 404, /no longer available/],
          [['business/restore', 'POST', { version: 99, target: version }], 409, /another tab/],
          [['business', 'GET', undefined, { Origin: 'http://evil.example' }], 403, /this computer/],
        ]
        for (const [args, status, error] of cases) {
          const res = await call(...args)
          assert.equal(res.status, status, JSON.stringify(args))
          assert.match(res.json?.error ?? '', error, JSON.stringify(args))
        }
        const bare = await fetch(server.base.slice(0, -1))
        assert.equal(bare.status, 404)
        assert.match((await bare.json()).error, /Unknown API route/)
        assert.equal((await call('business')).headers.get('cache-control'), 'no-store')
        // Nothing above changed the data.
        assert.equal((await server.read('business')).version, version)
        assert.equal((await server.history('business')).length, 1)
      } finally {
        await server.stop()
      }
    }),
  )

  test(
    'history records labelled snapshots, restore and undo create new versions, demo resets',
    workspace(async (dir) => {
      const server = await start(dir)
      try {
        const initial = await server.history('business')
        assert.equal(initial.length, 1)
        assert.equal(initial[0].version, 1)
        assert.equal(initial[0].label, 'Workspace created')
        assert.equal(initial[0].current, true)
        assert.ok(!Number.isNaN(Date.parse(initial[0].savedAt)))
        assert.equal(initial[0].entries, 0)

        const one = blank()
        const first = await server.read('business')
        one.profile.business = 'First'
        assert.equal((await server.save('business', one, 1, 'Profile updated')).json.version, 2)
        const two = demo()
        two.profile.business = 'Second'
        assert.equal((await server.save('business', two, 2, 'x'.repeat(300))).json.version, 3)
        assert.equal((await server.save('business', two, 3)).json.version, 4)
        let versions = await server.history('business')
        assert.deepEqual(
          versions.map((v) => [v.version, v.label, v.entries, v.current]),
          [
            [4, 'Saved changes', two.entries.length, true],
            [3, 'x'.repeat(120), two.entries.length, false],
            [2, 'Profile updated', 0, false],
            [1, 'Workspace created', 0, false],
          ],
        )
        assert.ok(versions.every((v) => !('db' in v) && !('ledger' in v)))

        // Restore an old version: a new version with exactly that content.
        const restored = await server.restore('business', 4, 2)
        assert.equal(restored.status, 200)
        assert.equal(restored.json.version, 5)
        assert.deepEqual(restored.json.db, one)
        assert.deepEqual((await server.read('business')).db, one)
        // Undo the restore (target = version - 1).
        const undo = await server.restore('business', 5, 4)
        assert.equal(undo.json.version, 6)
        assert.equal(undo.json.db.profile.business, 'Second')
        versions = await server.history('business')
        assert.deepEqual(
          versions.slice(0, 2).map((v) => [v.version, v.label, v.current]),
          [
            [6, 'Restored version 4', true],
            [5, 'Restored version 2', false],
          ],
        )
        assert.equal((await server.restore('business', 5, 1)).status, 409)
        assert.equal((await server.read('business')).version, 6)

        // Pruning keeps the newest 50 snapshots.
        let version = 6
        for (let i = 0; i < 50; i++)
          version = (await server.save('business', first.db, version, 'Save ' + i)).json.version
        versions = await server.history('business')
        assert.equal(versions.length, 50)
        assert.equal(versions[0].version, 56)
        assert.equal(versions.at(-1).version, 7)
        assert.equal((await server.restore('business', 56, 6)).status, 404)
        assert.equal((await server.restore('business', 56, 7)).json.version, 57)
        assert.equal((await server.history('business')).at(-1).version, 8)

        // Demo reset regenerates the sample data as a new version.
        const demoBefore = await server.read('demo')
        const changed = { ...demoBefore.db, entries: [] }
        assert.equal((await server.save('demo', changed, 1, 'Cleared')).json.version, 2)
        const reset = await server.call('demo/reset', 'POST', { version: 2 })
        assert.equal(reset.status, 200)
        assert.equal(reset.json.version, 3)
        assert.equal(reset.json.db.profile.business, 'Greenfield Agro')
        assert.ok(reset.json.db.entries.length > 100)
        assert.deepEqual((await server.read('demo')).db, reset.json.db)
        assert.equal((await server.history('demo'))[0].label, 'Demo data reset')
        assert.equal((await server.call('demo/reset', 'POST', { version: 2 })).status, 409)
        // Workspaces keep separate histories.
        assert.equal((await server.history('demo')).length, 3)
      } finally {
        await server.stop()
      }
    }),
  )

  test(
    'history is capped by total size as well as count, keeping at least the newest 5',
    workspace(async (dir) => {
      // A history table from before the size column, with one oversized legacy snapshot.
      const old = new DatabaseSync(join(dir, 'ledger.sqlite'))
      old.exec(`CREATE TABLE history (
        name TEXT NOT NULL, version INTEGER NOT NULL, saved_at TEXT NOT NULL, label TEXT NOT NULL,
        entries INTEGER NOT NULL, ledger TEXT NOT NULL, PRIMARY KEY (name, version))`)
      old.exec(
        'CREATE TABLE workspaces (name TEXT PRIMARY KEY, version INTEGER NOT NULL, ledger TEXT NOT NULL)',
      )
      const legacy = JSON.stringify({ ...blank(), profile: { ...blank().profile, address: 'é'.repeat(250) } })
      old.prepare('INSERT INTO workspaces VALUES (?,?,?)').run('business', 1, legacy)
      old.prepare('INSERT INTO history VALUES (?,?,?,?,?,?)').run('business', 1, 'x', 'Old', 0, legacy)
      old.close()
      const ledger = demo()
      const size = Buffer.byteLength(JSON.stringify(ledger))
      // Room for exactly 8 demo-sized snapshots.
      const server = await start(dir, { HISTORY_BYTES: String(size * 8 + 10) })
      const check = new DatabaseSync(join(dir, 'ledger.sqlite'))
      try {
        const legacyRow = check.prepare('SELECT size FROM history WHERE version=1').get()
        assert.equal(legacyRow.size, Buffer.byteLength(legacy)) // backfilled in bytes, not characters
        let version = 1
        for (let i = 0; i < 12; i++)
          version = (await server.save('business', ledger, version, 'Save ' + i)).json.version
        let versions = await server.history('business')
        assert.deepEqual(
          versions.map((v) => v.version),
          [13, 12, 11, 10, 9, 8, 7, 6],
        )
        const total = check.prepare('SELECT SUM(size) AS n FROM history WHERE name=?').get('business').n
        assert.ok(total <= size * 8 + 10)
        // Once the newest 5 alone exceed the budget, exactly those 5 are kept.
        const big = demo()
        big.entries.forEach((e) => (e.note = 'n'.repeat(500)))
        for (let i = 0; i < 3; i++)
          version = (await server.save('business', big, version, 'Big ' + i)).json.version
        versions = await server.history('business')
        assert.ok(Buffer.byteLength(JSON.stringify(big)) * 3 + size * 2 > size * 8 + 10)
        assert.deepEqual(
          versions.map((v) => v.version),
          [16, 15, 14, 13, 12],
        )
        // Workspaces are capped independently.
        assert.equal((await server.history('demo')).length, 1)
      } finally {
        check.close()
        await server.stop()
      }
    }),
  )

  test(
    'a data file from before version history migrates transparently',
    workspace(async (dir) => {
      const old = new DatabaseSync(join(dir, 'ledger.sqlite'))
      old.exec(
        'CREATE TABLE workspaces (name TEXT PRIMARY KEY, version INTEGER NOT NULL, ledger TEXT NOT NULL)',
      )
      const business = demo()
      business.profile.business = 'Legacy trading'
      const insert = old.prepare('INSERT INTO workspaces VALUES (?,?,?)')
      insert.run('business', 7, JSON.stringify(business))
      insert.run('demo', 3, JSON.stringify(demo()))
      old.close()

      let server = await start(dir)
      try {
        const current = await server.read('business')
        assert.equal(current.version, 7)
        assert.deepEqual(current.db, business)
        const versions = await server.history('business')
        assert.deepEqual(
          versions.map((v) => [v.version, v.label, v.entries, v.current]),
          [[7, 'Earliest saved version', business.entries.length, true]],
        )
        assert.equal((await server.history('demo'))[0].version, 3)
        const next = { ...business, profile: { ...business.profile, business: 'Renamed' } }
        assert.equal((await server.save('business', next, 7, 'Renamed')).json.version, 8)
        await server.stop()
        // A second start must not duplicate or reseed history.
        server = await start(dir)
        assert.deepEqual(
          (await server.history('business')).map((v) => [v.version, v.label]),
          [
            [8, 'Renamed'],
            [7, 'Earliest saved version'],
          ],
        )
        const undo = await server.restore('business', 8, 7)
        assert.equal(undo.json.version, 9)
        assert.deepEqual(undo.json.db, business)
      } finally {
        await server.stop()
      }
    }),
  )
})
