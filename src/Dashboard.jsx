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
} from 'lucide-react'
import { today, sum, money, num, displayDate, day } from './ledger'
import { aging } from './insights'
import { useApp, weight, Transactions, Select, NewTrade, Empty } from './ui'

const green = '#148453',
  gold = '#eda326'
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
// Monotone cubic through the points (Steffen's method, as in d3's curveMonotoneX). Each segment
// stays between its two end values, so the line never dips below ₦0 or overshoots a peak.
const round = (v) => Math.round(v * 100) / 100
function path(points) {
  const n = points.length
  if (n < 3) return points.map(([x, y], i) => (i ? ' L' : 'M') + round(x) + ',' + round(y)).join('')
  const width = (i) => points[i + 1][0] - points[i][0]
  const secant = (i) => (points[i + 1][1] - points[i][1]) / (width(i) || 1)
  const tangent = points.map((_, i) => {
    if (!i || i === n - 1) return 0
    const s0 = secant(i - 1),
      s1 = secant(i),
      p = (s0 * width(i) + s1 * width(i - 1)) / (width(i - 1) + width(i))
    return (Math.sign(s0) + Math.sign(s1)) * Math.min(Math.abs(s0), Math.abs(s1), Math.abs(p) / 2)
  })
  tangent[0] = (3 * secant(0) - tangent[1]) / 2
  tangent[n - 1] = (3 * secant(n - 2) - tangent[n - 2]) / 2
  return points
    .map(([x, y], i) => {
      if (!i) return 'M' + round(x) + ',' + round(y)
      const [a, b] = points[i - 1],
        dx = (x - a) / 3
      return (
        ' C' +
        [a + dx, b + tangent[i - 1] * dx, x - dx, y - tangent[i] * dx, x, y].map(round).join(' ')
      )
    })
    .join('')
}
function Curve({ points, color, id, bottom, spark }) {
  const line = path(points)
  return (
    <g>
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity={spark ? 0.21 : 0.16} />
          <stop offset="100%" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path
        d={line + ' L' + points.at(-1)[0] + ' ' + bottom + ' L' + points[0][0] + ' ' + bottom + ' Z'}
        fill={'url(#' + id + ')'}
      />
      <path d={line} fill="none" stroke={color} strokeWidth={spark ? 1.8 : 2.7} strokeLinecap="round" />
    </g>
  )
}
function Metric({ data, field, title, Icon, color }) {
  const values = data.map((d) => d[field]),
    value = values.at(-1),
    previous = values.at(-2)
  const diff = previous ? ((value - previous) / Math.abs(previous)) * 100 : 0
  const min = Math.min(...values),
    max = Math.max(...values)
  const points = values.map((v, i) => [i * 7 + 2, 30 - ((v - min) / (max - min || 1)) * 24])
  const Trend = diff < 0 ? ArrowDownRight : ArrowUpRight
  return (
    <article
      className="card metric"
      title={
        field === 'stock' ? 'Current stock across warehouses' : 'Month to date · ' + data.at(-1).key
      }
    >
      <div className="metricTitle">
        <i style={{ color, background: color + '17' }}>
          <Icon size={19} />
        </i>
        {title}
      </div>
      <div className="value">
        {field === 'stock' ? (
          <>
            {num(value / 1000)} <small>kg</small>
          </>
        ) : (
          money(value)
        )}
      </div>
      <div className="comparison">
        {previous !== 0 ? (
          <>
            <span className={diff < 0 ? 'negative' : ''}>
              <Trend size={14} />
              {Math.abs(diff).toFixed(1)}%
            </span>{' '}
            {field === 'stock' ? 'vs end of last month' : 'vs last month'}
          </>
        ) : field === 'stock' ? (
          'All warehouses'
        ) : (
          'This month'
        )}
      </div>
      <svg className="spark" viewBox="0 0 82 38" aria-hidden="true">
        <Curve spark points={points} bottom={38} id={field} color={color} />
      </svg>
    </article>
  )
}
const compact = (k) =>
  '₦' +
  (k >= 1e11
    ? num(k / 1e11) + 'B'
    : k >= 1e8
      ? num(k / 1e8) + 'M'
      : k >= 1e5
        ? num(k / 1e5) + 'k'
        : num(k / 100))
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
      <div ref={ref} className="plot">
        <svg
          width="100%"
          height="215"
          role="img"
          aria-label="Sales and purchases over time"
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
                stroke="#e8ece9"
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
                stroke="#9ca9a3"
                strokeDasharray="3 3"
              />
              {['sales', 'purchases'].map((k, i) => (
                <circle
                  key={k}
                  cx={x(hover)}
                  cy={y(active[k])}
                  r={5}
                  fill={i ? gold : green}
                  stroke="white"
                  strokeWidth={2}
                />
              ))}
            </g>
          )}
        </svg>
        {empty && <div className="plotEmpty">No purchases or sales in this period</div>}
        {active && !empty && (
          <div className="tip" style={{ left: Math.max(0, Math.min(w - 178, x(hover) - 84)) }}>
            <strong>
              {active.label} · {active.key}
            </strong>
            <div>
              Sales <b>{money(active.sales)}</b>
            </div>
            <div>
              Purchases <b>{money(active.purchases)}</b>
            </div>
          </div>
        )}
      </div>
    </article>
  )
}
const palette = ['#126946', '#68ae72', '#f0b540', '#f08752', '#8299cf', '#9c7dbe']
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
                    stroke={palette[i]}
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
                {p.name}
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
  const { db, rows, go, open, workspace } = useApp()
  const bought = rows.some((r) => r.type === 'Purchase')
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
      text: 'Sell from a warehouse. CropLedger links each sale to its purchase batches (FIFO).',
      done: rows.some((r) => r.type === 'Sale'),
      label: 'Record sale',
      run: () => open('trade', { type: 'Sale' }),
      disabled: !bought,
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
                title={s.disabled ? 'Record a purchase first' : undefined}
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
              <strong>{money(side.total)}</strong>
              <small>
                {side.contacts.length} {who + (side.contacts.length === 1 ? '' : 's')} · {trades} trade
                {trades === 1 ? '' : 's'}
              </small>
              {overdue > 0 && <small className="late">Over 30 days: {money(overdue)}</small>}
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
              <strong className={c.side === 'pay' ? 'pay' : ''}>{money(c.total)}</strong>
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
function LowStock() {
  const { stock, open, go } = useApp()
  const low = stock
    .filter((p) => p.qty <= p.threshold)
    .sort((a, b) => a.qty / (a.threshold || 1) - b.qty / (b.threshold || 1))
  return (
    <article className="card panel">
      <div className="cardHead">
        <h2>
          <PackageX size={19} />
          Low stock
          {!!low.length && <span className="count">{low.length}</span>}
        </h2>
        <button className="link" onClick={() => go('Warehouse')}>
          Warehouse <ArrowRight size={15} />
        </button>
      </div>
      {low.length ? (
        <div className="rank">
          {low.slice(0, 5).map((p) => (
            <div key={p.id} className="stockRow">
              <button className="plain" onClick={() => open('stock', { item: p })}>
                <span>
                  {p.name}
                  <small>
                    {p.qty ? weight(p.qty) + ' left' : 'Out of stock'}
                    {p.threshold ? ' · alert at ' + weight(p.threshold) : ''}
                  </small>
                </span>
                <span className="meter" aria-hidden="true">
                  <b
                    className={p.qty ? '' : 'out'}
                    style={{ width: Math.min(100, (p.qty / (p.threshold || 1)) * 100) + '%' }}
                  />
                </span>
              </button>
              <button
                className="btn small"
                aria-label={'Record purchase of ' + p.name}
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
            ? 'All products are above their low stock alerts.'
            : 'Products appear here when stock falls to their alert level.'}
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
                      ? weight(g.qty) + ' sold · ' + money(g.profit) + ' profit'
                      : g.count + (g.count === 1 ? ' sale · ' : ' sales · ') + weight(g.qty)}
                  </small>
                  <span className="meter" aria-hidden="true">
                    <b style={{ width: (g.value / max) * 100 + '%' }} />
                  </span>
                </span>
                <strong>{money(g.value)}</strong>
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
  const { rows, db, go } = useApp(),
    data = series(rows, 'Last 12 months')
  return (
    <>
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
            <NewTrade type="Sale" />
          </div>
        </div>
      </div>
      <GettingStarted />
      <div className="metrics">
        <Metric data={data} title="Stock on hand" field="stock" Icon={Warehouse} color="#11784c" />
        <Metric
          data={data}
          title="Total purchases"
          field="purchases"
          Icon={ShoppingCart}
          color="#d99010"
        />
        <Metric data={data} title="Total sales" field="sales" Icon={Wallet} color="#3b7de2" />
        <Metric data={data} title="Gross profit" field="profit" Icon={TrendingUp} color="#9060cf" />
      </div>
      <div className="charts">
        <TradingChart />
        <Stock />
      </div>
      <div className="panels">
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
