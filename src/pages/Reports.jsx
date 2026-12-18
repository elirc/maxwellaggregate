// Trading report (profit and loss, cash, trend, league tables, stock movement, debts) and the
// 'daybook' dialog (one day or week at a glance).
import React, { useState } from 'react'
import { Printer, BookOpen, CalendarClock, ChevronRight, ArrowRight } from 'lucide-react'
import { today, displayDate, sum, money, day, num } from '../ledger'
import { profitAndLoss, monthly, league, stockMovement, overdue, daybook } from '../insights'
import { Aging, PriceTable, Outstanding, exportTrades, plural, Letterhead } from '../Features'
import { Modal, Select, useApp, Empty, Kind, weight, quantity, Summary } from '../ui'
import { Bars } from '../charts'
import { periods, period, CsvButton } from './Expenses'

const naira = (k) => k / 100
const kg = (g) => g / 1000
const pct = (part, whole) => (whole ? num(Math.round((part / whole) * 1000) / 10) + '%' : '—')
const minus = (k) => (k ? '− ' + money(k) : money(0))
const range = (from, to) => (from ? displayDate(from) : 'First record') + ' – ' + displayDate(to)

// Shows the first `size` items with a toggle for the rest.
function useMore(list, size = 10) {
  const [all, setAll] = useState(false)
  const shown = all ? list : list.slice(0, size)
  const toggle =
    list.length > size ? (
      <div className="pagination">
        <button className="link" onClick={() => setAll(!all)}>
          {all ? 'Show fewer' : 'Show all ' + list.length}
        </button>
      </div>
    ) : null
  return [shown, toggle]
}

// Printed only: who the report is for, the period and when it was printed (B's shared letterhead).
function ReportHead({ title, children }) {
  const { db } = useApp()
  return (
    <div className="receipt reportHead">
      <Letterhead profile={db.profile} title={title}>
        {children}
        <small>Printed on {displayDate(today())}</small>
      </Letterhead>
    </div>
  )
}

function ProfitAndLoss({ pl, from, to }) {
  const lines = [
    ['Sales', pl.sales, 'plPlain'],
    ['Cost of goods sold (oldest stock first)', -pl.cogs, 'plLess'],
    ['Transport paid on sales', -pl.transportOut, 'plLess'],
    ['Gross profit', pl.gross, 'plSub'],
    ['Stock losses (at cost)', -pl.losses, 'plLess'],
    ...pl.byCategory.map((c) => [c.category, -c.amount, 'plLess plCat']),
    ...(pl.byCategory.length ? [] : [['Operating expenses', 0, 'plLess']]),
    ['Net profit', pl.net, 'plTotal'],
  ]
  const net = pl.cashIn - pl.cashOut
  const csv = [
    ...lines.map(([line, v]) => ({ Line: line, 'Amount (NGN)': naira(v) })),
    { Line: 'Stock bought (purchases)', 'Amount (NGN)': naira(pl.purchases) },
    { Line: 'Collected from buyers', 'Amount (NGN)': naira(pl.cashIn) },
    { Line: 'Paid out (suppliers, transport, expenses)', 'Amount (NGN)': naira(pl.cashOut) },
    { Line: 'Net cash', 'Amount (NGN)': naira(net) },
  ]
  return (
    <article className="card">
      <div className="cardHead">
        <h2>Profit and loss</h2>
        <CsvButton name="profit-and-loss" rows={csv} label="Export summary" describe="profit and loss" />
      </div>
      <div className="plGrid">
        <table className="pl">
          <caption className="sr">Profit and loss, {range(from, to)}</caption>
          <tbody>
            {lines.map(([line, v, kind]) => (
              <tr key={line} className={kind}>
                <th scope="row">
                  {line}
                  {kind === 'plSub' && pl.sales > 0 && (
                    <small> · {pct(pl.gross, pl.sales)} of sales</small>
                  )}
                </th>
                <td className={'num' + (v < 0 && !kind.startsWith('plLess') ? ' red' : '')}>
                  {kind.startsWith('plLess') ? minus(-v) : <strong>{money(v)}</strong>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <div>
          <table className="pl">
            <caption className="sr">Cash, {range(from, to)}</caption>
            <tbody>
              <tr>
                <th scope="row">Collected from buyers</th>
                <td className="num">{money(pl.cashIn)}</td>
              </tr>
              <tr className="plLess">
                <th scope="row">Paid out (suppliers, transport, expenses)</th>
                <td className="num">{minus(pl.cashOut)}</td>
              </tr>
              <tr className="plTotal">
                <th scope="row">Net cash</th>
                <td className={'num' + (net < 0 ? ' red' : '')}>
                  <strong>{money(net)}</strong>
                </td>
              </tr>
            </tbody>
          </table>
          <p className="hint">
            Cash counts money on the date it moved, so it differs from profit when buyers pay later,
            you pay suppliers later, or stock is still in store. Stock bought in this period:{' '}
            {money(pl.purchases)} ({weight(pl.boughtQty)}). It becomes a cost only when sold.
          </p>
        </div>
      </div>
    </article>
  )
}

function Trend({ rows, expenses, to }) {
  const end = to || today()
  const start = new Date(end.slice(0, 7) + '-01T00:00Z')
  start.setUTCMonth(start.getUTCMonth() - 11)
  const data = monthly(rows, expenses, start.toISOString().slice(0, 10), end)
  if (!data.some((m) => m.sales || m.purchases || m.expenses)) return null
  const csv = data.map((m) => ({
    Month: m.month,
    'Sales (NGN)': naira(m.sales),
    'Purchases (NGN)': naira(m.purchases),
    'Gross profit (NGN)': naira(m.gross),
    'Losses (NGN)': naira(m.losses),
    'Expenses (NGN)': naira(m.expenses),
    'Net profit (NGN)': naira(m.net),
    'Cash in (NGN)': naira(m.cashIn),
    'Cash out (NGN)': naira(m.cashOut),
  }))
  return (
    <article className="card">
      <div className="cardHead">
        <div>
          <h2>12-month trend</h2>
          <p className="hint">Whole months up to {displayDate(end, { month: 'long', year: 'numeric' })}</p>
        </div>
        <CsvButton name="monthly-trend" rows={csv} label="Export summary" describe="12-month trend" />
      </div>
      <Bars
        data={data.map((m) => ({ label: m.label.slice(0, 3), value: m.gross, value2: m.net }))}
        labels={['Gross profit', 'Net profit']}
        format={money}
        height={180}
        label="Gross and net profit by month"
      />
      <div className="scroll">
        <table>
          <caption className="sr">Month by month</caption>
          <thead>
            <tr>
              <th scope="col">Month</th>
              <th scope="col" className="num">Sales</th>
              <th scope="col" className="num">Gross profit</th>
              <th scope="col" className="num">Losses</th>
              <th scope="col" className="num">Expenses</th>
              <th scope="col" className="num">Net profit</th>
              <th scope="col" className="num">Cash in</th>
              <th scope="col" className="num">Cash out</th>
            </tr>
          </thead>
          <tbody>
            {data.map((m) => (
              <tr key={m.month}>
                <th scope="row">{m.label}</th>
                <td className="num">{money(m.sales)}</td>
                <td className="num">{money(m.gross)}</td>
                <td className="num">{money(m.losses)}</td>
                <td className="num">{money(m.expenses)}</td>
                <td className={'num' + (m.net < 0 ? ' red' : '')}>
                  <strong>{money(m.net)}</strong>
                </td>
                <td className="num">{money(m.cashIn)}</td>
                <td className="num">{money(m.cashOut)}</td>
              </tr>
            ))}
            <tr className="totalRow">
              <th scope="row">Total</th>
              {['sales', 'gross', 'losses', 'expenses', 'net', 'cashIn', 'cashOut'].map((k) => (
                <td key={k} className="num">
                  <strong>{money(sum(data, (m) => m[k]))}</strong>
                </td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>
    </article>
  )
}

function ByProduct({ list, products }) {
  const stats = (records) => {
    const amount = (type, k) => sum(records, (r) => (r.type === type ? r[k] : 0))
    return [
      amount('Purchase', 'value'),
      amount('Sale', 'value'),
      amount('Sale', 'profit'),
      amount('Loss', 'cost'),
      amount('Sale', 'due'),
      amount('Purchase', 'due'),
    ]
  }
  const headings = ['Purchases', 'Sales', 'Gross profit', 'Losses (at cost)', 'To collect', 'To pay']
  const rows = products
    .map((p) => ({ p, v: stats(list.filter((r) => r.product === p.id)) }))
    .filter(({ v }) => v.some(Boolean))
  const totals = stats(list)
  const csv = rows.map(({ p, v }) =>
    Object.fromEntries([['Product', p.name], ...headings.map((h, i) => [h + ' (NGN)', naira(v[i])])]),
  )
  return (
    <article className="card">
      <div className="cardHead">
        <h2>Performance by product</h2>
        <CsvButton name="by-product" rows={csv} label="Export summary" describe="performance by product" />
      </div>
      <div className="scroll">
        <table>
          <thead>
            <tr>
              <th scope="col">Product</th>
              {headings.map((h) => (
                <th scope="col" key={h} className="num">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map(({ p, v }) => (
              <tr key={p.id}>
                <th scope="row">{p.name}</th>
                {v.map((x, i) => (
                  <td key={i} className="num">
                    {money(x)}
                  </td>
                ))}
              </tr>
            ))}
            <tr className="totalRow">
              <th scope="row">Total</th>
              {totals.map((v, i) => (
                <td key={i} className="num">
                  <strong>{money(v)}</strong>
                </td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>
      <p className="padded hint">
        Gross profit takes away the cost of the goods sold (oldest stock first) and transport paid on
        sales. Losses are stock written off at cost. To collect and To pay are what is still unpaid
        today on trades from this period.
      </p>
    </article>
  )
}

function Movement({ rows, products, from, to }) {
  const list = stockMovement(rows, products, from, to).filter(
    (m) => m.opening || m.bought || m.sold || m.lost || m.closing,
  )
  if (!list.length) return null
  const keys = ['opening', 'bought', 'sold', 'lost', 'closing']
  const names = ['Opening', 'Bought', 'Sold', 'Lost', 'Closing']
  const csv = list.map((m) =>
    Object.fromEntries([['Product', m.product.name], ...keys.map((k, i) => [names[i] + ' (kg)', kg(m[k])])]),
  )
  return (
    <article className="card">
      <div className="cardHead">
        <div>
          <h2>Stock movement</h2>
          <p className="hint">Kilograms across all warehouses. Transfers between warehouses cancel out.</p>
        </div>
        <CsvButton name="stock-movement" rows={csv} label="Export summary" describe="stock movement" />
      </div>
      <div className="scroll">
        <table>
          <thead>
            <tr>
              <th scope="col">Product</th>
              {names.map((n) => (
                <th scope="col" key={n} className="num">
                  {n}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {list.map((m) => (
              <tr key={m.product.id}>
                <th scope="row">{m.product.name}</th>
                {keys.map((k) => (
                  <td key={k} className="num">
                    {k === 'closing' ? <strong>{weight(m[k])}</strong> : weight(m[k])}
                  </td>
                ))}
              </tr>
            ))}
            <tr className="totalRow">
              <th scope="row">Total</th>
              {keys.map((k) => (
                <td key={k} className="num">
                  <strong>{weight(sum(list, (m) => m[k]))}</strong>
                </td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>
    </article>
  )
}

function League({ role, rows, from, to }) {
  const { open } = useApp()
  const buyer = role === 'Buyer'
  const list = league(rows, role, from, to)
  const [shown, toggle] = useMore(list)
  if (!list.length) return null
  const csv = list.map((c) => ({
    [role]: c.contact.name,
    Trades: c.trades,
    'Quantity (kg)': kg(c.qty),
    [(buyer ? 'Sales' : 'Purchases') + ' (NGN)']: naira(c.value),
    ...(buyer ? { 'Gross profit (NGN)': naira(c.profit) } : { 'Avg price per kg (NGN)': naira(c.avgPrice) }),
    'Share (%)': Math.round(c.share * 1000) / 10,
    ...(buyer ? { 'Avg days to pay': c.daysToPay ?? '' } : {}),
    'Still owed (NGN)': naira(c.due),
    'Last trade': c.lastDate,
  }))
  return (
    <article className="card">
      <div className="cardHead">
        <h2>{buyer ? 'Best buyers' : 'Main suppliers'}</h2>
        <CsvButton
          name={buyer ? 'buyers' : 'suppliers'}
          rows={csv}
          label="Export summary"
          describe={buyer ? 'best buyers' : 'main suppliers'}
        />
      </div>
      <div className="scroll">
        <table className="league">
          <thead>
            <tr>
              <th scope="col">{role}</th>
              <th scope="col" className="num">
                Trades
              </th>
              <th scope="col" className="num">
                Quantity
              </th>
              <th scope="col" className="num">
                {buyer ? 'Sales' : 'Purchases'}
              </th>
              <th scope="col" className="num">
                {buyer ? 'Gross profit' : 'Avg price/kg'}
              </th>
              <th scope="col" className="num">
                Share
              </th>
              {buyer && (
                <th scope="col" className="num">
                  Avg days to pay
                </th>
              )}
              <th scope="col" className="num">
                Still owed
              </th>
            </tr>
          </thead>
          <tbody>
            {shown.map((c) => (
              <tr key={c.contact.id}>
                <th scope="row">
                  <button
                    className="plain"
                    onClick={() => c.contact.role && open('person', { item: c.contact })}
                  >
                    <strong>{c.contact.name}</strong>
                  </button>
                  <small className="sub">Last trade {displayDate(c.lastDate)}</small>
                </th>
                <td className="num">{c.trades}</td>
                <td className="num">{weight(c.qty)}</td>
                <td className="num">
                  <strong>{money(c.value)}</strong>
                </td>
                <td className="num">{buyer ? money(c.profit) : money(c.avgPrice)}</td>
                <td className="num">{pct(c.share, 1)}</td>
                {buyer && <td className="num">{c.daysToPay == null ? '—' : num(c.daysToPay)}</td>}
                <td className="num">{c.due ? money(c.due) : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {toggle}
      {buyer && (
        <p className="padded hint">
          Avg days to pay counts fully paid sales only: the days from the sale to its last payment.
        </p>
      )}
    </article>
  )
}

function Overdue({ rows }) {
  const { open } = useApp()
  const late = overdue(rows)
  const list = [...late.receivable.rows, ...late.payable.rows].sort((a, b) =>
    a.dueDate < b.dueDate ? -1 : a.dueDate > b.dueDate ? 1 : 0,
  )
  const [shown, toggle] = useMore(list)
  return (
    <article className="card">
      <div className="cardHead">
        <div>
          <h2>
            <CalendarClock size={19} aria-hidden="true" />
            Overdue now
          </h2>
          <p className="hint">
            Past the due date and not fully paid, as of today. Buyers owe {money(late.receivable.total)}
            ; you owe {money(late.payable.total)}.
          </p>
        </div>
      </div>
      {list.length ? (
        <>
          <div className="scroll">
            <table className="dueTable">
              <thead>
                <tr>
                  <th scope="col">Trade</th>
                  <th scope="col">Supplier / Buyer</th>
                  <th scope="col" className="mHideCol">
                    Due date
                  </th>
                  <th scope="col" className="num mHideCol">
                    Days late
                  </th>
                  <th scope="col" className="num">
                    Still owed
                  </th>
                  <th scope="col">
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
                        aria-label={`Open ${r.type.toLowerCase()} ${r.ref}, ${money(r.due)} overdue by ${plural(r.daysOverdue, 'day')}`}
                      >
                        <strong>{r.ref}</strong>
                      </button>
                      <small className="sub">
                        {r.type === 'Sale' ? 'To collect' : 'To pay'} · {r.item.name}
                        <span className="mOnlyInline">
                          {' '}
                          · {plural(r.daysOverdue, 'day')} late
                        </span>
                      </small>
                    </td>
                    <td>{r.person?.name}</td>
                    <td className="mHideCol">{displayDate(r.dueDate)}</td>
                    <td className="num mHideCol">{r.daysOverdue}</td>
                    <td className="num">
                      <strong>{money(r.due)}</strong>
                    </td>
                    <td>
                      <ChevronRight size={16} aria-hidden="true" />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {toggle}
        </>
      ) : (
        <Empty>Nothing is overdue. Trades get a due date when you set one or when the contact has payment terms.</Empty>
      )}
    </article>
  )
}

export function Reports() {
  const { db, rows, expenses = [], open } = useApp()
  const [[from, to], setRange] = useState(() => period('This month'))
  const setFrom = (v) => setRange([v, to]),
    setTo = (v) => setRange([from, v])
  const preset = periods.find((k) => period(k).join() === [from, to].join())
  const invalid = from && to && from > to
  const inside = (d) => !invalid && d >= from && d <= to
  const list = rows.filter((r) => inside(r.date))
  const spent = expenses.filter((x) => inside(x.date))
  const has = list.length > 0 || spent.length > 0
  const pl = profitAndLoss(rows, expenses, from, to)
  return (
    <>
      <ReportHead title="Trading report">
        <small>{range(from, to)}</small>
      </ReportHead>
      <div className="toolbar">
        <div>
          <h1>Trading report</h1>
          <p>{range(from, to)}</p>
        </div>
        <div className="actions">
          <button className="btn" onClick={() => open('daybook')}>
            <BookOpen aria-hidden="true" />
            Day book
          </button>
          <CsvButton name="report" rows={exportTrades(list)} label="Export transactions" />
          <button className="btn primary" onClick={() => window.print()}>
            <Printer aria-hidden="true" />
            Print report
          </button>
        </div>
      </div>
      <div className="filters card">
        <label>
          Period
          <Select
            value={preset || ''}
            placeholder="Custom dates"
            options={periods}
            onChange={(e) => e.target.value && setRange(period(e.target.value))}
          />
        </label>
        <label>
          From
          <input type="date" value={from} max={to || today()} onChange={(e) => setFrom(e.target.value)} />
        </label>
        <label>
          To
          <input
            type="date"
            value={to}
            min={from}
            max={today()}
            onChange={(e) => setTo(e.target.value || today())}
          />
        </label>
      </div>
      {invalid && (
        <div className="error" role="alert">
          The start date is after the end date. Choose an earlier start date.
        </div>
      )}
      <p className="sr" role="status">
        {invalid
          ? ''
          : has
            ? 'Showing ' + range(from, to) + ': ' + plural(list.length, 'transaction') + ', ' + plural(spent.length, 'expense')
            : 'No trades or expenses in this period'}
      </p>
      {!invalid &&
        (has ? (
          <>
            <div className="tiles">
              <div className="tile">
                <span>Sales</span>
                <strong>{money(pl.sales)}</strong>
                <small>{weight(pl.soldQty)} sold</small>
              </div>
              <div className="tile">
                <span>Gross profit</span>
                <strong className={pl.gross < 0 ? 'red' : ''}>{money(pl.gross)}</strong>
                <small>{pl.sales ? pct(pl.gross, pl.sales) + ' of sales' : 'No sales'}</small>
              </div>
              <div className="tile">
                <span>Net profit</span>
                <strong className={pl.net < 0 ? 'red' : ''}>{money(pl.net)}</strong>
                <small>After losses {money(pl.losses)} and expenses {money(pl.expenses)}</small>
              </div>
              <div className="tile">
                <span>Net cash</span>
                <strong className={pl.cashIn - pl.cashOut < 0 ? 'red' : ''}>
                  {money(pl.cashIn - pl.cashOut)}
                </strong>
                <small>
                  In {money(pl.cashIn)} · out {money(pl.cashOut)}
                </small>
              </div>
            </div>
            <ProfitAndLoss pl={pl} from={from} to={to} />
          </>
        ) : (
          <article className="card">
            <Empty
              action={
                <button className="btn" onClick={() => setRange(period('All time'))}>
                  Show all time
                  <ArrowRight aria-hidden="true" />
                </button>
              }
            >
              No trades or expenses between {from ? displayDate(from) : 'the first record'} and{' '}
              {displayDate(to)}. Choose another period.
            </Empty>
          </article>
        ))}
      <Trend rows={rows} expenses={expenses} to={invalid ? today() : to} />
      {!invalid && has && (
        <>
          {list.length > 0 && <ByProduct list={list} products={db.products} />}
          <Movement rows={rows} products={db.products} from={from} to={to} />
          {list.some((r) => r.value) && <PriceTable from={from} to={to} />}
          <div className="leagues">
            <League role="Buyer" rows={rows} from={from} to={to} />
            <League role="Supplier" rows={rows} from={from} to={to} />
          </div>
          {list.some((r) => r.due > 0) && (
            <article className="card">
              <div className="cardHead">
                <h2>Unpaid trades from this period</h2>
              </div>
              <Outstanding rows={list.filter((r) => r.due > 0)} />
            </article>
          )}
        </>
      )}
      <Overdue rows={rows} />
      <Aging />
    </>
  )
}

// Monday of the week containing `date` (weeks run Monday to Sunday).
const monday = (date) => day(date, -((new Date(date + 'T12:00Z').getUTCDay() + 6) % 7))

export function Daybook() {
  const { rows, expenses = [], open, db } = useApp()
  const [mode, setMode] = useState('day'),
    [date, setDate] = useState(today())
  const valid = /^\d{4}-\d\d-\d\d$/.test(date) && date <= today()
  const at = valid ? date : today()
  const from = mode === 'day' ? at : monday(at)
  const to = mode === 'day' ? at : [day(from, 6), today()].sort()[0]
  const b = daybook(rows, expenses, from, to)
  const title =
    mode === 'day'
      ? displayDate(from, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
      : 'Week of ' + displayDate(from, { day: 'numeric', month: 'short' }) + ' – ' + displayDate(to)
  const empty = !b.entries.length && !b.payments.length && !b.expenses.length
  return (
    <Modal title="Day book" wide>
      <div className="daybook">
        <ReportHead title="Day book">
          <small>{title}</small>
        </ReportHead>
        <div className="dbControls">
          <div className="segmented" role="group" aria-label="Show">
            {[
              ['day', 'One day'],
              ['week', 'Whole week'],
            ].map(([k, label]) => (
              <button key={k} aria-pressed={mode === k} onClick={() => setMode(k)}>
                {label}
              </button>
            ))}
          </div>
          <label>
            Date
            <input type="date" value={date} max={today()} onChange={(e) => setDate(e.target.value)} />
          </label>
          <button className="btn" onClick={() => setDate(today())}>
            Today
          </button>
          <button className="btn" onClick={() => setDate(day(today(), -1))}>
            Yesterday
          </button>
        </div>
        <p className="dbTitle" role="status">
          {title}
        </p>
        <Summary
          items={[
            ['Bought', weight(b.boughtQty)],
            ['Sold', weight(b.soldQty)],
            ['Cash in', money(b.cashIn)],
            ['Cash out', money(b.cashOut)],
            ['Net cash', money(b.cashIn - b.cashOut)],
            ['New debts: buyers owe you', money(b.newReceivable)],
            ['New debts: you owe suppliers', money(b.newPayable)],
          ]}
        />
        {empty ? (
          <Empty>Nothing was recorded {mode === 'day' ? 'on this day' : 'in this week'}.</Empty>
        ) : (
          <>
            <h3>Transactions ({b.entries.length})</h3>
            {b.entries.length ? (
              b.entries.map((r) => (
                <button className="result dbLine" key={r.id} onClick={() => open('detail', { row: r })}>
                  <Kind type={r.type} />
                  <span>
                    {r.item.name} · {quantity(r)}
                    <small>
                      {r.person?.name ||
                        r.location.name + (r.destination ? ' → ' + r.destination.name : '')}
                      {mode === 'week' ? ' · ' + displayDate(r.date) : ''} · {r.ref}
                    </small>
                  </span>
                  <strong>{r.value ? money(r.value) : '—'}</strong>
                </button>
              ))
            ) : (
              <p className="hint">No purchases, sales, transfers or losses.</p>
            )}
            <h3>Payments ({b.payments.length})</h3>
            {b.payments.length ? (
              b.payments.map((p, i) => (
                <button className="result dbLine" key={i} onClick={() => open('detail', { row: p.row })}>
                  <span className={'dir ' + p.direction}>{p.direction === 'in' ? 'In' : 'Out'}</span>
                  <span>
                    {p.direction === 'in' ? 'Received from ' : 'Paid to '}
                    {p.row.person?.name}
                    <small>
                      For {p.row.ref} · {p.row.item.name}
                      {mode === 'week' ? ' · ' + displayDate(p.date) : ''}
                    </small>
                  </span>
                  <strong>{money(p.amount)}</strong>
                </button>
              ))
            ) : (
              <p className="hint">No money received or paid on trades.</p>
            )}
            <h3>Expenses ({b.expenses.length})</h3>
            {b.expenses.length ? (
              b.expenses.map((x) => (
                <button className="result dbLine" key={x.id} onClick={() => open('expense', { item: x })}>
                  <span className="dir out">Out</span>
                  <span>
                    {x.category}
                    <small>
                      {[x.note, mode === 'week' ? displayDate(x.date) : ''].filter(Boolean).join(' · ') ||
                        'No notes'}
                    </small>
                  </span>
                  <strong>{money(x.amount)}</strong>
                </button>
              ))
            ) : (
              <p className="hint">No expenses.</p>
            )}
            <p className="hint">
              Cash out includes transport paid on trades {mode === 'day' ? 'that day' : 'that week'}.
            </p>
          </>
        )}
        <div className="actions end">
          <button className="btn primary" onClick={() => window.print()}>
            <Printer aria-hidden="true" />
            Print day book
          </button>
        </div>
      </div>
    </Modal>
  )
}
