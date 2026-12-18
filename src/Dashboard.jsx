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
} from 'lucide-react'
import { today, sum, money, num, displayDate, day } from './ledger'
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
function path(points) {
  return points
    .map(([x, y], i) => {
      if (!i) return 'M' + x + ',' + y
      const [a, b] = points[i - 1],
        dx = (x - a) / 3
      const slope = (j) => {
        const prev = points[j - 1]?.[1] ?? points[j][1],
          next = points[j + 1]?.[1] ?? points[j][1],
          mid = points[j][1]
        return (mid - prev) * (next - mid) < 0 ? 0 : (next - prev) / 6
      }
      return ' C' + [a + dx, b + slope(i - 1), x - dx, y - slope(i), x, y].join(' ')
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
            vs last month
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
    maximum = Math.max(1, ...data.flatMap((d) => [d.sales, d.purchases]))
  const base = 10 ** Math.floor(Math.log10(maximum / 5)),
    step = base * ([1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find((n) => n * base * 5 >= maximum) || 10)
  const start = 50,
    end = w - 16,
    bottom = 181
  const x = (i) => start + ((end - start) * i) / (data.length - 1),
    y = (v) => bottom - ((bottom - 10) * v) / (step * 5)
  const active = data[hover]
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
        {active && (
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
export default function Dashboard() {
  const { rows, db, go } = useApp(),
    data = series(rows, 'Last 12 months')
  return (
    <>
      <div className="hero">
        <div>
          <h1>Welcome back, {db.profile.name.trim().split(' ')[0]}</h1>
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
