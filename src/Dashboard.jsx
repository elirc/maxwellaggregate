import React, { useState, useRef, useEffect } from 'react'
import {
  Warehouse,
  ShoppingCart,
  TrendingUp,
  ArrowRight,
  CalendarDays,
  Wallet,
  ArrowUpRight,
  ArrowDownRight,
  HandCoins,
  PackageX,
  Trophy,
  ListChecks,
  CircleCheck,
  Circle,
  Plus,
  ChevronRight,
  Banknote,
  AlarmClock,
  Scale,
} from 'lucide-react'
import { today, sum, money, num, displayDate, day } from './ledger'
import { aging, profitAndLoss, overdue, daybook, stockHealth } from './insights'
import { useApp, weight, Transactions, Select, NewTrade, Empty } from './ui'
import { Curve, compact } from './charts'

const green = 'var(--chart-1)',
  gold = 'var(--chart-3)'
// KPI cards and lists show whole naira; exact kobo stay in the detail views.
const whole = (k) => money(Math.round(k / 100) * 100)
function series(rows, period) {
  const end = today()
  const monthly = period !== 'Last 7 days',
    count = period === 'Last 6 months' ? 6 : monthly ? 12 : 7
  return Array.from({ length: count }, (_, i) => {
    const d = new Date(end.slice(0, 7) + '-01')
    d.setUTCMonth(d.getUTCMonth() + i - count + 1)
    const key = monthly ? d.toISOString().slice(0, 7) : day(end, i - count + 1)
    const part = rows.filter((t) => t.date.startsWith(key))
    const stock = sum(
      rows.filter((t) => t.date.slice(0, key.length) <= key),
      (t) => (t.type === 'Purchase' ? t.qty : t.type === 'Transfer' ? 0 : -t.qty),
    )
    return {
      label: displayDate(
        monthly ? key + '-01' : key,
        monthly ? { month: 'short' } : { weekday: 'short' },
      ),
      key,
      stock,
      sales: sum(part, (t) => (t.type === 'Sale' ? t.value : 0)),
      purchases: sum(part, (t) => (t.type === 'Purchase' ? t.value : 0)),
      profit: sum(part, (t) => t.profit),
    }
  })
}
// Month to date compared with the same days of last month (1–18 Dec vs 1–18 Nov).
function monthToDate(asOf = today()) {
  const from = asOf.slice(0, 8) + '01'
  const d = new Date(from + 'T00:00Z')
  d.setUTCMonth(d.getUTCMonth() - 1)
  const lastFrom = d.toISOString().slice(0, 10)
  const lastEnd = day(from, -1)
  const lastTo = [lastFrom.slice(0, 8) + asOf.slice(8, 10), lastEnd].sort()[0]
  const short = (iso) => displayDate(iso, { day: 'numeric', month: 'short' })
  const basis =
    lastFrom === lastTo ? short(lastFrom) : Number(lastFrom.slice(8)) + '–' + short(lastTo)
  return { from, to: asOf, lastFrom, lastTo, basis }
}
function Metric({ title, value, previous, basis, Icon, color, spark, id, kg, neutral, none = 'nothing' }) {
  const diff = previous ? ((value - previous) / Math.abs(previous)) * 100 : 0
  // A percentage only means something against a positive base and a moderate change; otherwise say
  // it in words ("up from −₦30,000", "no sales on 1–18 Nov").
  const percent = previous > 0 && Math.abs(diff) <= 300
  const min = Math.min(...spark),
    max = Math.max(...spark)
  const points = spark.map((v, i) => [i * 7 + 2, 30 - ((v - min) / (max - min || 1)) * 24])
  const Trend = diff < 0 ? ArrowDownRight : ArrowUpRight
  return (
    <article className="card metric">
      <h2 className="metricTitle">
        <i style={{ color, background: 'color-mix(in srgb, ' + color + ' 14%, transparent)' }}>
          <Icon size={19} />
        </i>
        {title}
      </h2>
      <div className="value">
        {kg ? (
          <>
            {num(Math.round(value / 1000))} <small>kg</small>
          </>
        ) : (
          whole(value)
        )}
      </div>
      <div className="comparison">
        {percent ? (
          <>
            <span className={diff < 0 && !neutral ? 'negative' : neutral ? 'flat' : ''}>
              <Trend size={14} />
              {Math.abs(diff).toFixed(1)}%
            </span>
            vs {basis}
          </>
        ) : previous ? (
          <>
            <span className={value < previous && !neutral ? 'negative' : neutral ? 'flat' : ''}>
              <Trend size={14} />
              {value < previous ? 'down' : 'up'}
            </span>
            from {kg ? num(Math.round(previous / 1000)) + ' kg' : whole(previous)} on {basis}
          </>
        ) : (
          <>
            {none[0].toUpperCase() + none.slice(1)} on {basis}
          </>
        )}
      </div>
      <svg className="spark" viewBox="0 0 82 38" aria-hidden="true">
        <Curve spark points={points} bottom={38} id={'spark-' + id} color={color} />
      </svg>
    </article>
  )
}
function TradingChart() {
  const { rows } = useApp(),
    [period, setPeriod] = useState('Last 12 months'),
    [hover, setHover] = useState(null)
  const ref = useRef(),
    [w, width] = useState(500)
  useEffect(() => {
    const ro = new ResizeObserver(([e]) => width(e.contentRect.width))
    ro.observe(ref.current)
    return () => ro.disconnect()
  }, [])
  const data = series(rows, period),
    empty = data.every((d) => !d.sales && !d.purchases),
    // With no trades, keep a readable ₦0–₦100k axis instead of fractions of a naira.
    maximum = Math.max(empty ? 1e7 : 1, ...data.flatMap((d) => [d.sales, d.purchases]))
  const base = 10 ** Math.floor(Math.log10(maximum / 5)),
    step = base * ([1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find((n) => n * base * 5 >= maximum) || 10)
  const start = 50,
    end = w - 16,
    bottom = 181
  const x = (i) => start + ((end - start) * i) / (data.length - 1),
    y = (v) => bottom - ((bottom - 10) * v) / (step * 5)
  const active = empty ? null : data[hover]
  return (
    <article className="card chart">
      <div className="cardHead">
        <h2>Trading overview</h2>
        <Select
          aria-label="Chart period"
          options={['Last 12 months', 'Last 6 months', 'Last 7 days']}
          value={period}
          onChange={(e) => {
            setHover(null)
            setPeriod(e.target.value)
          }}
        />
      </div>
      <div className="legend">
        <span>
          <b style={{ background: green }} />
          Sales
        </span>
        <span>
          <b style={{ background: gold }} />
          Purchases
        </span>
      </div>
      <div
        ref={ref}
        className="plot"
        tabIndex={empty ? -1 : 0}
        role="group"
        aria-label={'Sales and purchases, ' + period.toLowerCase() + '. Use the arrow keys to read each period.'}
        aria-describedby="trading-data"
        onBlur={() => setHover(null)}
        onKeyDown={(e) => {
          const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]
          if (e.key === 'Escape') setHover(null)
          if (e.key === 'Home') setHover(0)
          if (e.key === 'End') setHover(data.length - 1)
          if (!step) return
          e.preventDefault()
          setHover((h) => Math.min(data.length - 1, Math.max(0, h === null ? data.length - 1 : h + step)))
        }}
      >
        <svg
          width="100%"
          height="215"
          aria-hidden="true"
          onPointerLeave={() => setHover(null)}
          onPointerMove={(e) =>
            setHover(
              Math.min(
                data.length - 1,
                Math.max(
                  0,
                  Math.round(
                    ((e.clientX - e.currentTarget.getBoundingClientRect().left - start) /
                      (end - start)) *
                      (data.length - 1),
                  ),
                ),
              ),
            )
          }
        >
          {Array.from({ length: 6 }, (_, i) => (
            <g key={i}>
              <text x={0} y={y(i * step) + 4}>
                {compact(i * step)}
              </text>
              <line
                x1={start}
                x2={end}
                y1={y(i * step)}
                y2={y(i * step)}
                style={{ stroke: 'var(--chart-grid)' }}
                strokeDasharray={i ? '4 4' : ''}
              />
            </g>
          ))}
          {data.map(
            (d, i) =>
              (w > 430 || data.length < 8 || i % 2 === 1) && (
                <text key={d.key} x={x(i)} y={207} textAnchor="middle">
                  {d.label}
                </text>
              ),
          )}
          {['purchases', 'sales'].map((k, i) => (
            <Curve
              key={k}
              points={data.map((d, j) => [x(j), y(d[k])])}
              bottom={bottom}
              id={'chart' + k}
              color={i ? green : gold}
            />
          ))}
          {active && (
            <g>
              <line
                x1={x(hover)}
                x2={x(hover)}
                y1={10}
                y2={bottom}
                style={{ stroke: 'var(--chart-axis)' }}
                strokeDasharray="3 3"
              />
              {['sales', 'purchases'].map((k, i) => (
                <circle
                  key={k}
                  cx={x(hover)}
                  cy={y(active[k])}
                  r={5}
                  style={{ fill: i ? gold : green, stroke: 'var(--surface)' }}
                  strokeWidth={2}
                />
              ))}
            </g>
          )}
        </svg>
        {empty && <div className="plotEmpty">No purchases or sales in this period</div>}
        {active && !empty && (
          <div
            className="tip"
            role="status"
            style={{ left: Math.max(0, Math.min(w - 178, x(hover) - 84)) }}
          >
            <strong>
              {active.label} · {active.key}
            </strong>
            <div>
              Sales <b>{whole(active.sales)}</b>
            </div>
            <div>
              Purchases <b>{whole(active.purchases)}</b>
            </div>
          </div>
        )}
      </div>
      <div className="sr" id="trading-data">
      <table>
        <caption>Sales and purchases, {period.toLowerCase()}</caption>
        <thead>
          <tr>
            <th>Period</th>
            <th>Sales</th>
            <th>Purchases</th>
          </tr>
        </thead>
        <tbody>
          {data.map((d) => (
            <tr key={d.key}>
              <th>{d.label + ' ' + d.key.slice(0, 4)}</th>
              <td>{whole(d.sales)}</td>
              <td>{whole(d.purchases)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      </div>
    </article>
  )
}
const palette = [1, 2, 3, 4, 5, 6].map((n) => 'var(--chart-' + n + ')')
function Stock() {
  const { stock, go, open } = useApp(),
    [hover, setHover] = useState(null)
  const total = sum(stock, (p) => p.qty)
  const products = stock.filter((p) => p.qty).sort((a, b) => b.qty - a.qty)
  const items =
    products.length > 6
      ? [...products.slice(0, 5), { name: 'Others', qty: sum(products.slice(5), (p) => p.qty) }]
      : products
  let offset = 0
  const selected = items[hover]
  function show(p) {
    p.id ? open('stock', { item: p }) : go('Warehouse')
  }
  return (
    <article className="card breakdown">
      <div className="cardHead">
        <h2>Stock breakdown</h2>
        <button className="icon" aria-label="View warehouse" onClick={() => go('Warehouse')}>
          <ArrowUpRight size={19} />
        </button>
      </div>
      {total ? (
        <div className="stockBody">
          <div className="donut">
            <svg viewBox="0 0 200 200">
              {items.map((p, i) => {
                const share = (p.qty / total) * 100,
                  at = offset
                offset += share
                return (
                  <circle
                    key={i}
                    r="85"
                    cx="100"
                    cy="100"
                    style={{ stroke: palette[i] }}
                    transform="rotate(-90 100 100)"
                    fill="none"
                    strokeWidth={hover === i ? 30 : 25}
                    pathLength="100"
                    strokeDasharray={
                      Math.max(share * 0.5, share - (items.length > 1 ? 0.7 : 0)) + ' 100'
                    }
                    strokeDashoffset={-at}
                    onMouseEnter={() => setHover(i)}
                    onMouseLeave={() => setHover(null)}
                    onClick={() => show(p)}
                  />
                )
              })}
            </svg>
            <div>
              <strong>{num((selected?.qty ?? total) / 1000)}</strong>
              <span>{selected ? selected.name : 'Total stock'} (kg)</span>
            </div>
          </div>
          <div className="stockList">
            {items.map((p, i) => (
              <button
                key={i}
                className="plain"
                onMouseEnter={() => setHover(i)}
                onMouseLeave={() => setHover(null)}
                onClick={() => show(p)}
              >
                <b style={{ background: palette[i] }} />
                <span className="name" title={p.name}>
                  {p.name}
                </span>
                <strong>{num(Math.round((p.qty / total) * 1000) / 10)}%</strong>
              </button>
            ))}
          </div>
        </div>
      ) : (
        <Empty>No stock on hand</Empty>
      )}
    </article>
  )
}
// Onboarding for a fresh business workspace; each step is checked from the ledger itself.
function GettingStarted() {
  const { db, rows, go, open, workspace, stock } = useApp()
  const bought = rows.some((r) => r.type === 'Purchase')
  const inStock = stock.some((p) => p.qty > 0)
  const steps = [
    {
      title: 'Set your business profile',
      text: 'Your business name, phone and address appear on printed receipts.',
      done:
        db.profile.business !== 'My business' || db.profile.name !== 'Owner' || !!db.profile.phone,
      label: 'Open settings',
      run: () => go('Settings'),
    },
    {
      title: 'Set up your warehouses',
      text: 'Rename the main warehouse or add the other places where you store goods.',
      done: db.warehouses.length > 1 || db.warehouses[0].name !== 'Main warehouse',
      label: 'Open warehouse',
      run: () => go('Warehouse'),
    },
    {
      title: 'Record your first purchase',
      text: 'Bring stock in with the supplier, quantity and price. Add opening stock the same way.',
      done: bought,
      label: 'Record purchase',
      run: () => open('trade', { type: 'Purchase' }),
    },
    {
      title: 'Record your first sale',
      text: 'Sell from a warehouse. CropLedger links each sale to its purchase batches, oldest stock first.',
      done: rows.some((r) => r.type === 'Sale'),
      label: 'Record sale',
      run: () => open('trade', { type: 'Sale' }),
      disabled: !inStock,
    },
  ]
  const done = steps.filter((s) => s.done).length
  if (workspace === 'demo' || done === steps.length) return null
  return (
    <article className="card setup" aria-labelledby="setup-title">
      <div className="cardHead">
        <div>
          <h2 id="setup-title">
            <ListChecks size={20} />
            Getting started
          </h2>
          <p>
            {done} of {steps.length} done · set up your ledger in a few minutes
          </p>
        </div>
        <div
          className="progress"
          role="progressbar"
          aria-label="Setup progress"
          aria-valuemin={0}
          aria-valuemax={steps.length}
          aria-valuenow={done}
        >
          <b style={{ width: (done / steps.length) * 100 + '%' }} />
        </div>
      </div>
      <ol className="steps">
        {steps.map((s, i) => (
          <li key={s.title} className={s.done ? 'done' : ''}>
            {s.done ? <CircleCheck className="tick" /> : <Circle className="tick" />}
            <span>
              <strong>
                <span className="sr">{s.done ? 'Done: ' : 'Step ' + (i + 1) + ': '}</span>
                {s.title}
              </strong>
              <small>{s.text}</small>
            </span>
            {!s.done && (
              <button
                className={'btn' + (steps.findIndex((x) => !x.done) === i ? ' primary' : '')}
                disabled={s.disabled}
                title={s.disabled ? 'Record a purchase first: there is no stock to sell' : undefined}
                onClick={s.run}
              >
                {s.label}
              </button>
            )}
          </li>
        ))}
      </ol>
    </article>
  )
}
function Outstanding() {
  const { rows, go, open } = useApp()
  const { receivable, payable } = aging(rows)
  const sides = [
    ['To collect', receivable, 'Sale', 'buyer'],
    ['To pay', payable, 'Purchase', 'supplier'],
  ]
  const top = [
    ...receivable.contacts.map((c) => ({ ...c, side: 'collect' })),
    ...payable.contacts.map((c) => ({ ...c, side: 'pay' })),
  ]
    .sort((a, b) => b.total - a.total)
    .slice(0, 4)
  return (
    <article className="card panel">
      <div className="cardHead">
        <h2>
          <HandCoins size={19} />
          Outstanding
        </h2>
        <button className="link" onClick={() => go('Reports')}>
          Reports <ArrowRight size={15} />
        </button>
      </div>
      <div className="owed">
        {sides.map(([title, side, type, who]) => {
          const trades = rows.filter((r) => r.type === type && r.due > 0).length
          const overdue = side.total - side.buckets[0]
          return (
            <button key={title} className="plain" onClick={() => open('alerts')}>
              <span>{title}</span>
              <strong>{whole(side.total)}</strong>
              <small>
                {side.contacts.length} {who + (side.contacts.length === 1 ? '' : 's')} · {trades} trade
                {trades === 1 ? '' : 's'}
              </small>
              {overdue > 0 && <small className="late">Over 30 days: {whole(overdue)}</small>}
            </button>
          )
        })}
      </div>
      {top.length ? (
        <div className="rank">
          {top.map((c) => (
            <button
              key={c.side + c.contact.id}
              className="plain"
              onClick={() => open('statement', { item: c.contact })}
            >
              <span>
                {c.contact.name}
                <small>
                  {c.side === 'collect' ? 'Buyer owes you' : 'You owe supplier'} · since{' '}
                  {displayDate(c.oldest, { day: 'numeric', month: 'short' })}
                </small>
              </span>
              <strong className={c.side === 'pay' ? 'pay' : ''}>{whole(c.total)}</strong>
              <ChevronRight size={16} />
            </button>
          ))}
        </div>
      ) : (
        <Empty Icon={CircleCheck}>
          {rows.some((r) => r.value) ? 'Every trade is fully paid.' : 'No open balances yet.'}
        </Empty>
      )}
    </article>
  )
}
// Products at or below their alert level, or with under 14 days of stock at the recent sales pace.
function LowStock() {
  const { stock, rows, open, go } = useApp()
  const low = stockHealth(rows, stock)
    .filter((h) => h.reorder)
    .sort(
      (a, b) =>
        a.qty / (a.product.threshold || a.qty || 1) - b.qty / (b.product.threshold || b.qty || 1),
    )
  return (
    <article className="card panel">
      <div className="cardHead">
        <h2>
          <PackageX size={19} />
          Low stock
          {!!low.length && (
            <>
              <span className="sr">: </span>
              <span className="count">{low.length}</span>
            </>
          )}
        </h2>
        <button className="link" onClick={() => go('Warehouse')}>
          Warehouse <ArrowRight size={15} />
        </button>
      </div>
      {low.length ? (
        <div className="rank">
          {low.slice(0, 5).map(({ product: p, qty, daysCover }) => (
            <div key={p.id} className="stockRow">
              <button className="plain" onClick={() => open('stock', { item: p })}>
                <span>
                  {p.name}
                  <small>
                    {qty ? weight(qty) + ' left' : 'Out of stock'}
                    {qty && daysCover !== null && daysCover < 14
                      ? ' · about ' + daysCover + (daysCover === 1 ? ' day' : ' days') + ' of sales'
                      : p.threshold
                        ? ' · alert at ' + weight(p.threshold)
                        : ''}
                  </small>
                </span>
                <span className="meter" aria-hidden="true">
                  <b
                    className={qty ? '' : 'out'}
                    style={{
                      width:
                        Math.min(
                          100,
                          p.threshold && qty <= p.threshold
                            ? (qty / p.threshold) * 100
                            : ((daysCover ?? 14) / 14) * 100,
                        ) + '%',
                    }}
                  />
                </span>
              </button>
              <button
                className="btn small"
                aria-label={'Restock ' + p.name}
                onClick={() => open('trade', { type: 'Purchase', product: p.id })}
              >
                <Plus />
                Restock
              </button>
            </div>
          ))}
        </div>
      ) : (
        <Empty Icon={CircleCheck}>
          {stock.length
            ? 'Every product is above its alert level with at least 14 days of stock.'
            : 'Products appear here when stock falls to their alert level.'}
        </Empty>
      )}
    </article>
  )
}
// Today at a glance; opens the day book.
function Today() {
  const { rows, expenses = [], open } = useApp()
  const b = daybook(rows, expenses, today())
  const count = b.entries.length + b.payments.length + b.expenses.length
  return (
    <article className="card panel">
      <div className="cardHead">
        <h2>
          <CalendarDays size={19} />
          Today
        </h2>
        <button className="link" onClick={() => open('daybook', { date: today() })}>
          Day book <ArrowRight size={15} />
        </button>
      </div>
      <div className="tiles mini">
        <div className="tile">
          <span>Bought</span>
          <strong>{weight(b.boughtQty)}</strong>
        </div>
        <div className="tile">
          <span>Sold</span>
          <strong>{weight(b.soldQty)}</strong>
        </div>
        <div className="tile">
          <span>Cash in</span>
          <strong>{whole(b.cashIn)}</strong>
        </div>
        <div className="tile">
          <span>Cash out</span>
          <strong>{whole(b.cashOut)}</strong>
        </div>
      </div>
      <p className="panelFoot">
        {count
          ? count + (count === 1 ? ' entry' : ' entries') + ' today, including payments and expenses.'
          : 'Nothing recorded today yet.'}
      </p>
    </article>
  )
}
// Money received and paid out this month, by payment date.
function Cash({ range }) {
  const { rows, expenses = [], go } = useApp()
  const t = profitAndLoss(rows, expenses, range.from, range.to)
  const net = t.cashIn - t.cashOut
  return (
    <article className="card panel">
      <div className="cardHead">
        <h2>
          <Banknote size={19} />
          Cash this month
        </h2>
        <button className="link" onClick={() => go('Reports')}>
          Reports <ArrowRight size={15} />
        </button>
      </div>
      <div className="cashRows">
        <div>
          <span>Received from buyers</span>
          <strong className="in">{whole(t.cashIn)}</strong>
        </div>
        <div>
          <span>Paid out (suppliers, transport, expenses)</span>
          <strong>{whole(t.cashOut)}</strong>
        </div>
        <div className="net">
          <span>Net cash</span>
          <strong className={net < 0 ? 'negative' : 'in'}>{whole(net)}</strong>
        </div>
      </div>
      <p className="panelFoot">
        Payments dated {displayDate(range.from, { day: 'numeric', month: 'short' })} to today. Unpaid
        trades are not cash yet.
      </p>
    </article>
  )
}
// Trades past their due date with money still owed.
function Overdue() {
  const { rows, open } = useApp()
  const o = overdue(rows)
  const list = [...o.receivable.rows, ...o.payable.rows]
    .sort((a, b) => b.daysOverdue - a.daysOverdue)
    .slice(0, 4)
  const hasDue = rows.some((r) => r.dueDate)
  return (
    <article className="card panel">
      <div className="cardHead">
        <h2>
          <AlarmClock size={19} />
          Overdue
          {!!list.length && (
            <>
              <span className="sr">: </span>
              <span className="count">{o.receivable.rows.length + o.payable.rows.length}</span>
            </>
          )}
        </h2>
      </div>
      <div className="owed">
        <button className="plain" onClick={() => open('alerts')}>
          <span>To collect</span>
          <strong className={o.receivable.total ? 'negative' : ''}>{whole(o.receivable.total)}</strong>
          <small>
            {o.receivable.rows.length} sale{o.receivable.rows.length === 1 ? '' : 's'} past due
          </small>
        </button>
        <button className="plain" onClick={() => open('alerts')}>
          <span>To pay</span>
          <strong className={o.payable.total ? 'pay' : ''}>{whole(o.payable.total)}</strong>
          <small>
            {o.payable.rows.length} purchase{o.payable.rows.length === 1 ? '' : 's'} past due
          </small>
        </button>
      </div>
      {list.length ? (
        <div className="rank">
          {list.map((r) => (
            <button key={r.id} className="plain" onClick={() => open('detail', { row: r })}>
              <span>
                {r.person?.name}
                <small>
                  {r.type} {r.ref} · due {displayDate(r.dueDate, { day: 'numeric', month: 'short' })}
                  {' · '}
                  {r.daysOverdue} day{r.daysOverdue === 1 ? '' : 's'} late
                </small>
              </span>
              <strong className={r.type === 'Purchase' ? 'pay' : ''}>{whole(r.due)}</strong>
              <ChevronRight size={16} />
            </button>
          ))}
        </div>
      ) : (
        <Empty Icon={CircleCheck}>
          {hasDue
            ? 'Nothing is past its due date.'
            : 'Add a due date or payment terms to trades to track late payments here.'}
        </Empty>
      )}
    </article>
  )
}
function TopThisMonth() {
  const { rows, stock, db, open } = useApp(),
    [by, setBy] = useState('product')
  const month = today().slice(0, 7)
  const sales = rows.filter((r) => r.type === 'Sale' && r.date.startsWith(month))
  const groups = new Map()
  for (const r of sales) {
    const key = by === 'product' ? r.product : r.contact
    const g = groups.get(key) || { key, value: 0, qty: 0, profit: 0, count: 0 }
    g.value += r.value
    g.qty += r.qty
    g.profit += r.profit
    g.count++
    groups.set(key, g)
  }
  const list = [...groups.values()].sort((a, b) => b.value - a.value).slice(0, 5)
  const max = Math.max(1, ...list.map((g) => g.value))
  return (
    <article className="card panel">
      <div className="cardHead">
        <h2>
          <Trophy size={19} />
          Top this month
        </h2>
        <div className="segmented" role="group" aria-label="Rank by">
          {[
            ['product', 'Products'],
            ['buyer', 'Buyers'],
          ].map(([k, label]) => (
            <button key={k} aria-pressed={by === k} onClick={() => setBy(k)}>
              {label}
            </button>
          ))}
        </div>
      </div>
      {list.length ? (
        <div className="rank">
          {list.map((g) => {
            const item =
              by === 'product'
                ? stock.find((p) => p.id === g.key)
                : db.contacts.find((c) => c.id === g.key)
            return (
              <button
                key={g.key}
                className="plain"
                onClick={() => open(by === 'product' ? 'stock' : 'person', { item })}
              >
                <span>
                  {item.name}
                  <small>
                    {by === 'product'
                      ? weight(g.qty) + ' sold · ' + whole(g.profit) + ' profit'
                      : g.count + (g.count === 1 ? ' sale · ' : ' sales · ') + weight(g.qty)}
                  </small>
                  <span className="meter" aria-hidden="true">
                    <b style={{ width: (g.value / max) * 100 + '%' }} />
                  </span>
                </span>
                <strong>{whole(g.value)}</strong>
              </button>
            )
          })}
        </div>
      ) : (
        <Empty action={db.products.length ? <NewTrade type="Sale" /> : null}>
          No sales recorded yet this month.
        </Empty>
      )}
    </article>
  )
}
export default function Dashboard() {
  const { rows, db, go, expenses = [] } = useApp()
  const data = series(rows, 'Last 12 months')
  const range = monthToDate()
  // A workspace without trades shows only the welcome, the checklist and recent transactions.
  if (!rows.length)
    return (
      <>
        <Hero />
        <GettingStarted />
        <article className="card">
          <div className="cardHead">
            <h2>Recent transactions</h2>
          </div>
          <Transactions short rows={rows} />
        </article>
      </>
    )
  const now = profitAndLoss(rows, expenses, range.from, range.to),
    before = profitAndLoss(rows, expenses, range.lastFrom, range.lastTo)
  // Twelve monthly values for each sparkline (the last one is this month so far).
  const months = data.map((d) => d.key)
  const net = months.map((m) => {
    const t = profitAndLoss(rows, expenses, m + '-01', m + '-31')
    return t.net
  })
  const metric = (title, field, Icon, color, extra) => (
    <Metric
      id={field}
      title={title}
      value={now[field]}
      previous={before[field]}
      basis={range.basis}
      Icon={Icon}
      color={color}
      spark={field === 'net' ? net : data.map((d) => d[field === 'gross' ? 'profit' : field])}
      {...extra}
    />
  )
  return (
    <>
      <Hero />
      <GettingStarted />
      <div className="metrics">
        {metric('Sales this month', 'sales', Wallet, 'var(--chart-1)', { none: 'no sales' })}
        {metric('Purchases this month', 'purchases', ShoppingCart, 'var(--chart-3)', {
          neutral: true,
          none: 'no purchases',
        })}
        {metric('Gross profit this month', 'gross', TrendingUp, 'var(--chart-6)', { none: 'no profit' })}
        {metric('Net profit this month', 'net', Scale, 'var(--chart-5)', { none: '₦0' })}
      </div>
      <p className="basis">
        Month to date ({displayDate(range.from, { day: 'numeric', month: 'short' })} to today) compared
        with the same days of last month. Net profit is gross profit less stock losses and expenses.
      </p>
      <div className="charts">
        <TradingChart />
        <Stock />
      </div>
      <div className="panels">
        <Today />
        <Cash range={range} />
        <Overdue />
        <Outstanding />
        <LowStock />
        <TopThisMonth />
      </div>
      <article className="card">
        <div className="cardHead">
          <h2>Recent transactions</h2>
          <button className="link" onClick={() => go('Transactions')}>
            View all <ArrowRight size={15} />
          </button>
        </div>
        <Transactions short rows={rows} />
      </article>
    </>
  )
}
function Hero() {
  const { rows, db, stock } = useApp()
  // Same rule as the checklist: a sale needs stock on hand.
  const empty = !stock.some((p) => p.qty > 0)
  return (
    <div className="hero">
      <div>
        <h1>
          {rows.length ? 'Welcome back' : 'Welcome'}, {db.profile.name.trim().split(' ')[0]}
        </h1>
        <p>
          <CalendarDays size={16} />
          {displayDate(today(), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
        </p>
        <div className="actions">
          <NewTrade type="Purchase" />
          <NewTrade
            type="Sale"
            disabled={empty}
            title={empty ? 'Record a purchase first: there is no stock to sell' : undefined}
          />
        </div>
        {empty && <small className="heroHint">Record a purchase first: there is no stock to sell yet.</small>}
      </div>
    </div>
  )
}
