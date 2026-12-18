import React, { useEffect, useMemo, useRef, useState } from 'react'
import { Pencil, Printer, Trash2, ArrowRight, Plus, Copy, Truck } from 'lucide-react'
import { today, id, money, displayDate, grams, total, sum, calculate, num, day } from './ledger'
import { maxWithdrawal, allUnits, MAX_DUE } from './ledger'
import { perKg, balanceOf } from './insights'
import { Context, Modal, Submit, Select, useApp, weight, quantity, partners } from './ui'
import { Summary, Status } from './ui'
import { toKobo, stopWheel, plural, nameTaken, takenMessage, byName } from './Features'
import { Overdue, Letterhead, BankDetails, route } from './Features'
import './b.css'

const entriesOf = (list, entry) => list.map((e) => (e.id === entry.id ? entry : e))
// Integer fields are stored scaled (units ×1000, prices in kobo); inputs keep the typed text.
const scales = { units: 1000, bag: 1, rate: 100, fee: 100 }
const shown = (t) =>
  Object.fromEntries(Object.entries(scales).map(([k, s]) => [k, t[k] ? String(t[k] / s) : '']))
// validate() limits: quantities up to 1e12 g, money up to 1e14 kobo (₦1 trillion).
const MAX_GRAMS = 1e12,
  MAX_KOBO = 1e14
const refOf = (entryId) => 'TX-' + entryId.slice(0, 8).toUpperCase()
const isDate = (v) => /^\d{4}-\d\d-\d\d$/.test(v || '')
// Kilograms in one unit of the trade; prices are per unit.
const kgPer = (unit, bag) => (unit === 't' ? 1000 : unit === 'bags' ? bag : 1)
export const unitName = (unit) => (unit === 'bags' ? 'bag' : unit === 't' ? 'tonne' : 'kg')
function Pick({ label, list, value, change, allowNew }) {
  const options = byName(list)
  return (
    <label>
      {label}
      <Select
        aria-label={label}
        required
        placeholder={'Select ' + label.toLowerCase()}
        value={value}
        options={allowNew ? [{ id: 'new', name: '+ Add new ' + label.toLowerCase() }, ...options] : options}
        onChange={(e) => change(e.target.value)}
      />
    </label>
  )
}
export function Trade({ type, row, copy, contact = '', product = '', warehouse }) {
  const app = useApp(),
    { db, rows, stock, save, fail } = app
  const original = db.entries.find((e) => e.id === row?.id)
  const role = partners[type],
    buy = type === 'Purchase'
  // A new trade (not an edit and not "Record similar") takes the product's defaults and a price
  // suggestion; edits and copies keep what they were given.
  const fresh = !original && !copy
  // The warehouse that holds the most of a product, for sales, transfers and losses.
  function fullest(productId, fallback) {
    const batches = stock?.find((p) => p.id === productId)?.batches || []
    const by = new Map()
    for (const l of batches) by.set(l.warehouse, (by.get(l.warehouse) || 0) + l.qty)
    let best = fallback,
      most = 0
    for (const [w, q] of by) if (q > most && db.warehouses.some((x) => x.id === w)) [best, most] = [w, q]
    return best
  }
  // Last price per kg for this kind of trade and product, from the newest such trade.
  function lastPrice(productId) {
    if (!role || !productId || productId === 'new') return null
    const r = rows.find((x) => x.type === type && x.product === productId && x.qty)
    return r ? { perKg: perKg(r.value, r.qty), date: r.date } : null
  }
  const suggestion = (x) => {
    const last = lastPrice(x.product)
    return last ? last.perKg * kgPer(x.unit, x.bag) : 0
  }
  const [t, set] = useState(() => {
    // Stored kg and tonne trades have no bag weight: take the product's in case of a switch to bags.
    const bagOf = (x) => x.bag || db.products.find((p) => p.id === x.product)?.bag || 50
    if (original) return { dueDate: '', ...original, bag: bagOf(original) }
    if (copy)
      return {
        ...copy,
        id: id(),
        type,
        to: copy.to || '',
        date: today(),
        dueDate: '',
        bag: bagOf(copy),
        payments: [],
      }
    const p = db.products.find((x) => x.id === product)
    const base = {
      id: id(),
      type,
      contact: contact || (role && !db.contacts.some((c) => c.role === role) ? 'new' : ''),
      product: product || (!db.products.length && buy ? 'new' : ''),
      warehouse:
        warehouse || (product && !buy ? fullest(product, db.warehouses[0].id) : db.warehouses[0].id),
      to: '',
      date: today(),
      dueDate: '',
      unit: p?.unit || 'kg',
      units: 0,
      bag: p?.bag || 50,
      rate: 0,
      fee: 0,
      note: '',
      payments: [],
    }
    return { ...base, rate: suggestion(base) }
  })
  const [text, setText] = useState(() => shown(t))
  const [newContact, setContact] = useState(''),
    [newProduct, setProduct] = useState(''),
    [phone, setPhone] = useState('')
  const [payment, setPayment] = useState('Paid'),
    [partial, setPartial] = useState('')
  // Choices the user made themselves are never overwritten by defaults.
  const touched = useRef({ warehouse: !!warehouse || !fresh, unit: !fresh, due: !!original })
  const quantityRef = useRef(),
    shortfallRef = useRef(),
    limitRef = useRef()
  // Any change to the form makes an earlier save error stale.
  const patch = (fields) => {
    fail('')
    set({ ...t, ...fields })
  }
  // Product, unit or bag weight changed: refresh the defaults that depend on them.
  function change(fields) {
    const next = { ...t, ...fields }
    const texts = {}
    if (fresh && 'product' in fields) {
      const p = db.products.find((x) => x.id === fields.product)
      if (p && !touched.current.unit) {
        next.unit = p.unit || 'kg'
        next.bag = p.bag || 50
        texts.bag = String(next.bag)
      }
      if (!buy && !touched.current.warehouse && fields.product && fields.product !== 'new') {
        next.warehouse = fullest(fields.product, t.warehouse)
        if (next.to === next.warehouse) next.to = ''
      }
    }
    // Keep the price a suggestion only while the user has not typed their own.
    if (fresh && role && (t.rate === 0 || t.rate === suggestion(t))) {
      next.rate = suggestion(next)
      texts.rate = next.rate ? String(next.rate / 100) : ''
    }
    if (Object.keys(texts).length) setText({ ...text, ...texts })
    patch(next)
  }
  const field = (k) => ({ value: t[k] ?? '', onChange: (e) => patch({ [k]: e.target.value }) })
  const number = (k) => ({
    type: 'number',
    inputMode: 'decimal',
    step: 1 / scales[k],
    min: 1 / scales[k],
    required: true,
    placeholder: '0',
    value: text[k],
    onWheel: stopWheel,
    onChange: (e) => {
      const value = Math.round(Number(e.target.value) * scales[k])
      if (k === 'bag') {
        touched.current.unit = true
        // The price per bag follows the bag weight while it is still the suggestion.
        if (fresh && role && (t.rate === 0 || t.rate === suggestion(t))) {
          const rate = suggestion({ ...t, bag: value })
          setText({ ...text, bag: e.target.value, rate: rate ? String(rate / 100) : '' })
          return patch({ bag: value, rate })
        }
        setText({ ...text, bag: e.target.value })
        return patch({ bag: value })
      }
      setText({ ...text, [k]: e.target.value })
      patch({ [k]: value })
    },
  })
  const qty = grams(t),
    valid = Number.isSafeInteger(qty) && qty > 0
  const value = Number.isSafeInteger(t.units) && Number.isSafeInteger(t.rate) ? total(t) : 0
  // The most this entry can take at its date, warehouse and product while every later entry (e.g.
  // sales from a transferred lot) still has its stock. An edit keeps its place in entry order.
  // Only recomputed when one of these fields changes, not on each quantity keystroke.
  const dated = isDate(t.date)
  const available = useMemo(() => {
    if (buy || !t.product || t.product === 'new' || !t.warehouse || !dated) return 0
    return maxWithdrawal(db, { ...t, contact: '', to: t.to || '' })
  }, [db, buy, dated, t.id, t.type, t.product, t.warehouse, t.to, t.date])
  // Dry run of the whole ledger with the draft: catches backdated shortfalls and gives the cost of
  // goods. Needs a complete date: an empty one would sort first and report a bogus shortfall.
  const check = useMemo(() => {
    if (!t.product || t.product === 'new' || !valid || !dated || (buy && !original)) return null
    const entry = { ...t, contact: t.contact === 'new' ? '' : t.contact, to: t.to || '' }
    try {
      const data = {
        ...db,
        entries: original ? entriesOf(db.entries, entry) : [...db.entries, entry],
      }
      return { row: calculate(data).rows.find((r) => r.id === t.id) }
    } catch (e) {
      // A transfer too small for what is taken later from its destination: say how much is needed.
      // (Only for later dates; a same-day or earlier shortfall does not depend on this quantity.)
      const later = db.entries.find((x) => x.id === e.entry)?.date > t.date
      const floor =
        type === 'Transfer' && e.warehouse === t.to && later && e.shortfall
          ? ' Transfer at least ' + weight(qty + e.shortfall) + '.'
          : ''
      return { error: friendly(e.message) + floor }
    }
  }, [db, t])
  // Errors name this draft by its reference, which the user has not seen yet.
  function friendly(message) {
    return message && message.replaceAll(refOf(t.id), 'this ' + type.toLowerCase())
  }
  const over = !buy && valid && !!t.product && dated && qty > available
  const here = db.warehouses.find((w) => w.id === t.warehouse)?.name || 'this warehouse'
  const when = t.date && t.date !== today() ? ' on ' + displayDate(t.date) : ''
  function useAll() {
    // Keep whole bags or tonnes when the quantity allows, otherwise switch to kilograms.
    const { unit, units } = allUnits(available, t.unit, t.bag)
    patch({ unit, units })
    setText({ ...text, units: String(units / 1000) })
    quantityRef.current?.focus()
  }
  // The unit came from the product's defaults, not from the user: say so next to the Unit field,
  // so a number typed "in kg" is not recorded as bags or tonnes unnoticed.
  const chosen = db.products.find((p) => p.id === t.product)
  const usual =
    fresh && !touched.current.unit && chosen && t.unit !== 'kg' && (chosen.unit || 'kg') === t.unit
      ? t.unit === 'bags'
        ? 'bags of ' + t.bag + ' kg'
        : 'tonnes'
      : ''
  const last = fresh ? lastPrice(t.product) : null
  const isSuggested = !!last && t.rate > 0 && t.rate === suggestion(t)
  const perKgNow = role && t.rate > 0 && t.unit !== 'kg' ? perKg(t.rate, kgPer(t.unit, t.bag) * 1000) : 0
  // Payments: new trades choose a status; edits keep their recorded payments.
  const paidBefore = original ? sum(original.payments, (p) => p.amount) : 0
  const paidNow = original ? paidBefore : payment === 'Paid' ? value : payment === 'Partial' ? toKobo(partial) || 0 : 0
  const owing = role && (original ? value > paidBefore : payment !== 'Paid')
  const person = db.contacts.find((c) => c.id === t.contact)
  const terms = person?.terms || 0
  // Due date: the contact's payment terms fill it in until the user sets one.
  const dueDefault = terms > 0 && dated ? day(t.date, terms) : ''
  const dueDate = touched.current.due ? t.dueDate || '' : dueDefault
  // Credit limit (buyers): a warning only, never a block.
  let limitWarning = ''
  if (type === 'Sale' && person?.limit > 0) {
    const before =
      balanceOf(rows, person.id) - (original ? rows.find((r) => r.id === original.id)?.due || 0 : 0)
    const after = before + Math.max(0, value - paidNow)
    if (after > person.limit)
      limitWarning =
        (value > 0
          ? `${person.name} would owe you ${money(after)}, over the ${money(person.limit)} credit limit.`
          : `${person.name} already owes you ${money(before)}, over the ${money(person.limit)} credit limit.`) +
        ' You can still record this sale.'
  }
  // The ledger's limits, said up front with the actual numbers instead of failing after submit.
  const tooBig = [
    (qty > MAX_GRAMS || t.units > MAX_GRAMS) &&
      'The quantity can be at most ' + weight(MAX_GRAMS) + ' (1,000,000 tonnes).',
    role && t.rate > MAX_KOBO && 'The price can be at most ' + money(MAX_KOBO) + ' per ' + unitName(t.unit) + '.',
    role && t.rate <= MAX_KOBO && value > MAX_KOBO && 'The total can be at most ' + money(MAX_KOBO) + '.',
    role && t.fee > MAX_KOBO && 'Transport can be at most ' + money(MAX_KOBO) + '.',
  ]
    .filter(Boolean)
    .join(' ')
  function submit(e) {
    e.preventDefault()
    if (tooBig) {
      fail('')
      limitRef.current?.scrollIntoView({ block: 'nearest' })
      return limitRef.current?.focus()
    }
    // The dry run already knows this would be rejected: point at the explanation instead.
    if (over || check?.error) {
      fail('')
      const note = shortfallRef.current
      note?.scrollIntoView({ block: 'nearest' })
      if (over) quantityRef.current?.focus()
      else note?.focus()
      return
    }
    if (t.contact === 'new' && nameTaken(db.contacts, newContact, { role }))
      return fail(takenMessage(role.toLowerCase(), newContact))
    if (t.product === 'new' && nameTaken(db.products, newProduct))
      return fail(takenMessage('product', newProduct))
    if (owing && dueDate && dueDate < t.date)
      return fail('The due date cannot be before the trade date.')
    const data = structuredClone(db),
      entry = { ...t }
    if (type !== 'Transfer') entry.to = ''
    // Only trades carry a due date, and only while something is (or may be) owed.
    if (role) entry.dueDate = owing || original ? dueDate : ''
    else delete entry.dueDate
    if (t.contact === 'new') {
      entry.contact = id()
      data.contacts.push({ id: entry.contact, name: newContact.trim(), phone: phone.trim(), address: '', role })
    }
    if (t.product === 'new') {
      entry.product = id()
      data.products.push({
        id: entry.product,
        name: newProduct.trim(),
        threshold: 0,
        // The first purchase sets the product's default unit for later trades.
        unit: t.unit,
        bag: t.unit === 'bags' ? t.bag : 50,
      })
    }
    if (original) {
      if (value < paidBefore)
        return fail('The total is less than payments already recorded. Correct the payments first.')
      data.entries = entriesOf(db.entries, entry)
    } else {
      if (role && payment !== 'Unpaid') {
        const amount = payment === 'Paid' ? value : toKobo(partial)
        if (payment === 'Partial' && !(amount >= 1))
          return fail('Enter the amount paid, or choose Unpaid.')
        if (payment === 'Partial' && amount >= value)
          return fail('Partial payment must be less than the total. Choose Paid for full payment.')
        entry.payments = [{ id: id(), amount, date: t.date }]
      }
      data.entries.push(entry)
    }
    save(data, type + (original ? ' updated' : ' recorded'))
  }
  const shortId = 'shortfall-' + t.id
  const transfer = type === 'Transfer'
  const contactFields = role && (
    <>
      <Pick
        label={role}
        list={db.contacts.filter((c) => c.role === role)}
        allowNew
        value={t.contact}
        change={(contact) => {
          if (!original) touched.current.due = false
          patch({ contact })
        }}
      />
      {t.contact === 'new' && (
        <>
          <label>
            {role} name
            <input required maxLength={80} value={newContact} onChange={(e) => setContact(e.target.value)} />
          </label>
          <label>
            Phone (optional)
            <input
              type="tel"
              maxLength={40}
              placeholder="0803 123 4567"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
            />
          </label>
        </>
      )}
    </>
  )
  const productField = (
    <>
      <Pick
        label="Product"
        list={db.products}
        value={t.product}
        change={(product) => change({ product })}
        allowNew={buy}
      />
      {t.product === 'new' && (
        <label>
          Product name
          <input
            required
            maxLength={80}
            value={newProduct}
            onChange={(e) => setProduct(e.target.value)}
            placeholder="e.g. Maize"
          />
        </label>
      )}
    </>
  )
  const dueField = owing && (
    <label>
      Due date (optional)
      <input
        type="date"
        min={dated ? t.date : '1900-01-01'}
        max={MAX_DUE}
        value={dueDate}
        onChange={(e) => {
          touched.current.due = true
          patch({ dueDate: e.target.value })
        }}
      />
      {!touched.current.due && dueDefault && (
        <small className="hint">
          From {person.name}’s payment terms ({plural(terms, 'day')})
        </small>
      )}
    </label>
  )
  const notes = (
    <label className={role ? '' : 'full'}>
      Notes (optional)
      <input
        {...field('note')}
        maxLength={500}
        placeholder="Vehicle, waybill, grade or other details"
      />
    </label>
  )
  return (
    <Context.Provider value={{ ...app, error: friendly(app.error) }}>
      <Modal title={(original ? 'Edit ' : 'Record ') + type.toLowerCase()} wide>
        <form onSubmit={submit} className="tradeForm">
          {/* One order for every type: date, who, what, where, how much, money, payment, notes. */}
          <div className="fields">
            <label>
              Date
              <input type="date" {...field('date')} min="1900-01-01" max={today()} required />
            </label>
            {role ? contactFields : productField}
            {role && productField}
            <Pick
              label={transfer ? 'From warehouse' : 'Warehouse'}
              list={db.warehouses}
              value={t.warehouse}
              change={(warehouse) => {
                touched.current.warehouse = true
                patch({ warehouse, to: t.to === warehouse ? '' : t.to })
              }}
            />
            {transfer && (
              <Pick
                label="To warehouse"
                list={db.warehouses.filter((x) => x.id !== t.warehouse)}
                value={t.to}
                change={(to) => patch({ to })}
              />
            )}
            {!buy && (
              <div
                id={over ? shortId : undefined}
                ref={over ? shortfallRef : undefined}
                className={'note full' + (over ? ' warn' : '')}
                role={over ? 'alert' : undefined}
              >
                {!db.products.length ? (
                  'Record a purchase first to bring stock into your warehouse.'
                ) : !t.product ? (
                  'Select a product to see available stock.'
                ) : !dated ? (
                  'Enter the date to see available stock.'
                ) : over ? (
                  <span className="pair">
                    <span>
                      Only {weight(available)} available at {here}
                      {when}. Reduce the quantity
                      {available ? '' : ' or choose another warehouse or date'}.
                    </span>
                    {available > 0 && (
                      <button type="button" className="link" onClick={useAll}>
                        Use all available
                      </button>
                    )}
                  </span>
                ) : (
                  <span className="pair">
                    <span>
                      Available at {here}
                      {when} · {weight(available)}
                    </span>
                    {available > 0 && (!valid || qty < available) && (
                      <button type="button" className="link" onClick={useAll}>
                        Use all available
                      </button>
                    )}
                  </span>
                )}
              </div>
            )}
            {/* Quantity, unit and bag weight share one row so the pairs below stay aligned. */}
            <div className="full qtyRow">
              <label>
                Quantity
                <input
                  {...number('units')}
                  ref={quantityRef}
                  aria-describedby={over ? shortId : undefined}
                  aria-invalid={over || undefined}
                  step={t.unit === 'bags' ? 1 : 0.001}
                  min={t.unit === 'bags' ? 1 : 0.001}
                  max={MAX_GRAMS / 1000 / kgPer(t.unit, t.bag || 1)}
                />
                {/* Bags and tonnes: always show what the number means in kilograms. */}
                {t.unit !== 'kg' && valid && (
                  <small className="hint weightHint">
                    = <b>{weight(qty)}</b>
                  </small>
                )}
              </label>
              <label>
                Unit
                <Select
                  aria-label="Unit"
                  value={t.unit}
                  onChange={(e) => {
                    touched.current.unit = true
                    change({ unit: e.target.value })
                  }}
                  options={[
                    { id: 'kg', name: 'Kilograms (kg)' },
                    { id: 'bags', name: 'Bags' },
                    { id: 't', name: 'Tonnes (t)' },
                  ]}
                />
                {usual && (
                  <small className="hint usualUnit">
                    Usual unit for {chosen.name}: {usual}
                  </small>
                )}
              </label>
              {t.unit === 'bags' && (
                <label>
                  Weight per bag (kg)
                  <input {...number('bag')} max={1000} />
                </label>
              )}
            </div>
            {role && (
              <>
                <label>
                  Price per {unitName(t.unit)} (₦)
                  <input {...number('rate')} max={MAX_KOBO / 100} />
                  {isSuggested ? (
                    <small className="hint suggested">
                      Last price · {money(last.perKg)} per kg on {displayDate(last.date)}. Change it if
                      the price has moved.
                    </small>
                  ) : (
                    t.rate > 0 && (
                      <small className="hint">
                        {money(t.rate)} per {unitName(t.unit)}
                        {perKgNow > 0 && ' ≈ ' + money(perKgNow) + ' per kg'}
                      </small>
                    )
                  )}
                </label>
                <label>
                  Transport / haulage (₦)
                  <input {...number('fee')} required={false} min="0" max={MAX_KOBO / 100} />
                  {t.fee > 0 && <small className="hint">{money(t.fee)}</small>}
                </label>
                {!original && (
                  <label>
                    Payment status
                    <Select
                      aria-label="Payment status"
                      value={payment}
                      onChange={(e) => setPayment(e.target.value)}
                      options={['Paid', 'Partial', 'Unpaid']}
                    />
                  </label>
                )}
                {original && dueField}
              </>
            )}
            {notes}
            {!original && payment === 'Partial' && role && (
              <label>
                Amount paid (₦)
                <input
                  type="number"
                  inputMode="decimal"
                  step=".01"
                  min=".01"
                  max={value > 1 ? (value - 1) / 100 : undefined}
                  required
                  value={partial}
                  onWheel={stopWheel}
                  onChange={(e) => setPartial(e.target.value)}
                />
                {value > 0 && toKobo(partial) > 0 && toKobo(partial) < value && (
                  <small className="hint">
                    {money(toKobo(partial))} paid · still owed {money(value - toKobo(partial))}
                  </small>
                )}
              </label>
            )}
            {!original && dueField}
          </div>
          {check?.error && !over && (
            <div className="note warn" role="alert" ref={shortfallRef} tabIndex={-1}>
              {check.error}
            </div>
          )}
          {limitWarning && (
            <div className="note warn" role="status">
              {limitWarning}
            </div>
          )}
          {tooBig && (
            <div className="note warn" role="alert" ref={limitRef} tabIndex={-1}>
              {tooBig}
            </div>
          )}
          <div className="total">
            <span>
              {valid ? weight(qty) : '0 kg'}
              {t.unit !== 'kg' && valid && <small className="hint"> · {quantity(t)}</small>}
            </span>
            {role && <strong>Total · {money(value)}</strong>}
          </div>
          {type === 'Sale' && check?.row && value > 0 && (
            <div className="preview">
              <span>
                Cost of these goods (oldest stock first) <b>{money(check.row.cost)}</b>
              </span>
              <span>
                Gross profit{' '}
                <b className={check.row.profit < 0 ? 'red' : ''}>{money(check.row.profit)}</b>
                <small className="hint">
                  {' '}
                  · {num(Math.round((check.row.profit / value) * 1000) / 10)}% margin
                </small>
              </span>
            </div>
          )}
          {original && (
            <p>
              Recorded payments stay unchanged. Editing a past entry recalculates stock and batch costs.
            </p>
          )}
          <Submit label={original ? 'Save changes' : 'Record ' + type.toLowerCase()} />
        </form>
      </Modal>
    </Context.Provider>
  )
}

// Printable documents for a transaction. Hidden on screen; Detail's print buttons pick one by
// setting body[data-print]. They leave out notes, profit, transport and sourcing.
function PrintDocs({ r }) {
  const { db } = useApp()
  const profile = db.profile
  const sale = r.type === 'Sale',
    trade = sale || r.type === 'Purchase'
  const lines = (r, priced) => (
    <tbody>
      <tr>
        <td>{r.item.name}</td>
        <td className="num">{quantity(r)}</td>
        <td className="num">{weight(r.qty)}</td>
        {priced && (
          <>
            <td className="num">
              {money(r.rate)} / {unitName(r.unit)}
            </td>
            <td className="num">{money(r.value)}</td>
          </>
        )}
      </tr>
    </tbody>
  )
  const party = (title, name, ...details) => (
    <div>
      <b>{title}</b>
      <span>{name}</span>
      {details.filter(Boolean).map((d, i) => (
        <small key={i}>{d}</small>
      ))}
    </div>
  )
  return (
    <div className="printDocs">
      {trade && (
        <div className="printDoc receiptDoc">
          <Letterhead profile={profile} title={sale ? 'Sales receipt' : 'Purchase voucher'}>
            <small>No. {r.ref}</small>
            <small>Date {displayDate(r.date)}</small>
            {r.dueDate && r.due > 0 && <small>Due {displayDate(r.dueDate)}</small>}
          </Letterhead>
          <div className="docParties">
            {party(sale ? 'Bill to' : 'Supplier', r.person?.name, r.person?.phone, r.person?.address)}
            {party(sale ? 'Dispatched from' : 'Delivered to', r.location.name, r.location.address)}
          </div>
          <table className="docLines">
            <thead>
              <tr>
                <th>Description</th>
                <th className="num">Quantity</th>
                <th className="num">Net weight</th>
                <th className="num">Unit price</th>
                <th className="num">Amount</th>
              </tr>
            </thead>
            {lines(r, true)}
            <tfoot>
              <tr>
                <td colSpan={4}>Total</td>
                <td className="num">{money(r.value)}</td>
              </tr>
              <tr>
                <td colSpan={4}>Paid</td>
                <td className="num">{money(r.paid)}</td>
              </tr>
              <tr className="balance">
                <td colSpan={4}>Balance {sale ? 'to pay' : 'owed'}</td>
                <td className="num">{money(r.due)}</td>
              </tr>
            </tfoot>
          </table>
          {r.payments.length > 0 && (
            <p className="docPayments">
              Payments:{' '}
              {r.payments.map((p) => displayDate(p.date) + ' ' + money(p.amount)).join(' · ')}
            </p>
          )}
          {sale && <BankDetails profile={profile} />}
          <div className="signatures">
            <span>{sale ? 'Received by (buyer)' : 'Received by (supplier)'}</span>
            <span>For {profile.business}</span>
          </div>
        </div>
      )}
      {(sale || r.type === 'Transfer') && (
        <div className="printDoc waybillDoc">
          <Letterhead profile={profile} title="Waybill">
            <small>No. {r.ref}</small>
            <small>Date {displayDate(r.date)}</small>
          </Letterhead>
          <div className="docParties">
            {party('From', r.location.name, r.location.address)}
            {sale
              ? party('To', r.person?.name, r.person?.phone, r.person?.address)
              : party('To', r.destination?.name, r.destination?.address)}
          </div>
          <table className="docLines">
            <thead>
              <tr>
                <th>Goods</th>
                <th className="num">Quantity</th>
                <th className="num">Net weight</th>
              </tr>
            </thead>
            {lines(r, false)}
          </table>
          <div className="fillLines">
            <span>Driver’s name</span>
            <span>Driver’s phone</span>
            <span>Vehicle number</span>
          </div>
          <div className="signatures three">
            <span>Dispatched by</span>
            <span>Driver</span>
            <span>Received by (name and date)</span>
          </div>
        </div>
      )}
    </div>
  )
}
// Print one of the documents above. The attribute is removed once the print dialog closes.
function printAs(kind) {
  document.body.dataset.print = kind
  addEventListener('afterprint', () => delete document.body.dataset.print, { once: true })
  window.print()
}

export function Detail({ row }) {
  const { db, rows, open, save, busy } = useApp()
  // The prop is a snapshot; after a payment save (dialog kept open) read the fresh row by id.
  const r = rows.find((x) => x.id === row.id) || row
  const [pay, setPay] = useState(false),
    [amount, setAmount] = useState(String(r.due / 100)),
    [date, setDate] = useState(today())
  const [deleting, setDeleting] = useState(null)
  // Focus handling around the inline confirmation, which replaces the buttons that opened it.
  const opener = useRef(null),
    confirmRef = useRef(),
    addRef = useRef(),
    headingRef = useRef(),
    // Counts forms and prompts the user opens; a save that finishes later leaves newer ones alone.
    opened = useRef(0),
    [refocus, setRefocus] = useState(null)
  useEffect(() => {
    if (deleting) confirmRef.current?.querySelector('button')?.focus()
  }, [deleting])
  useEffect(() => {
    if (!refocus) return
    const back = refocus.target
    ;(back?.isConnected ? back : addRef.current || headingRef.current)?.focus()
  }, [refocus])
  function ask(what, e) {
    opened.current++
    opener.current = e.currentTarget
    setPay(false)
    setDeleting(what)
  }
  function cancelDelete() {
    setDeleting(null)
    setRefocus({ target: opener.current })
  }
  const original = db.entries.find((e) => e.id === r.id)
  // For a purchase: withdrawals made from it at its own warehouse. Stock it sent elsewhere shows as
  // the transfer; what was later taken from the transferred lot belongs to the transfer, not here
  // (listing both would count the same goods twice).
  const uses = rows.flatMap((row) =>
    row.warehouse === r.warehouse
      ? row.sources.filter((l) => l.source.id === r.id).map((l) => ({ ...l, source: row }))
      : [],
  )
  async function payments(list, message) {
    if (!original) return
    const at = opened.current
    const ok = await save(
      { ...db, entries: entriesOf(db.entries, { ...original, payments: list }) },
      message,
      { keepOpen: true },
    )
    // Something was opened while the save ran (e.g. Add payment after Remove): keep it open.
    if (ok && opened.current === at) {
      // The control that was used (Save payment or Remove) is gone: land on Add payment, or the
      // Payments heading when nothing is left to pay.
      setRefocus({ target: null })
      setPay(false)
      setDeleting(null)
    }
    return ok
  }
  function remove() {
    if (deleting === 'transaction')
      save({ ...db, entries: db.entries.filter((e) => e.id !== r.id) }, 'Transaction removed')
    else payments(original.payments.filter((e) => e.id !== deleting), 'Payment removed')
  }
  const sale = r.type === 'Sale',
    trade = sale || r.type === 'Purchase'
  return (
    <Modal title={r.type + ' · ' + r.ref} wide>
      <PrintDocs r={r} />
      <div className="pair">
        <span>{displayDate(r.date)}</span>
        {!!r.value && (
          <span className="badges">
            <Status status={r.status} />
            <Overdue row={r} />
          </span>
        )}
      </div>
      <p className="itemTitle">
        {r.item.name} · {quantity(r)}
      </p>
      <dl>
        {r.person && (
          <>
            <dt>{partners[r.type]}</dt>
            <dd>
              {r.person.name} {r.person.phone}
            </dd>
          </>
        )}
        <dt>Warehouse</dt>
        <dd>
          {r.location.name}
          {r.destination ? ' → ' + r.destination.name : ''}
        </dd>
        <dt>Net weight</dt>
        <dd>{weight(r.qty)}</dd>
        {!!r.value && (
          <>
            <dt>Unit price</dt>
            <dd>
              {money(r.rate)} per {unitName(r.unit)}
            </dd>
            <dt>Total</dt>
            <dd>{money(r.value)}</dd>
          </>
        )}
        {trade && r.dueDate && (
          <>
            <dt>Due date</dt>
            <dd className={r.overdue ? 'red' : ''}>
              {displayDate(r.dueDate)}
              {r.overdue && r.daysOverdue > 0 ? ' · ' + plural(r.daysOverdue, 'day') + ' overdue' : ''}
            </dd>
          </>
        )}
      </dl>
      {!!r.value && (
        <Summary
          items={[
            ['Paid', money(r.paid)],
            [sale ? 'Still to collect' : 'Still to pay', money(r.due)],
          ]}
        />
      )}
      <div className="private">
        <dl>
          {!!r.value && (
            <>
              <dt>Transport</dt>
              <dd>{money(r.fee)}</dd>
            </>
          )}
          {r.type !== 'Purchase' && (
            <>
              <dt>Cost of these goods</dt>
              <dd>{money(r.cost)}</dd>
            </>
          )}
          {sale && (
            <>
              <dt>Gross profit</dt>
              <dd>{money(r.profit)}</dd>
            </>
          )}
          {r.note && (
            <>
              <dt>Notes</dt>
              <dd>{r.note}</dd>
            </>
          )}
        </dl>
      </div>
      {!!r.value && (
        <>
          <div className="pair">
            <h3 ref={headingRef} tabIndex={-1}>
              Payments
            </h3>
            {r.due > 0 && !pay && (
              <button
                ref={addRef}
                className="link"
                onClick={() => {
                  // Each new payment starts from today's date and the current balance.
                  opened.current++
                  setPay(true)
                  setAmount(String(r.due / 100))
                  setDate(today())
                  setDeleting(null)
                }}
              >
                <Plus />
                Add payment
              </button>
            )}
          </div>
          {r.payments.map((p) => (
            <div key={p.id} className="pair line">
              <span>{displayDate(p.date)}</span>
              <b>{money(p.amount)}</b>
              <button
                className="icon"
                aria-label={'Remove payment of ' + money(p.amount) + ' on ' + displayDate(p.date)}
                onClick={(e) => ask(p.id, e)}
              >
                <Trash2 size={15} />
              </button>
            </div>
          ))}
          {pay && (
            <form
              onSubmit={(e) => {
                e.preventDefault()
                payments(
                  [...original.payments, { id: id(), date, amount: toKobo(amount) }],
                  'Payment added · ' + money(toKobo(amount)),
                )
              }}
            >
              <div className="fields">
                <label>
                  Payment (₦)
                  <input
                    type="number"
                    inputMode="decimal"
                    min=".01"
                    step=".01"
                    required
                    autoFocus
                    onWheel={stopWheel}
                    max={r.due / 100}
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                  />
                  {toKobo(amount) > 0 && (
                    <small className="hint">
                      {money(toKobo(amount))}
                      {toKobo(amount) < r.due ? ' · ' + money(r.due - toKobo(amount)) + ' still owed after' : ''}
                    </small>
                  )}
                </label>
                <label>
                  Date
                  <input
                    type="date"
                    min={r.date}
                    max={today()}
                    required
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                  />
                </label>
              </div>
              <div className="actions">
                <button
                  type="button"
                  className="btn"
                  onClick={() => {
                    setPay(false)
                    setRefocus({ target: null })
                  }}
                >
                  Cancel
                </button>
                <button disabled={busy} className="btn primary">
                  {busy ? 'Saving…' : 'Save payment'}
                </button>
              </div>
            </form>
          )}
        </>
      )}
      <div className="private">
        {Boolean(r.sources.length || uses.length) && (
          <>
            <h3>
              {r.sources.length
                ? 'Taken from these purchases (oldest first)'
                : 'Stock taken from this purchase'}
            </h3>
            {(r.sources.length ? r.sources : uses).map(({ source, qty }, i) => (
              <button className="result" key={i} onClick={() => open('detail', { row: source })}>
                <span>
                  {source.ref} · {source.person?.name || route(source)}
                  <small>
                    {source.type} · {displayDate(source.date)} · {source.location.name}
                  </small>
                </span>
                {weight(qty)}
                <ArrowRight />
              </button>
            ))}
          </>
        )}
        {deleting ? (
          <div
            className="confirm"
            role="alertdialog"
            aria-labelledby={'confirm-' + r.id}
            ref={confirmRef}
          >
            <p id={'confirm-' + r.id}>
              Remove this {deleting === 'transaction' ? 'transaction and its payments' : 'payment'}?
              You can undo this right after.
            </p>
            <div className="actions">
              <button className="btn" onClick={cancelDelete}>
                Cancel
              </button>
              <button disabled={busy} className="btn danger" onClick={remove}>
                Remove
              </button>
            </div>
          </div>
        ) : (
          <div className="actions end">
            <button
              className="icon red"
              aria-label="Delete transaction"
              onClick={(e) => ask('transaction', e)}
            >
              <Trash2 />
            </button>
            {original && (
              <button
                className="btn"
                onClick={() => open('trade', { type: r.type, copy: original })}
              >
                <Copy />
                Record similar
              </button>
            )}
            {trade ? (
              <button className="btn" onClick={() => printAs('receipt')}>
                <Printer />
                {sale ? 'Print receipt' : 'Print voucher'}
              </button>
            ) : (
              r.type === 'Loss' && (
                <button className="btn" onClick={() => window.print()}>
                  <Printer />
                  Print
                </button>
              )
            )}
            {(sale || r.type === 'Transfer') && (
              <button className="btn" onClick={() => printAs('waybill')}>
                <Truck />
                Print waybill
              </button>
            )}
            <button
              className="btn primary"
              disabled={!original}
              onClick={() => open('trade', { row: r, type: r.type })}
            >
              <Pencil />
              Edit
            </button>
          </div>
        )}
      </div>
    </Modal>
  )
}
