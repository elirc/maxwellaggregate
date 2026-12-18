import React, { useState } from 'react'
import {
  Plus,
  ArrowRightLeft,
  PackageMinus,
  Pencil,
  ChevronRight,
  ArrowRight,
  Warehouse,
  Download,
  Upload,
  Printer,
  FileText,
  HandCoins,
  Trash2,
} from 'lucide-react'
import { today, id, displayDate, sum, money, types, validate, day } from '../ledger'
import { references } from '../insights'
import { Aging, PriceTable, ProductPrices, VersionHistory } from '../Features'
import { Outstanding, Movements, exportTrades, plural } from '../Features'
import {
  Modal,
  Submit,
  Select,
  useApp,
  weight,
  Summary,
  Status,
  Export,
  Filter,
  Transactions,
  NewTrade,
  matches,
  Empty,
  download,
} from '../ui'

export function Settings() {
  const { db, save, workspace, switchTo, busy, fail } = useApp(),
    [file, setFile] = useState(null)
  async function read(e) {
    setFile(null)
    const chosen = e.target.files[0]
    // Clear the input so choosing the same file again after Cancel still triggers a change.
    e.target.value = ''
    if (!chosen) return
    try {
      const data = JSON.parse(await chosen.text())
      validate(data)
      setFile(data)
      fail('')
    } catch {
      fail('Select a valid CropLedger backup.')
    }
  }
  return (
    <>
      <h1>Settings</h1>
      <article className="card padded">
        <h2>Business profile</h2>
        <form
          key={JSON.stringify(db.profile)}
          onSubmit={(e) => {
            e.preventDefault()
            const profile = Object.fromEntries(
              [...new FormData(e.target)].map(([k, v]) => [k, v.trim()]),
            )
            save({ ...db, profile }, 'Profile updated')
          }}
        >
          <div className="fields">
            {Object.entries({
              business: 'Business name',
              name: 'Your name',
              phone: 'Phone',
              address: 'Address',
            }).map(([k, label]) => (
              <label key={k}>
                {label}
                <input
                  name={k}
                  defaultValue={db.profile[k]}
                  required={k === 'name' || k === 'business'}
                  maxLength={k === 'phone' ? 40 : k === 'address' ? 250 : 80}
                />
              </label>
            ))}
          </div>
          <button disabled={busy} className="btn primary">
            Save changes
          </button>
        </form>
      </article>
      <article className="card padded">
        <h2>{workspace === 'demo' ? 'Demo workspace' : 'Business workspace'}</h2>
        <p>
          Business and sample records are stored separately on this computer. Currency is Nigerian naira.
          Dates use West Africa Time.
        </p>
        <button className="btn" onClick={() => switchTo(workspace === 'demo' ? 'business' : 'demo')}>
          Switch to {workspace === 'demo' ? 'my business' : 'demo'}
          <ArrowRight />
        </button>
      </article>
      <article className="card padded">
        <h2>Backup and restore</h2>
        <p>Keep a private backup of this workspace before changing devices.</p>
        <div className="actions">
          <button className="btn" onClick={() => download(workspace, JSON.stringify(db))}>
            <Download />
            Download backup
          </button>
          <label className="btn">
            <Upload />
            Choose backup
            <input className="fileInput" type="file" accept=".json" onChange={read} />
          </label>
        </div>
        {file && (
          <div className="confirm">
            <p>
              Replace all records in this workspace with {file.profile.business} (
              {plural(file.entries.length, 'transaction')})? The current records stay available under
              Version history.
            </p>
            <div className="actions">
              <button className="btn" onClick={() => setFile(null)}>
                Cancel
              </button>
              <button
                className="btn danger"
                disabled={busy}
                onClick={() => save(file, 'Backup restored', { reset: true })}
              >
                Replace workspace
              </button>
            </div>
          </div>
        )}
      </article>
      <VersionHistory />
    </>
  )
}
