// Expenses page and the 'expense' dialog: running costs outside trades (labour, rent, levies, …).
// Transport on a purchase or sale stays on that trade, so it counts in that trade's cost or profit.
import React, { useState } from 'react'
import { Plus, Receipt, Trash2, ChevronRight, Info, Download } from 'lucide-react'
import { today, id, displayDate, sum, money, day, expenseCategories } from '../ledger'
import { Modal, Submit, Select, useApp, Filter, Empty, matches, download } from '../ui'
import { plural } from '../Features'

// Reporting periods as [from, to]; an empty start means since the first record.
export const periods = ['This month', 'Last month', 'Last 90 days', 'This year', 'All time']
export function period(name, now = today()) {
  const month = now.slice(0, 7) + '-01',
    end = day(month, -1)
  return {
    'This month': [month, now],
    'Last month': [end.slice(0, 7) + '-01', end],
    'Last 90 days': [day(now, -89), now],
    'This year': [now.slice(0, 4) + '-01-01', now],
    'All time': ['', now],
  }[name]
}

// CSV download button with its own visible label, so several on one page are told apart.
// Same escaping as the shared Export: text that a spreadsheet would run as a formula gets a quote.
export function CsvButton({ name, rows, label = 'Export CSV', describe }) {
  function csv() {
    const cell = (v) => {
      const s = String(v ?? '')
      return (
        '"' +
        (/^[\s]*[=+@-]/.test(s) && typeof v !== 'number' ? "'" : '') +
        s.replaceAll('"', '""') +
        '"'
      )
    }
    download(
      name,
      '\uFEFF' +
        [Object.keys(rows[0]), ...rows.map((x) => Object.values(x))]
          .map((r) => r.map(cell).join(','))
          .join('\r\n'),
      'text/csv',
    )
  }
  return (
    <button
      className="btn"
      disabled={!rows.length}
      onClick={csv}
      aria-label={describe ? label + ': ' + describe : undefined}
    >
      <Download aria-hidden="true" />
      {label}
    </button>
  )
}

const categories = () => expenseCategories || ['Other']

export function Expenses() {
  const { expenses = [], open } = useApp()
  const [filter, set] = useState({ query: '', category: '', period: 'This month' })
  const [all, setAll] = useState(false)
  const [from, to] = period(filter.period)
  const list = expenses.filter(
    (x) =>
      (!filter.category || x.category === filter.category) &&
      x.date >= from &&
      x.date <= to &&
      matches(filter.query, x.ref, x.category, x.note, String(x.amount / 100)),
  )
  const total = sum(list, (x) => x.amount)
  const within = ([a, b]) => sum(expenses.filter((x) => x.date >= a && x.date <= b), (x) => x.amount)
  const thisMonth = within(period('This month')),
    lastMonth = within(period('Last month'))
  const byCategory = [...list.reduce((m, x) => m.set(x.category, (m.get(x.category) || 0) + x.amount), new Map())]
    .map(([category, amount]) => ({ category, amount }))
    .sort((a, b) => b.amount - a.amount)
  const shown = all ? list : list.slice(0, 25)
  return (
    <>
      <div className="toolbar">
        <div>
          <h1>Expenses</h1>
          <p>Running costs of the business: labour, rent, levies, fumigation and more</p>
        </div>
        <div className="actions">
          <CsvButton
            name="expenses"
            rows={list.map((x) => ({
              ID: x.ref,
              Date: x.date,
              Category: x.category,
              'Amount (NGN)': x.amount / 100,
              Notes: x.note,
            }))}
          />
          <button className="btn primary" onClick={() => open('expense')}>
            <Plus aria-hidden="true" />
            Record expense
          </button>
        </div>
      </div>
      <p className="note eNote">
        <Info size={17} aria-hidden="true" />
        <span>
          Transport you pay on a purchase or sale is entered on that trade, not here. It then counts in
          the cost of that stock or reduces that sale’s profit. Record everything else here so Reports
          can show your net profit.
        </span>
      </p>
      <div className="tiles">
        <div className="tile">
          <span>This month</span>
          <strong>{money(thisMonth)}</strong>
          <small>Since {displayDate(period('This month')[0], { day: 'numeric', month: 'short' })}</small>
        </div>
        <div className="tile">
          <span>Last month</span>
          <strong>{money(lastMonth)}</strong>
          <small>
            {lastMonth
              ? thisMonth >= lastMonth
                ? 'This month is already higher'
                : money(lastMonth - thisMonth) + ' above this month so far'
              : 'Nothing recorded'}
          </small>
        </div>
        <div className="tile">
          <span>Biggest cost ({filter.period.toLowerCase()})</span>
          <strong>{byCategory[0] ? byCategory[0].category : '—'}</strong>
          <small>
            {byCategory[0]
              ? money(byCategory[0].amount) +
                ' · ' +
                Math.round((byCategory[0].amount / (total || 1)) * 100) +
                '% of the total'
              : 'No expenses in this period'}
          </small>
        </div>
        <div className="tile">
          <span>Total shown</span>
          <strong>{money(total)}</strong>
          <small>{plural(list.length, 'expense')}</small>
        </div>
      </div>
      <article className="card">
        <div className="filters">
          <Filter
            value={filter.query}
            onChange={(query) => set({ ...filter, query })}
            placeholder="Search expenses…"
          />
          <Select
            aria-label="Period"
            value={filter.period}
            options={periods}
            onChange={(e) => set({ ...filter, period: e.target.value })}
          />
          <Select
            aria-label="Category"
            value={filter.category}
            placeholder="All categories"
            options={categories()}
            onChange={(e) => set({ ...filter, category: e.target.value })}
          />
        </div>
        <p className="sr" role="status">
          {plural(list.length, 'expense')}, {money(total)}
        </p>
        {list.length ? (
          <>
            <div className="scroll">
              <table className="expenseTable">
                <caption className="sr">Expenses, newest first</caption>
                <thead>
                  <tr>
                    <th scope="col">Category</th>
                    <th scope="col" className="mHideCol">
                      Date
                    </th>
                    <th scope="col" className="mHideCol">
                      Notes
                    </th>
                    <th scope="col" className="num">
                      Amount
                    </th>
                    <th scope="col">
                      <span className="sr">Edit</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {shown.map((x) => (
                    <tr key={x.id} onClick={() => open('expense', { item: x })}>
                      <td>
                        <button
                          className="plain"
                          aria-label={
                            'Edit expense ' +
                            x.ref +
                            ', ' +
                            x.category +
                            ', ' +
                            money(x.amount) +
                            ', ' +
                            displayDate(x.date)
                          }
                        >
                          <strong>{x.category}</strong>
                        </button>
                        <small className="sub mOnlyBlock">
                          {[displayDate(x.date), x.note].filter(Boolean).join(' · ')}
                        </small>
                      </td>
                      <td className="nowrap mHideCol">{displayDate(x.date)}</td>
                      <td className="mHideCol">
                        {x.note ? (
                          <span className="clamp" title={x.note}>
                            {x.note}
                          </span>
                        ) : (
                          <span className="nil">—</span>
                        )}
                      </td>
                      <td className="num">
                        <strong>{money(x.amount)}</strong>
                      </td>
                      <td>
                        <ChevronRight size={16} aria-hidden="true" />
                      </td>
                    </tr>
                  ))}
                  <tr className="totalRow">
                    <td>Total · {plural(list.length, 'expense')}</td>
                    <td className="mHideCol" />
                    <td className="mHideCol" />
                    <td className="num">
                      <strong>{money(total)}</strong>
                    </td>
                    <td />
                  </tr>
                </tbody>
              </table>
            </div>
            {list.length > 25 && (
              <div className="pagination">
                <button className="link" onClick={() => setAll(!all)}>
                  {all ? 'Show fewer' : 'Show all ' + list.length}
                </button>
              </div>
            )}
          </>
        ) : (
          <Empty
            Icon={Receipt}
            action={
              <button className="btn primary" onClick={() => open('expense')}>
                <Plus aria-hidden="true" />
                Record expense
              </button>
            }
          >
            {expenses.length
              ? 'No expenses match these filters.'
              : 'No expenses yet. Record labour, rent, levies and other running costs to see your net profit.'}
          </Empty>
        )}
      </article>
      {byCategory.length > 0 && (
        <article className="card padded">
          <h2>By category · {filter.period.toLowerCase()}</h2>
          <ul className="shares">
            {byCategory.map((c) => {
              const share = Math.round((c.amount / (total || 1)) * 1000) / 10
              return (
                <li key={c.category}>
                  <span>{c.category}</span>
                  <span className="meter" aria-hidden="true">
                    <b style={{ width: share + '%' }} />
                  </span>
                  <strong>{money(c.amount)}</strong>
                  <small>{share}%</small>
                </li>
              )
            })}
          </ul>
        </article>
      )}
    </>
  )
}

// Add or edit one expense. Unsaved input is protected by the Modal's discard guard.
export function Expense({ item: stale }) {
  const { db, save, busy } = useApp()
  const list = db.expenses || []
  const item = stale && (list.find((x) => x.id === stale.id) || null)
  const [deleting, setDeleting] = useState(false)
  function submit(e) {
    e.preventDefault()
    const data = Object.fromEntries(new FormData(e.target))
    const value = {
      id: item?.id || id(),
      date: data.date,
      category: data.category,
      amount: Math.round(Number(data.amount) * 100),
      note: data.note.trim(),
    }
    save(
      {
        ...db,
        expenses: item ? list.map((x) => (x.id === item.id ? value : x)) : [...list, value],
      },
      (item ? 'Expense updated · ' : 'Expense recorded · ') + money(value.amount),
    )
  }
  if (stale && !item)
    return (
      <Modal title="Expense">
        <Empty>This expense was deleted.</Empty>
      </Modal>
    )
  return (
    <Modal title={item ? 'Edit expense' : 'Record expense'}>
      <p className="hint">
        Labour, rent, levies and other running costs. Transport on a purchase or sale goes on that
        trade.
      </p>
      <form onSubmit={submit}>
        <div className="fields">
          <label>
            Date
            <input type="date" name="date" required max={today()} defaultValue={item?.date || today()} />
          </label>
          <label>
            Category
            <Select
              name="category"
              required
              defaultValue={item?.category || ''}
              placeholder="Select category"
              options={categories()}
            />
          </label>
          <label>
            Amount (₦)
            <input
              type="number"
              name="amount"
              inputMode="decimal"
              required
              min=".01"
              step=".01"
              max="1000000000000"
              placeholder="0"
              defaultValue={item ? item.amount / 100 : ''}
              onWheel={(e) => e.currentTarget.blur()}
            />
          </label>
          <label className="full">
            Notes (optional)
            <input
              name="note"
              maxLength={500}
              defaultValue={item?.note || ''}
              placeholder="e.g. 12 labourers offloading a trailer at Kano Central"
            />
          </label>
        </div>
        {deleting ? (
          <div className="confirm" role="alertdialog" aria-labelledby="delete-expense">
            <p id="delete-expense">
              Delete this {item.category.toLowerCase()} expense of {money(item.amount)}? You can undo
              this right after.
            </p>
            <div className="actions">
              <button type="button" className="btn" autoFocus onClick={() => setDeleting(false)}>
                Cancel
              </button>
              <button
                type="button"
                className="btn danger"
                disabled={busy}
                onClick={() =>
                  save({ ...db, expenses: list.filter((x) => x.id !== item.id) }, 'Expense deleted')
                }
              >
                Delete expense
              </button>
            </div>
          </div>
        ) : (
          <Submit label={item ? 'Save changes' : 'Record expense'}>
            {item && (
              <button
                type="button"
                className="icon red"
                aria-label="Delete expense"
                title="Delete"
                onClick={() => setDeleting(true)}
              >
                <Trash2 aria-hidden="true" />
              </button>
            )}
          </Submit>
        )}
      </form>
    </Modal>
  )
}
