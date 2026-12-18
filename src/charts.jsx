import React, { useState, useRef, useEffect, useId } from 'react'
import { num } from './ledger'

// Small SVG charts drawn with theme tokens (--chart-1 … --chart-6, --chart-grid, --chart-axis), so
// they follow light and dark themes and print in light. Every chart also renders its numbers as a
// visually hidden table, and the plot can be stepped through with the arrow keys.

// Monotone cubic through the points (Steffen's method, as in d3's curveMonotoneX). Each segment
// stays between its two end values, so the line never dips below ₦0 or overshoots a peak.
const round = (v) => Math.round(v * 100) / 100
export function path(points) {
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

// Line with a soft area fill underneath. `color` is any CSS colour, normally a var(--chart-n).
export function Curve({ points, color, id, bottom, spark, area = true }) {
  const line = path(points)
  return (
    <g>
      {area && (
        <>
          <defs>
            <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" style={{ stopColor: color }} stopOpacity={spark ? 0.22 : 0.16} />
              <stop offset="100%" style={{ stopColor: color }} stopOpacity="0" />
            </linearGradient>
          </defs>
          <path
            d={line + ' L' + points.at(-1)[0] + ' ' + bottom + ' L' + points[0][0] + ' ' + bottom + ' Z'}
            fill={'url(#' + id + ')'}
          />
        </>
      )}
      <path
        d={line}
        fill="none"
        style={{ stroke: color }}
        strokeWidth={spark ? 1.8 : 2.5}
        strokeLinecap="round"
      />
    </g>
  )
}

// Short naira labels for axes, from kobo: ₦1.5M, ₦250k.
export const compact = (k) => {
  const a = Math.abs(k),
    sign = k < 0 ? '−' : ''
  return (
    sign +
    '₦' +
    (a >= 1e11 ? num(a / 1e11) + 'B' : a >= 1e8 ? num(a / 1e8) + 'M' : a >= 1e5 ? num(a / 1e5) + 'k' : num(a / 100))
  )
}

// A "nice" axis: about `steps` steps of 1, 1.5, 2, 2.5 … 10 × 10^n covering max (and min when negative).
export function ticks(max, min = 0, steps = 5) {
  const span = Math.max(max, 0) - Math.min(min, 0) || 1
  const base = 10 ** Math.floor(Math.log10(span / steps))
  const step = base * ([1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find((n) => n * base * steps >= span) || 10)
  const low = Math.floor(Math.min(min, 0) / step) * step
  const count = Math.max(1, Math.ceil((Math.max(max, 0) - low) / step))
  return Array.from({ length: count + 1 }, (_, i) => low + i * step)
}

export function useWidth(initial = 500) {
  const ref = useRef(),
    [w, setW] = useState(initial)
  useEffect(() => {
    if (!ref.current || typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(([e]) => e.contentRect.width && setW(e.contentRect.width))
    ro.observe(ref.current)
    return () => ro.disconnect()
  }, [])
  return [ref, w]
}

const colours = ['var(--chart-1)', 'var(--chart-3)', 'var(--chart-5)']

// Shared frame: legend, plot with axis, tooltip, keyboard stepping and the hidden data table.
function Frame({ data, names, values, format, axis = compact, height, label, children }) {
  const [ref, w] = useWidth()
  const [hover, setHover] = useState(null)
  const id = useId()
  const all = data.flatMap(values).filter((v) => Number.isFinite(v))
  const scale = ticks(Math.max(0, ...all), Math.min(0, ...all), height < 150 ? 2 : height < 200 ? 4 : 5)
  const top = scale.at(-1),
    low = scale[0]
  const left = 52,
    right = w - 8,
    plotTop = 10,
    bottom = height - 26
  const y = (v) => bottom - ((bottom - plotTop) * (v - low)) / (top - low || 1)
  const slot = (right - left) / Math.max(1, data.length)
  const cx = (i) => left + slot * (i + 0.5)
  const every = Math.max(1, Math.ceil(data.length / Math.max(1, Math.floor((right - left) / 46))))
  const active = hover === null ? null : data[hover]
  function key(e) {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]
    if (e.key === 'Escape') return setHover(null)
    if (e.key === 'Home') return setHover(0)
    if (e.key === 'End') return setHover(data.length - 1)
    if (!step) return
    e.preventDefault()
    setHover((h) => Math.min(data.length - 1, Math.max(0, h === null ? 0 : h + step)))
  }
  return (
    <div className="chartFrame">
      {names.length > 1 && (
        <div className="legend" aria-hidden="true">
          {names.map((n, i) => (
            <span key={n}>
              <b style={{ background: colours[i] }} />
              {n}
            </span>
          ))}
        </div>
      )}
      <div
        ref={ref}
        className="plot"
        tabIndex={0}
        role="group"
        aria-label={label + '. Use the arrow keys to read each value.'}
        aria-describedby={id}
        onKeyDown={key}
        onBlur={() => setHover(null)}
      >
        <svg
          width="100%"
          height={height}
          aria-hidden="true"
          onPointerLeave={() => setHover(null)}
          onPointerMove={(e) => {
            const at = e.clientX - e.currentTarget.getBoundingClientRect().left - left
            setHover(Math.min(data.length - 1, Math.max(0, Math.floor(at / slot))))
          }}
        >
          {scale.map((v) => (
            <g key={v}>
              <text x={0} y={y(v) + 4}>
                {axis(v)}
              </text>
              <line
                x1={left}
                x2={right}
                y1={y(v)}
                y2={y(v)}
                style={{ stroke: 'var(--chart-grid)' }}
                strokeDasharray={v ? '4 4' : ''}
              />
            </g>
          ))}
          {data.map(
            (d, i) =>
              i % every === (data.length - 1) % every && (
                <text key={i} x={cx(i)} y={height - 6} textAnchor="middle">
                  {d.label}
                </text>
              ),
          )}
          {active && (
            <rect
              x={cx(hover) - slot / 2}
              width={slot}
              y={plotTop}
              height={bottom - plotTop}
              style={{ fill: 'var(--hover)' }}
            />
          )}
          {children({ y, cx, slot, bottom, zero: y(0), hover })}
        </svg>
        {active && (
          <div
            className="tip"
            role="status"
            style={{ left: Math.max(0, Math.min(w - 178, cx(hover) - 84)) }}
          >
            <strong>{active.label}</strong>
            {names.map((n, i) => (
              <div key={n}>
                {n} <b>{values(active)[i] == null ? '—' : format(values(active)[i])}</b>
              </div>
            ))}
          </div>
        )}
      </div>
      <div className="sr" id={id}>
      <table>
        <caption>{label}</caption>
        <thead>
          <tr>
            <th>Period</th>
            {names.map((n) => (
              <th key={n}>{n}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {data.map((d, i) => (
            <tr key={i}>
              <th>{d.label}</th>
              {values(d).map((v, j) => (
                <td key={j}>{v == null ? '—' : format(v)}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      </div>
    </div>
  )
}

// Grouped vertical bars. data: [{ label, value, value2? }]; labels names the one or two series.
export function Bars({ data, format = String, axis, height = 160, labels = ['Value'], label }) {
  const two = data.some((d) => d.value2 != null)
  const names = two ? labels.slice(0, 2) : labels.slice(0, 1)
  return (
    <Frame
      data={data}
      names={names}
      values={(d) => (two ? [d.value || 0, d.value2 || 0] : [d.value || 0])}
      format={format}
      axis={axis}
      height={height}
      label={label || names.join(' and ')}
    >
      {({ y, cx, slot, zero }) =>
        data.map((d, i) => {
          const vals = two ? [d.value || 0, d.value2 || 0] : [d.value || 0]
          const bw = Math.max(3, Math.min(28, (slot * 0.7) / vals.length))
          return vals.map((v, j) => {
            const x = cx(i) - (bw * vals.length) / 2 + j * bw
            const top = Math.min(y(v), zero)
            return (
              <rect
                key={i + '-' + j}
                x={x + 0.5}
                width={bw - 1}
                y={top}
                height={Math.max(v ? 1.5 : 0, Math.abs(zero - y(v)))}
                rx={Math.min(3, bw / 3)}
                style={{ fill: v < 0 ? 'var(--danger)' : colours[j] }}
              />
            )
          })
        })
      }
    </Frame>
  )
}

// One or two lines. data: [{ label, a, b }]; null or 0 values are gaps (no trade that period).
export function Lines({ data, names = ['Value'], format = String, axis, height = 160, label }) {
  const keys = names.length > 1 ? ['a', 'b'] : ['a']
  const gap = (v) => v == null || v === 0
  return (
    <Frame
      data={data}
      names={names.slice(0, keys.length)}
      values={(d) => keys.map((k) => (gap(d[k]) ? null : d[k]))}
      format={format}
      axis={axis}
      height={height}
      label={label || names.join(' and ')}
    >
      {({ y, cx, hover }) =>
        keys.map((k, j) => {
          // Split into runs of consecutive values so gaps stay gaps.
          const runs = [[]]
          data.forEach((d, i) => (gap(d[k]) ? runs.push([]) : runs.at(-1).push([cx(i), y(d[k])])))
          return (
            <g key={k}>
              {runs
                .filter((r) => r.length)
                .map((r, n) =>
                  r.length === 1 ? (
                    <circle key={n} cx={r[0][0]} cy={r[0][1]} r={3} style={{ fill: colours[j] }} />
                  ) : (
                    <Curve key={n} points={r} color={colours[j]} area={false} />
                  ),
                )}
              {hover !== null && !gap(data[hover][k]) && (
                <circle
                  cx={cx(hover)}
                  cy={y(data[hover][k])}
                  r={4.5}
                  strokeWidth={2}
                  style={{ fill: colours[j], stroke: 'var(--surface)' }}
                />
              )}
            </g>
          )
        })
      }
    </Frame>
  )
}
