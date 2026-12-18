// Contact statements, bulk payments, aging, price insights and version history (agent F).
import React, { useEffect, useRef, useState } from 'react'
import { Printer, HandCoins, History as Clock, RotateCcw, ArrowRight } from 'lucide-react'
import { ChevronRight } from 'lucide-react'
import { today, id, displayDate, sum, money } from './ledger'
import { aging, statement, priceStats, allocatePayment } from './insights'
import { Modal, useApp, Summary, Empty, Kind, weight, quantity } from './ui'
import './features.css'

export const toKobo = (n) => Math.round(Number(n) * 100)
// Per-kg prices are kobo per kg; show a dash when there is no data.
export const perKg = (k) => (k ? money(k) + '/kg' : '—')
const contactOf = (db, item) => db.contacts.find((c) => c.id === item?.id) || item
// "1 transaction", "3 transactions".
export const plural = (n, word) => n + ' ' + word + (n === 1 ? '' : 's')
// Where a trade happened; transfers read "From → To".
export const route = (r) => r.location.name + (r.destination ? ' → ' + r.destination.name : '')

// CSV rows for trades. Fields that do not apply stay blank rather than 0: transfers and losses have
// no price, total, transport or payments; purchases have no FIFO cost; only sales have gross profit.
export const exportTrades = (rows) =>
  rows.map((r) => {
    const trade = r.type === 'Purchase' || r.type === 'Sale'
    const naira = (k, show = trade) => (show ? k / 100 : '')
    return {
      ID: r.ref,
      Date: r.date,
      Type: r.type,
      Product: r.item.name,
      Warehouse: r.location.name,
      Destination: r.destination?.name || '',
      Partner: r.person?.name || '',
      Quantity: r.units / 1000,
      Unit: r.unit,
      'Weight (kg)': r.qty / 1000,
      'Price (NGN)': naira(r.rate),
      'Total (NGN)': naira(r.value),
      'Transport (NGN)': naira(r.fee),
      'Paid (NGN)': naira(r.paid),
      'Due (NGN)': naira(r.due),
      'FIFO cost (NGN)': naira(r.cost, r.type !== 'Purchase'),
      'Gross profit (NGN)': naira(r.profit, r.type === 'Sale'),
      Sources: r.sources
        .map((l) => l.source.ref + ' ' + (l.source.person?.name || '') + ' ' + weight(l.qty))
        .join(' / '),
      Notes: r.note,
    }
  })

// Shows the first `size` rows with a toggle for the rest.
function useMore(rows, size = 12) {
  const [all, setAll] = useState(false)
  const shown = all ? rows : rows.slice(0, size)
  const toggle =
    rows.length > size ? (
      <div className="pagination">
        <button className="link" onClick={() => setAll(!all)}>
          {all ? 'Show fewer' : 'Show all ' + rows.length}
        </button>
      </div>
    ) : null
  return [shown, toggle]
}

// Unpaid trades with what is still owed, newest first.
export function Outstanding({ rows }) {
  const { open } = useApp()
  const [shown, toggle] = useMore(rows)
  if (!rows.length) return <Empty>Nothing outstanding from this period</Empty>
  return (
    <>
      <div className="scroll">
        <table className="dueTable">
          <thead>
            <tr>
              <th>Transaction</th>
              <th>Partner</th>
              <th className="mHideCol">Date</th>
              <th className="num mHideCol">Total</th>
              <th className="num mHideCol">Paid</th>
              <th className="num">Outstanding</th>
              <th>
                <span className="sr">Open</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {shown.map((r) => (
              <tr key={r.id} onClick={() => open('detail', { row: r })}>
                <td>
                  <button
                    className="plain"
                    aria-label={`Open ${r.type.toLowerCase()} ${r.ref}, ${money(r.due)} outstanding`}
                  >
                    <strong>{r.ref}</strong>
                  </button>
                  <small className="sub">
                    {r.type} · {r.item.name}
                    <span className="mOnlyInline"> · {displayDate(r.date)}</span>
                  </small>
                </td>
                <td>{r.person?.name}</td>
                <td className="mHideCol">{displayDate(r.date)}</td>
                <td className="num mHideCol">{money(r.value)}</td>
                <td className="num mHideCol">{money(r.paid)}</td>
                <td className="num">
                  <strong>{money(r.due)}</strong>
                </td>
                <td>
                  <ChevronRight size={16} />
                </td>
              </tr>
            ))}
            <tr className="totalRow">
              <td colSpan={2}>Total · {plural(rows.length, 'trade')}</td>
              <td className="mHideCol" />
              <td className="num mHideCol">{money(sum(rows, (r) => r.value))}</td>
              <td className="num mHideCol">{money(sum(rows, (r) => r.paid))}</td>
              <td className="num">
                <strong>{money(sum(rows, (r) => r.due))}</strong>
              </td>
              <td />
            </tr>
          </tbody>
        </table>
      </div>
      {toggle}
    </>
  )
}

// Transfers and losses, with the route of each transfer.
export function Movements({ rows }) {
  const { open } = useApp()
  const [shown, toggle] = useMore(rows)
  if (!rows.length) return <Empty>No transfers or losses recorded</Empty>
  return (
    <>
      <div className="scroll">
        <table>
          <thead>
            <tr>
              <th>Type</th>
              <th>Product</th>
              <th>Warehouse</th>
              <th>Quantity</th>
              <th>Date</th>
              <th>
                <span className="sr">Open</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {shown.map((r) => (
              <tr key={r.id} onClick={() => open('detail', { row: r })}>
                <td>
                  <button
                    className="plain"
                    aria-label={`Open ${r.type.toLowerCase()} ${r.ref}, ${r.item.name}, ${route(r)}`}
                  >
                    <Kind type={r.type} />
                  </button>
                </td>
                <td>
                  <strong>{r.item.name}</strong>
                </td>
                <td>{route(r)}</td>
                <td>{quantity(r)}</td>
                <td>{displayDate(r.date)}</td>
                <td>
                  <ChevronRight size={16} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {toggle}
    </>
  )
}

// Friendly West Africa Time timestamp, e.g. "Today, 14:05" or "12 Dec 2026, 09:30".
export function savedAt(iso) {
  const at = new Date(iso)
  if (Number.isNaN(at.getTime())) return ''
  const wat = (d) => new Date(d.getTime() + 3600000).toISOString().slice(0, 10)
  const time = at.toLocaleTimeString('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Africa/Lagos',
  })
  const now = Date.now()
  if (wat(at) === wat(new Date(now))) return 'Today, ' + time
  if (wat(at) === wat(new Date(now - 86400000))) return 'Yesterday, ' + time
  return displayDate(wat(at)) + ', ' + time
}

export function Statement({ item }) {
  const { db, rows, open } = useApp()
  const contact = contactOf(db, item)
  const s = statement(rows, contact.id)
  const buyer = contact.role === 'Buyer'
  return (
    <Modal title={'Statement · ' + contact.name} wide>
      <div className="statement">
        <div className="receipt">
          <h2>{db.profile.business}</h2>
          {db.profile.address} {db.profile.phone}
        </div>
        <div className="pair">
          <span>{[contact.role, contact.phone, contact.address].filter(Boolean).join(' · ')}</span>
          <span>As of {displayDate(today())}</span>
        </div>
        <h1>{contact.name}</h1>
        <Summary
          items={[
            [buyer ? 'Total sales' : 'Total purchases', money(s.totalTrades)],
            ['Total paid', money(s.totalPayments)],
            [buyer ? 'Balance to collect' : 'Balance to pay', money(s.balance)],
          ]}
        />
        {s.lines.length ? (
          <div className="scroll">
            <table>
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Details</th>
                  <th className="num mHideCol">{buyer ? 'Sale' : 'Purchase'}</th>
                  <th className="num mHideCol">Payment</th>
                  <th className="num">Balance</th>
                </tr>
              </thead>
              <tbody>
                {s.lines.map((l, i) => (
                  <tr key={i}>
                    <td>{displayDate(l.date)}</td>
                    <td>
                      <strong>{l.kind === 'Payment' ? 'Payment' : l.ref}</strong>
                      <small className="sub">{l.description}</small>
                      <span className="stmtAmt">
                        {l.debit ? '+ ' + money(l.debit) : '− ' + money(l.credit)}
                      </span>
                    </td>
                    <td className="num mHideCol">{l.debit ? money(l.debit) : ''}</td>
                    <td className="num mHideCol">{l.credit ? money(l.credit) : ''}</td>
                    <td className="num">
                      <strong>{money(l.balance)}</strong>
                    </td>
                  </tr>
                ))}
                <tr className="totalRow">
                  <td colSpan={2}>Totals</td>
                  <td className="num mHideCol">
                    <strong>{money(s.totalTrades)}</strong>
                  </td>
                  <td className="num mHideCol">
                    <strong>{money(s.totalPayments)}</strong>
                  </td>
                  <td className="num">
                    <strong>{money(s.balance)}</strong>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        ) : (
          <Empty>No trades with {contact.name} yet</Empty>
        )}
      </div>
      <div className="actions end">
        {s.balance > 0 && (
          <button className="btn" onClick={() => open('contactPayment', { item: contact })}>
            <HandCoins />
            {buyer ? 'Receive payment' : 'Record payment'}
          </button>
        )}
        <button className="btn primary" disabled={!s.lines.length} onClick={() => window.print()}>
          <Printer />
          Print statement
        </button>
      </div>
    </Modal>
  )
}

export function ContactPayment({ item }) {
  const { db, rows, save, busy, fail, open } = useApp()
  const contact = contactOf(db, item)
  const buyer = contact.role === 'Buyer'
  const [amount, setAmount] = useState(''),
    [date, setDate] = useState(today())
  const openTrades = rows.filter((r) => r.contact === contact.id && r.due > 0)
  const outstanding = sum(openTrades, (r) => r.due)
  const payable = sum(
    openTrades.filter((r) => r.date <= date),
    (r) => r.due,
  )
  const later = openTrades.length - openTrades.filter((r) => r.date <= date).length
  let plan = [],
    problem = ''
  if (amount !== '' && date)
    try {
      plan = allocatePayment(rows, contact.id, toKobo(amount), date)
    } catch (e) {
      problem = e.message
    }
  const byId = new Map(rows.map((r) => [r.id, r]))
  async function submit(e) {
    e.preventDefault()
    if (!plan.length) return fail(problem || 'Enter the payment amount.')
    const next = {
      ...db,
      entries: db.entries.map((t) => {
        const part = plan.find((p) => p.entry === t.id)
        return part ? { ...t, payments: [...t.payments, { id: id(), amount: part.amount, date }] } : t
      }),
    }
    const paid = sum(plan, (p) => p.amount)
    const ok = await save(
      next,
      (buyer ? 'Payment received from ' : 'Payment to ') + contact.name + ' · ' + money(paid),
    )
    if (ok) open('person', { item: contact })
  }
  return (
    <Modal title={(buyer ? 'Receive payment' : 'Record payment') + ' · ' + contact.name}>
      <Summary
        items={[
          ['Outstanding', money(outstanding)],
          ['Open trades', openTrades.length],
        ]}
      />
      {outstanding ? (
        <form onSubmit={submit}>
          <div className="fields">
            <label>
              Amount (₦)
              <input
                type="number"
                inputMode="decimal"
                min=".01"
                step=".01"
                max={payable / 100}
                required
                autoFocus
                value={amount}
                onWheel={(e) => e.currentTarget.blur()}
                onChange={(e) => setAmount(e.target.value)}
              />
            </label>
            <label>
              Date
              <input
                type="date"
                required
                max={today()}
                value={date}
                onChange={(e) => setDate(e.target.value)}
              />
            </label>
          </div>
          <div className="pair">
            <span className="hint">
              Applied to the oldest open trades first.
              {later ? ` ${later} trade${later > 1 ? 's' : ''} dated after this payment excluded.` : ''}
            </span>
            {payable > 0 && (
              <button type="button" className="link" onClick={() => setAmount(String(payable / 100))}>
                Pay all {money(payable)}
              </button>
            )}
          </div>
          {plan.length > 0 && (
            <div className="allocation">
              <h3>Allocation preview</h3>
              {plan.map((p) => {
                const r = byId.get(p.entry)
                return (
                  <div key={p.entry} className="pair line">
                    <span>
                      {r.ref} · {r.item.name}
                      <small className="sub">
                        {displayDate(r.date)} · due {money(r.due)}
                        {p.amount < r.due ? ' · ' + money(r.due - p.amount) + ' left' : ' · settled'}
                      </small>
                    </span>
                    <b>{money(p.amount)}</b>
                  </div>
                )
              })}
            </div>
          )}
          {problem && amount !== '' && <div className="note warn">{problem}</div>}
          <div className="actions end">
            <button type="button" className="btn" onClick={() => open('person', { item: contact })}>
              Back
            </button>
            <button className="btn primary" disabled={busy || !plan.length}>
              {busy ? 'Saving…' : 'Save ' + (plan.length > 1 ? plan.length + ' payments' : 'payment')}
            </button>
          </div>
        </form>
      ) : (
        <Empty>Nothing outstanding with {contact.name}</Empty>
      )}
    </Modal>
  )
}

function AgingCard({ title, data, empty }) {
  const { open } = useApp()
  const labels = ['0–30 days', '31–60 days', '61–90 days', 'Over 90 days']
  return (
    <article className="card">
      <div className="cardHead">
        <h2>{title}</h2>
        <strong>{money(data.total)}</strong>
      </div>
      <div className="buckets">
        {labels.map((k, i) => (
          <div key={k} className={i === 3 && data.buckets[3] ? 'late' : ''}>
            <span>{k}</span>
            <strong>{money(data.buckets[i])}</strong>
          </div>
        ))}
      </div>
      {data.contacts.length ? (
        <div className="agingList">
          {data.contacts.map((c) => (
            <button
              key={c.contact.id}
              className="result"
              onClick={() => open('person', { item: c.contact })}
            >
              <span>
                {c.contact.name}
                <small>
                  Oldest {displayDate(c.oldest)}
                  {c.buckets[3] ? ' · ' + money(c.buckets[3]) + ' over 90 days' : ''}
                </small>
              </span>
              {money(c.total)}
              <ArrowRight />
            </button>
          ))}
        </div>
      ) : (
        <Empty>{empty}</Empty>
      )}
    </article>
  )
}

export function Aging() {
  const { rows } = useApp()
  const a = aging(rows, today())
  return (
    <section className="aging">
      <div className="toolbar">
        <div>
          <h2>Aging of balances</h2>
          <p>Unpaid amounts by days since the trade date, as of today</p>
        </div>
      </div>
      <div className="agingGrid">
        <AgingCard title="To collect from buyers" data={a.receivable} empty="No buyer owes you" />
        <AgingCard title="To pay suppliers" data={a.payable} empty="You owe no supplier" />
      </div>
    </section>
  )
}

export function PriceTable({ from, to }) {
  const { db, rows } = useApp()
  const list = db.products
    .map((p) => ({ p, s: priceStats(rows, p.id, from, to) }))
    .filter(({ s }) => s.boughtQty || s.soldQty)
  return (
    <article className="card">
      <div className="cardHead">
        <h2>Prices per kg</h2>
      </div>
      {list.length ? (
        <div className="scroll">
          <table>
            <thead>
              <tr>
                <th>Product</th>
                <th className="num">Bought</th>
                <th className="num">Avg buy</th>
                <th className="num">Sold</th>
                <th className="num">Avg sell</th>
                <th className="num">Margin</th>
                <th className="num">Last buy</th>
                <th className="num">Last sell</th>
              </tr>
            </thead>
            <tbody>
              {list.map(({ p, s }) => (
                <tr key={p.id}>
                  <td>
                    <strong>{p.name}</strong>
                  </td>
                  <td className="num">{s.boughtQty ? (s.boughtQty / 1000).toLocaleString('en-NG') + ' kg' : '—'}</td>
                  <td className="num">{perKg(s.avgBuy)}</td>
                  <td className="num">{s.soldQty ? (s.soldQty / 1000).toLocaleString('en-NG') + ' kg' : '—'}</td>
                  <td className="num">{perKg(s.avgSell)}</td>
                  <td className={'num' + (s.margin < 0 ? ' red' : '')}>
                    {s.avgBuy && s.avgSell ? <strong>{perKg(s.margin)}</strong> : '—'}
                  </td>
                  <td className="num">{perKg(s.lastBuy)}</td>
                  <td className="num">{perKg(s.lastSell)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <Empty>No purchases or sales in this period</Empty>
      )}
      <p className="padded hint">
        Averages are weighted by weight and exclude transport. Margin compares the average sale and
        purchase prices in the period, not FIFO batch costs.
      </p>
    </article>
  )
}

export function ProductPrices({ item }) {
  const { rows } = useApp()
  const s = priceStats(rows, item.id)
  if (!s.boughtQty && !s.soldQty) return null
  return (
    <>
      <h3>Prices per kg</h3>
      <Summary
        items={[
          ['Avg buy', perKg(s.avgBuy)],
          ['Avg sell', perKg(s.avgSell)],
          ['Margin', s.avgBuy && s.avgSell ? perKg(s.margin) : '—'],
          ['Last buy', perKg(s.lastBuy)],
          ['Last sell', perKg(s.lastSell)],
        ]}
      />
    </>
  )
}

async function post(path, body) {
  const res = await fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  const json = await res.json().catch(() => ({}))
  if (!res.ok) throw Error(json.error || 'The request failed. Refresh and try again.')
  return json
}

// Version history with restore, plus the demo reset action. Both create a new server version.
export function VersionHistory() {
  const { workspace = 'demo', version, reload, busy } = useApp()
  const [list, setList] = useState(null),
    [problem, setProblem] = useState(''),
    [done, setDone] = useState(''),
    [confirm, setConfirm] = useState(null),
    [working, setWorking] = useState(false),
    [all, setAll] = useState(false)
  const base = '/api/' + workspace,
    latest = useRef(0)
  function load() {
    // Only the newest request may update the list, so a slow earlier response cannot win.
    const ticket = ++latest.current
    fetch(base + '/history', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((v) => ticket === latest.current && setList(v.versions))
      .catch(
        () =>
          ticket === latest.current &&
          setProblem('Version history is unavailable. Refresh and try again.'),
      )
  }
  useEffect(load, [workspace, version])
  async function current() {
    if (Number.isInteger(version)) return version
    const r = await fetch(base)
    return (await r.json()).version
  }
  async function run(kind, target) {
    setWorking(true)
    setProblem('')
    setDone('')
    try {
      const v = await current()
      if (kind === 'reset') await post('/api/demo/reset', { version: v })
      else await post(base + '/restore', { version: v, target })
      setConfirm(null)
      setDone(kind === 'reset' ? 'Demo data reset.' : 'Restored version ' + target + '.')
      if (reload) await reload()
      else location.reload()
      load()
    } catch (e) {
      setProblem(e.message)
    } finally {
      setWorking(false)
    }
  }
  const shown = list ? (all ? list : list.slice(0, 8)) : []
  return (
    <article className="card padded history">
      <div className="pair">
        <h2>Version history</h2>
        {workspace === 'demo' && confirm !== 'reset' && (
          <button className="btn" disabled={working || busy} onClick={() => setConfirm('reset')}>
            <RotateCcw />
            Reset demo data
          </button>
        )}
      </div>
      <p>
        Every save is kept as a version (the latest 50, fewer for very large ledgers). Restoring copies
        an older version into a new one, so the current records stay in this list.
      </p>
      {confirm === 'reset' && (
        <div className="confirm">
          <p>Replace the demo workspace with fresh sample records? You can restore the current version later.</p>
          <div className="actions">
            <button className="btn" onClick={() => setConfirm(null)}>
              Cancel
            </button>
            <button className="btn danger" disabled={working} onClick={() => run('reset')}>
              {working ? 'Resetting…' : 'Reset demo data'}
            </button>
          </div>
        </div>
      )}
      {done && (
        <div className="note" role="status">
          {done}
        </div>
      )}
      {problem && <div className="error">{problem}</div>}
      {list === null && !problem && <p className="hint">Loading versions…</p>}
      {list?.length === 0 && <Empty>No saved versions yet</Empty>}
      <div className="versions">
        {shown.map((v) => (
          <div key={v.version} className="version">
            <div className="pair">
              <Clock size={17} />
              <span className="grow">
                <b>{v.label || 'Version ' + v.version}</b>
                <small className="sub">
                  Version {v.version} · {savedAt(v.savedAt)} · {plural(v.entries, 'transaction')}
                </small>
              </span>
              {v.current ? (
                <span className="badge Paid">Current</span>
              ) : (
                confirm !== v.version && (
                  <button className="link" disabled={working} onClick={() => setConfirm(v.version)}>
                    Restore
                  </button>
                )
              )}
            </div>
            {confirm === v.version && (
              <div className="confirm">
                <p>
                  Restore version {v.version} from {savedAt(v.savedAt)}? The current records stay
                  available as a version.
                </p>
                <div className="actions">
                  <button className="btn" onClick={() => setConfirm(null)}>
                    Cancel
                  </button>
                  <button
                    className="btn danger"
                    disabled={working}
                    onClick={() => run('restore', v.version)}
                  >
                    {working ? 'Restoring…' : 'Restore version ' + v.version}
                  </button>
                </div>
              </div>
            )}
          </div>
        ))}
      </div>
      {list && list.length > 8 && (
        <button className="link" onClick={() => setAll(!all)}>
          {all ? 'Show fewer' : 'Show all ' + list.length + ' versions'}
        </button>
      )}
    </article>
  )
}
