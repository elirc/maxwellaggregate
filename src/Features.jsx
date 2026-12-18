// Contact statements, bulk payments, ageing, price insights and version history, plus small helpers
// shared by the trade form and the Directory and History pages.
import React, { useEffect, useRef, useState } from 'react'
import { Printer, HandCoins, History as Clock, RotateCcw, ArrowRight } from 'lucide-react'
import { ChevronRight } from 'lucide-react'
import { today, id, displayDate, sum, money, day } from './ledger'
import { aging, statement, priceStats, allocatePayment } from './insights'
import { Modal, useApp, Summary, Empty, Kind, Select, Export, weight, quantity } from './ui'
import './features.css'

// Naira text (as typed) to integer kobo.
export const toKobo = (n) => Math.round(Number(n) * 100)
// Number fields: scrolling over them must not change the value.
export const stopWheel = (e) => e.currentTarget.blur()
// "1 transaction", "3 transactions".
export const plural = (n, word) => n + ' ' + word + (n === 1 ? '' : 's')
// Names compare without case or surrounding spaces, as validate() does.
export const same = (a, b) => String(a).trim().toLowerCase() === String(b).trim().toLowerCase()
// True when another record in list already uses name (contacts: only the same role clashes).
export const nameTaken = (list, name, { except, role } = {}) =>
  list.some((i) => i.id !== except && (!role || i.role === role) && same(i.name, name))
// The message shown for a clash; validate() can only say "This name is already in use."
export const takenMessage = (what, name) =>
  `A ${what} named “${String(name).trim()}” already exists. Select it from the list or use another name.`
// Options for a select, sorted by name.
export const byName = (list) =>
  [...list].sort((a, b) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' }))
// Per-kg prices (kobo per kg) as text; a dash when there is no data.
export const perKgText = (k) => (k ? money(k) + '/kg' : '—')
// Whole naira for lists and tables; statements, receipts and detail views keep kobo.
export const whole = (k) => money(Math.round(k / 100) * 100)
// A muted dash for empty or zero table cells.
export const Nil = () => <span className="nil">—</span>
const kgCell = (k) => (k ? money(k) + '/kg' : <Nil />)
const contactOf = (db, item) => db.contacts.find((c) => c.id === item?.id) || item
// Where a trade happened; transfers read "From → To".
export const route = (r) => r.location.name + (r.destination ? ' → ' + r.destination.name : '')
// Overdue marker for a row (row.overdue comes from calculate(); older builds lack it).
export function Overdue({ row }) {
  if (!row?.overdue) return null
  return (
    <span className="badge Overdue" title={'Due ' + displayDate(row.dueDate)}>
      Overdue
    </span>
  )
}

// CSV rows for trades. Fields that do not apply stay blank rather than 0: transfers and losses have
// no price, total, transport or payments; purchases have no cost of goods; only sales have profit.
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
      'Supplier / Buyer': r.person?.name || '',
      Quantity: r.units / 1000,
      Unit: r.unit,
      'Bag weight (kg)': r.unit === 'bags' ? r.bag : '',
      'Weight (kg)': r.qty / 1000,
      'Price (NGN)': naira(r.rate),
      'Total (NGN)': naira(r.value),
      'Transport (NGN)': naira(r.fee),
      'Paid (NGN)': naira(r.paid),
      'Owed (NGN)': naira(r.due),
      'Due date': (trade && r.dueDate) || '',
      Overdue: r.overdue ? 'Yes' : '',
      'Cost of goods (NGN)': naira(r.cost, r.type !== 'Purchase'),
      'Gross profit (NGN)': naira(r.profit, r.type === 'Sale'),
      'Taken from': r.sources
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
  if (!rows.length) return <Empty>Nothing owed from this period</Empty>
  return (
    <>
      <div className="scroll">
        <table className="dueTable cards">
          <thead>
            <tr>
              <th>Transaction</th>
              <th>Supplier / Buyer</th>
              <th className="mHideCol">Date</th>
              <th className="num mHideCol">Total</th>
              <th className="num mHideCol">Paid</th>
              <th className="num">Owed</th>
              <th>
                <span className="sr">Open</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {shown.map((r) => (
              <tr key={r.id} onClick={() => open('detail', { row: r })}>
                <td className="cardTitle">
                  <button
                    className="plain"
                    aria-label={`Open ${r.type.toLowerCase()} ${r.ref}, ${money(r.due)} owed${r.overdue ? ', overdue' : ''}`}
                  >
                    <strong>{r.ref}</strong>
                  </button>{' '}
                  <Overdue row={r} />
                  <small className="sub">
                    {r.type} · {r.item.name}
                    <span className="mOnlyInline"> · {displayDate(r.date)}</span>
                  </small>
                </td>
                <td data-label="Supplier / Buyer">{r.person?.name}</td>
                <td className="mHideCol nowrap">{displayDate(r.date)}</td>
                <td className="num mHideCol">{money(r.value)}</td>
                <td className="num mHideCol">{money(r.paid)}</td>
                <td className="num" data-label="Owed">
                  <strong>{money(r.due)}</strong>
                </td>
                <td className="cardChevron">
                  <ChevronRight size={16} />
                </td>
              </tr>
            ))}
            <tr className="totalRow">
              <td colSpan={2} className="cardTitle">
                Total · {plural(rows.length, 'trade')}
              </td>
              <td className="mHideCol" />
              <td className="num mHideCol">{money(sum(rows, (r) => r.value))}</td>
              <td className="num mHideCol">{money(sum(rows, (r) => r.paid))}</td>
              <td className="num" data-label="Owed">
                <strong>{money(sum(rows, (r) => r.due))}</strong>
              </td>
              <td className="mHideCol" />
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
        <table className="cards">
          <thead>
            <tr>
              <th>Type</th>
              <th>Product</th>
              <th>Warehouse</th>
              <th className="num">Quantity</th>
              <th>Date</th>
              <th>
                <span className="sr">Open</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {shown.map((r) => (
              <tr key={r.id} onClick={() => open('detail', { row: r })}>
                <td className="cardTitle">
                  <button
                    className="plain"
                    aria-label={`Open ${r.type.toLowerCase()} ${r.ref}, ${r.item.name}, ${route(r)}`}
                  >
                    <Kind type={r.type} />
                  </button>
                </td>
                <td data-label="Product">
                  <strong>{r.item.name}</strong>
                </td>
                <td data-label={r.destination ? 'From → To' : 'Warehouse'}>{route(r)}</td>
                <td className="num" data-label="Quantity">
                  {quantity(r)}
                </td>
                <td className="nowrap" data-label="Date">
                  {displayDate(r.date)}
                </td>
                <td className="cardChevron">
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

// Letterhead for printed documents: logo, business name and contact details.
export function Letterhead({ profile, title, children }) {
  return (
    <div className="docHead">
      <img src="/mark.svg" width="40" height="40" alt="" />
      <div>
        <strong>{profile.business}</strong>
        <small>{[profile.address, profile.phone].filter(Boolean).join(' · ')}</small>
      </div>
      <div className="docTitle">
        <b>{title}</b>
        {children}
      </div>
    </div>
  )
}
// Payment details from Settings (profile.bank), printed on receipts and statements.
export function BankDetails({ profile }) {
  if (!profile?.bank?.trim()) return null
  return (
    <div className="bankDetails">
      <b>Payment details</b>
      <span>{profile.bank}</span>
    </div>
  )
}

// Statement periods as [from, to]; an empty start means since the first record.
const statementPeriods = ['All time', 'This year', 'Last 90 days', 'This month']
function statementPeriod(name) {
  const now = today()
  return {
    'All time': ['', now],
    'This year': [now.slice(0, 4) + '-01-01', now],
    'Last 90 days': [day(now, -89), now],
    'This month': [now.slice(0, 7) + '-01', now],
  }[name]
}

export function Statement({ item }) {
  const { db, rows, open } = useApp()
  const contact = contactOf(db, item)
  const [period, setPeriod] = useState('All time')
  const [from, to] = statementPeriod(period)
  const s = statement(rows, contact.id)
  const buyer = contact.role === 'Buyer'
  const byRef = new Map(rows.map((r) => [r.ref, r]))
  // Lines before the period collapse into an opening balance.
  const before = from ? s.lines.filter((l) => l.date < from) : []
  const opening = before.length ? before[before.length - 1].balance : 0
  const lines = s.lines.filter((l) => (!from || l.date >= from) && l.date <= to)
  const trades = sum(lines, (l) => l.debit),
    payments = sum(lines, (l) => l.credit),
    closing = opening + trades - payments
  const overdue = sum(
    rows.filter((r) => r.contact === contact.id && r.overdue),
    (r) => r.due,
  )
  return (
    <Modal title={'Statement · ' + contact.name} wide>
      <div className="statement">
        <div className="receipt">
          <Letterhead profile={db.profile} title="Account statement">
            <small>
              {from ? displayDate(from) + ' – ' : 'Up to '}
              {displayDate(to)}
            </small>
          </Letterhead>
        </div>
        <div className="pair">
          <span>{[contact.role, contact.phone, contact.address].filter(Boolean).join(' · ')}</span>
          <span>As of {displayDate(today())}</span>
        </div>
        <p className="itemTitle">{contact.name}</p>
        <div className="filters noPrint">
          <label>
            Period
            <Select
              aria-label="Statement period"
              value={period}
              options={statementPeriods}
              onChange={(e) => setPeriod(e.target.value)}
            />
          </label>
        </div>
        <Summary
          items={[
            ...(from ? [['Opening balance', money(opening)]] : []),
            [buyer ? 'Sales' : 'Purchases', money(trades)],
            ['Paid', money(payments)],
            [buyer ? 'Owes you' : 'You owe', money(closing)],
            ...(overdue ? [['Overdue now', money(overdue)]] : []),
          ]}
        />
        {lines.length || from ? (
          <div className="scroll">
            <table>
              <thead>
                <tr>
                  <th className="nowrap">Date</th>
                  <th>Details</th>
                  <th className="num mHideCol">{buyer ? 'Sale' : 'Purchase'}</th>
                  <th className="num mHideCol">Payment</th>
                  <th className="num">Balance</th>
                </tr>
              </thead>
              <tbody>
                {from && (
                  <tr>
                    <td className="nowrap">{displayDate(from)}</td>
                    <td>
                      <strong>Opening balance</strong>
                    </td>
                    <td className="mHideCol" />
                    <td className="mHideCol" />
                    <td className="num">
                      <strong>{money(opening)}</strong>
                    </td>
                  </tr>
                )}
                {lines.map((l, i) => {
                  const row = l.kind === 'Payment' ? null : byRef.get(l.ref)
                  return (
                    <tr key={i}>
                      <td className="nowrap">{displayDate(l.date)}</td>
                      <td>
                        <strong>{l.kind === 'Payment' ? 'Payment · ' + l.ref : l.ref}</strong>{' '}
                        <Overdue row={row} />
                        {l.kind !== 'Payment' && (
                          <small className="sub">
                            {l.description}
                            {row?.dueDate && row.due > 0 ? ' · due ' + displayDate(row.dueDate) : ''}
                          </small>
                        )}
                        <span className="stmtAmt">
                          {l.debit ? '+ ' + money(l.debit) : '− ' + money(l.credit)}
                        </span>
                      </td>
                      <td className="num mHideCol">{l.debit ? money(l.debit) : <Nil />}</td>
                      <td className="num mHideCol">{l.credit ? money(l.credit) : <Nil />}</td>
                      <td className="num">
                        <strong>{money(l.balance)}</strong>
                      </td>
                    </tr>
                  )
                })}
                <tr className="totalRow">
                  <td colSpan={2}>Totals</td>
                  <td className="num mHideCol">
                    <strong>{money(trades)}</strong>
                  </td>
                  <td className="num mHideCol">
                    <strong>{money(payments)}</strong>
                  </td>
                  <td className="num">
                    <strong>{money(closing)}</strong>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        ) : (
          <Empty>No trades with {contact.name} yet</Empty>
        )}
        <BankDetails profile={db.profile} />
      </div>
      <div className="actions end">
        <Export
          name={'Statement-' + contact.name.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '')}
          rows={[
            ...(from
              ? [{ Date: from, Reference: '', Details: 'Opening balance', [buyer ? 'Sale (NGN)' : 'Purchase (NGN)']: '', 'Payment (NGN)': '', 'Balance (NGN)': opening / 100 }]
              : []),
            ...lines.map((l) => ({
              Date: l.date,
              Reference: l.ref,
              Details: l.kind === 'Payment' ? 'Payment' : l.description,
              [buyer ? 'Sale (NGN)' : 'Purchase (NGN)']: l.debit ? l.debit / 100 : '',
              'Payment (NGN)': l.credit ? l.credit / 100 : '',
              'Balance (NGN)': l.balance / 100,
            })),
          ]}
        />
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
  const dated = /^\d{4}-\d\d-\d\d$/.test(date)
  const openTrades = rows.filter((r) => r.contact === contact.id && r.due > 0)
  const outstanding = sum(openTrades, (r) => r.due)
  const eligible = dated ? openTrades.filter((r) => r.date <= date) : []
  const payable = sum(eligible, (r) => r.due)
  // Only meaningful with a date: a blank date would "exclude" every trade.
  const later = dated ? openTrades.length - eligible.length : 0
  let plan = [],
    problem = ''
  if (amount !== '' && dated)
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
          [buyer ? 'Owes you' : 'You owe', money(outstanding)],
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
                max={payable / 100 || undefined}
                required
                autoFocus
                value={amount}
                onWheel={stopWheel}
                onChange={(e) => setAmount(e.target.value)}
              />
              {toKobo(amount) > 0 && <small className="hint">{money(toKobo(amount))}</small>}
            </label>
            <label>
              Date
              <input
                type="date"
                required
                min="1900-01-01"
                max={today()}
                value={date}
                onChange={(e) => setDate(e.target.value)}
              />
            </label>
          </div>
          <div className="pair">
            <span className="hint">
              {dated
                ? 'The oldest trades are paid first.'
                : 'Enter the payment date to see which trades it can pay.'}
              {later ? ` ${plural(later, 'trade')} dated after this payment cannot take it.` : ''}
            </span>
            {payable > 0 && (
              <button type="button" className="link" onClick={() => setAmount(String(payable / 100))}>
                {buyer ? 'Receive all ' : 'Pay all '}
                {money(payable)}
              </button>
            )}
          </div>
          {plan.length > 0 && (
            <div className="allocation">
              <h3>How this payment will be shared</h3>
              {plan.map((p) => {
                const r = byId.get(p.entry)
                return (
                  <div key={p.entry} className="pair line">
                    <span>
                      {r.ref} · {r.item.name} <Overdue row={r} />
                      <small className="sub">
                        {displayDate(r.date)} · owed {money(r.due)}
                        {p.amount < r.due ? ' · ' + money(r.due - p.amount) + ' still owed' : ' · settled'}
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
        <Empty>Nothing owed with {contact.name}</Empty>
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
        <h3>{title}</h3>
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
    <article className="card aging">
      <div className="cardHead">
        <div>
          <h2>Ageing of debts</h2>
          <p className="hint">Amounts still owed, by days since the trade date, as of today</p>
        </div>
      </div>
      <div className="agingGrid">
        <AgingCard title="Buyers owe you" data={a.receivable} empty="No buyer owes you" />
        <AgingCard title="You owe suppliers" data={a.payable} empty="You owe no supplier" />
      </div>
    </article>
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
          <table className="cards">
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
                  <td className="cardTitle">
                    <strong>{p.name}</strong>
                  </td>
                  <td className="num" data-label="Bought">
                    {s.boughtQty ? weight(s.boughtQty) : <Nil />}
                  </td>
                  <td className="num" data-label="Avg buy">
                    {kgCell(s.avgBuy)}
                  </td>
                  <td className="num" data-label="Sold">
                    {s.soldQty ? weight(s.soldQty) : <Nil />}
                  </td>
                  <td className="num" data-label="Avg sell">
                    {kgCell(s.avgSell)}
                  </td>
                  <td className={'num' + (s.margin < 0 ? ' red' : '')} data-label="Margin">
                    <Margin s={s} />
                  </td>
                  <td className="num" data-label="Last buy">
                    {kgCell(s.lastBuy)}
                  </td>
                  <td className="num" data-label="Last sell">
                    {kgCell(s.lastSell)}
                  </td>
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
        purchase prices in the period, not the cost of the actual stock sold.
      </p>
    </article>
  )
}
// Margin per kg when both averages exist; a zero margin is shown as ₦0/kg, not as missing data.
function Margin({ s }) {
  if (!s.avgBuy || !s.avgSell) return <Nil />
  return <strong>{money(s.margin)}/kg</strong>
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
          ['Avg buy', perKgText(s.avgBuy)],
          ['Avg sell', perKgText(s.avgSell)],
          ['Margin', <Margin key="m" s={s} />],
          ['Last buy', perKgText(s.lastBuy)],
          ['Last sell', perKgText(s.lastSell)],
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
  const { workspace = 'demo', version, reload, busy, notify } = useApp()
  const [list, setList] = useState(null),
    [problem, setProblem] = useState(''),
    [done, setDone] = useState(''),
    [confirm, setConfirm] = useState(null),
    [working, setWorking] = useState(false),
    [all, setAll] = useState(false)
  const base = '/api/' + workspace,
    latest = useRef(0)
  // A save in progress elsewhere (busy) would race the restore and fail with a conflict.
  const blocked = working || !!busy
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
    if (blocked) return
    setWorking(true)
    setProblem('')
    setDone('')
    try {
      const v = await current()
      const body =
        kind === 'reset'
          ? await post('/api/demo/reset', { version: v })
          : await post(base + '/restore', { version: v, target })
      setConfirm(null)
      const message = kind === 'reset' ? 'Demo data reset.' : 'Restored version ' + target + '.'
      if (reload) await reload()
      else location.reload()
      // Like every other save: a toast with Undo (back to the version before this one). reload()
      // clears older Undo offers, so this comes after it.
      if (notify && Number.isInteger(body?.version)) notify(message, { undo: body.version })
      else setDone(message)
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
          <button className="btn" disabled={blocked} onClick={() => setConfirm('reset')}>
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
            <button className="btn danger" disabled={blocked} onClick={() => run('reset')}>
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
                  <button className="link" disabled={blocked} onClick={() => setConfirm(v.version)}>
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
                    disabled={blocked}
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
