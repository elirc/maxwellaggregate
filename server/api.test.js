import test from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdtempSync, unlinkSync, rmdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { once } from 'node:events'
import { demo } from './demo.js'
import { validate } from '../src/ledger.js'

test('SQLite persists writes, isolates workspaces, blocks stale saves and rejects overdrafts', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'crop-ledger-'))
  const port = 23000 + Math.floor(Math.random() * 15000)
  const base = 'http://127.0.0.1:' + port + '/api/'
  async function start() {
    const child = spawn(process.execPath, [process.env.TEST_SERVER || 'server/index.js'], {
      windowsHide: true,
      env: { ...process.env, DATA_DIR: dir, PORT: String(port) },
      stdio: ['ignore', 'pipe', 'inherit'],
    })
    await Promise.race([
      once(child.stdout, 'data'),
      once(child, 'exit').then(() => {
        throw Error('Failed to start')
      }),
    ])
    return child
  }
  async function stop(child) {
    const done = once(child, 'exit')
    child.kill()
    await done
  }
  const read = async (key) => (await fetch(base + key)).json()
  const save = (db, version) =>
    fetch(base + 'business', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ db, version }),
    })
  let server = await start()
  try {
    const { version, db: empty } = await read('business')
    assert.equal(empty.entries.length, 0)
    const db = demo()
    db.profile.business = 'Test trading'
    assert.equal((await save(db, version)).status, 200)
    assert.equal((await save(empty, version)).status, 409)
    db.entries.at(-1).units = 900000000
    assert.equal((await save(db, version + 1)).status, 400)
    await stop(server)
    server = await start()
    const saved = await read('business')
    assert.equal(saved.db.profile.business, 'Test trading')
    assert.equal(validate(saved.db).stock[0].qty, 9000000)
    assert.notEqual((await read('demo')).db.profile.business, 'Test trading')
  } finally {
    if (!server.killed) await stop(server)
    unlinkSync(join(dir, 'ledger.sqlite'))
    rmdirSync(dir)
  }
})
