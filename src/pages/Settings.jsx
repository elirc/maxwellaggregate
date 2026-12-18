import React, { useEffect, useState } from 'react'
import { ArrowRight, Download, Upload, Sun, Moon, Monitor, FolderOpen } from 'lucide-react'
import { displayDate, validate, normalize } from '../ledger'
import { VersionHistory, plural, savedAt } from '../Features'
import { useApp, download } from '../ui'

const profileFields = {
  business: ['Business name', 80],
  name: ['Your name', 80],
  phone: ['Phone', 40],
  address: ['Address', 250],
  bank: ['Bank and payment details', 250],
}

function Appearance() {
  const { theme = 'system', setTheme } = useApp()
  const options = [
    ['light', 'Light', Sun],
    ['dark', 'Dark', Moon],
    ['system', 'Match this device', Monitor],
  ]
  return (
    <article className="card padded">
      <fieldset className="appearance">
        <legend>
          <h2>Appearance</h2>
        </legend>
        <p>Dark suits low light and saves battery on some screens. Printouts are always light.</p>
        <div className="choices">
          {options.map(([value, label, Icon]) => (
            <label key={value} className={theme === value ? 'chosen' : ''}>
              <input
                type="radio"
                name="theme"
                value={value}
                checked={theme === value}
                onChange={() => setTheme?.(value)}
              />
              <Icon aria-hidden="true" />
              {label}
            </label>
          ))}
        </div>
      </fieldset>
    </article>
  )
}

const size = (bytes) =>
  bytes >= 1048576 ? (bytes / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(bytes / 1024)) + ' KB'

// Daily copies the server writes to DATA_DIR/backups. They can only be listed here; restoring one
// goes through "Restore from backup…" like any other backup file.
function AutoBackups() {
  const { workspace, version } = useApp()
  const [state, setState] = useState(null)
  useEffect(() => {
    let live = true
    fetch('/api/' + workspace + '/backups', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
      .then((v) => live && setState(v))
      .catch((status) => live && setState({ error: status === 404 ? 'missing' : 'failed' }))
    return () => {
      live = false
    }
  }, [workspace, version])
  return (
    <article className="card padded">
      <h2>Automatic backups</h2>
      <p>
        CropLedger saves a copy of this workspace on this computer every day you use it, keeping the
        last 14 days and one copy for each of the last 12 months. These copies stay on this computer
        only. They are not online and they do not protect you if the computer is lost or damaged, so
        also download a backup to a flash drive or another device regularly.
      </p>
      {!state ? (
        <p className="hint">Loading…</p>
      ) : state.error ? (
        <p className="hint">
          {state.error === 'missing'
            ? 'Automatic backups are not available on this version of the CropLedger server.'
            : 'The list of automatic backups could not be loaded. Refresh and try again.'}
        </p>
      ) : (
        <>
          <p className="folder">
            <FolderOpen aria-hidden="true" />
            <span>
              Folder: <code>{state.dir}</code>
            </span>
          </p>
          {state.backups?.length ? (
            <ul className="backups">
              {state.backups.map((b) => (
                <li key={b.file}>
                  <span>
                    {b.date ? displayDate(b.date) : b.file}
                    <small>{b.file}</small>
                  </span>
                  <span>{size(b.size || 0)}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="hint">No automatic backup yet. The first one is made today.</p>
          )}
          <p className="hint">
            To go back to one of these, choose <strong>Restore from backup…</strong> above and pick the
            file from this folder.
          </p>
        </>
      )}
    </article>
  )
}

export function Settings() {
  const { db, save, workspace, switchTo, busy, fail } = useApp(),
    [file, setFile] = useState(null)
  async function read(e) {
    setFile(null)
    const chosen = e.target.files[0]
    // Clear the input so choosing the same file again after Cancel still triggers a change.
    e.target.value = ''
    if (!chosen) return
    let data
    try {
      data = JSON.parse(await chosen.text())
    } catch {
      return fail('This file is not a CropLedger backup. Choose a .json file made by Download backup.')
    }
    try {
      // Downloads made by this version carry { backup: { workspace, exported } }; normalize() drops
      // that key, so read it first. Older backups and the automatic daily copies have none.
      const meta = data && typeof data.backup === 'object' && data.backup ? data.backup : null
      data = normalize(data)
      validate(data)
      setFile({ data, meta })
      fail('')
    } catch (error) {
      // validate() names the real problem, e.g. a negative stock balance or a missing product.
      fail('This backup cannot be restored: ' + (error.message || 'it is not a valid CropLedger backup.'))
    }
  }
  const mine = workspace !== 'demo'
  return (
    <>
      <h1>Settings</h1>
      <article className="card padded">
        <h2>Business profile</h2>
        <p className="hint">
          Printed on receipts, statements and reports. Bank and payment details tell buyers where to
          pay.
        </p>
        <form
          key={JSON.stringify(db.profile)}
          onSubmit={(e) => {
            e.preventDefault()
            const profile = Object.fromEntries(
              [...new FormData(e.target)].map(([k, v]) => [k, v.trim()]),
            )
            save({ ...db, profile: { ...db.profile, ...profile } }, 'Profile updated')
          }}
        >
          <div className="fields">
            {Object.entries(profileFields).map(([k, [label, max]]) => (
              <label key={k} className={k === 'bank' ? 'full' : ''}>
                {label}
                {k === 'bank' && <small className="hint"> (optional)</small>}
                <input
                  name={k}
                  type={k === 'phone' ? 'tel' : 'text'}
                  defaultValue={db.profile[k] || ''}
                  required={k === 'name' || k === 'business'}
                  maxLength={max}
                  placeholder={
                    k === 'bank'
                      ? 'e.g. GTBank · 0123456789 · Greenfield Agro Ltd'
                      : k === 'phone'
                        ? '0803 123 4567'
                        : undefined
                  }
                />
              </label>
            ))}
          </div>
          <button disabled={busy} className="btn primary">
            Save changes
          </button>
        </form>
      </article>
      <Appearance />
      <article className="card padded">
        <h2>{mine ? 'My business' : 'Demo workspace'}</h2>
        <p>
          {mine
            ? 'You are working in your own records.'
            : 'You are looking at sample records. Nothing you change here affects your own business.'}{' '}
          Sample records and your business records are stored separately on this computer. Currency is
          Nigerian naira. Dates use West Africa Time.
        </p>
        <button className="btn" onClick={() => switchTo(mine ? 'demo' : 'business')}>
          Switch to {mine ? 'the demo workspace' : 'My business'}
          <ArrowRight aria-hidden="true" />
        </button>
      </article>
      <article className="card padded">
        <h2>Backup and restore</h2>
        <p>
          A backup file holds everything in this workspace: trades, payments, expenses, contacts and
          settings. Download one every week and keep it on a flash drive or another device. You also
          need it to move CropLedger to another computer. Keep it private.
        </p>
        <div className="actions">
          <button
            className="btn"
            onClick={() =>
              download(
                workspace,
                JSON.stringify({
                  ...db,
                  backup: { app: 'CropLedger', workspace, exported: new Date().toISOString() },
                }),
              )
            }
          >
            <Download aria-hidden="true" />
            Download backup
          </button>
          <label className="btn">
            <Upload aria-hidden="true" />
            Restore from backup…
            <input className="fileInput" type="file" accept=".json,application/json" onChange={read} />
          </label>
        </div>
        {file && (
          <div className="confirm" role="alertdialog" aria-labelledby="restore-question">
            {file.meta?.workspace === 'demo' && mine && (
              <p className="note warn">
                <strong>This backup holds the demo workspace’s sample records.</strong> Restoring it
                replaces your own business records with sample data.
              </p>
            )}
            {file.meta?.workspace === 'business' && !mine && (
              <p className="note warn">
                This backup was made from My business. Restoring it here puts your own records in the
                demo workspace. To restore your business, switch to My business first.
              </p>
            )}
            <p id="restore-question">
              Replace all records in this workspace with {file.data.profile.business} (
              {plural(file.data.entries.length, 'transaction')}
              {file.data.expenses?.length ? ', ' + plural(file.data.expenses.length, 'expense') : ''}
              {file.meta?.exported ? ', saved ' + savedAt(file.meta.exported) : ''})? The current
              records stay available under Version history.
            </p>
            <div className="actions">
              <button className="btn" autoFocus onClick={() => setFile(null)}>
                Cancel
              </button>
              <button
                className="btn danger"
                disabled={busy}
                onClick={() => save(file.data, 'Backup restored', { reset: true })}
              >
                Replace workspace
              </button>
            </div>
          </div>
        )}
      </article>
      <AutoBackups />
      <VersionHistory />
    </>
  )
}
