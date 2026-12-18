// Help & guide dialog: a plain-language guide with contents, worked examples, glossary and FAQ.
// Every figure in the worked examples is checked by hand; keep them consistent if you edit one.
import React, { useRef } from 'react'
import { Modal } from './ui'

const shortcuts = [
  [['Ctrl', 'K'], 'Search products, people, trades and expenses'],
  [['/'], 'Search (when you are not typing in a field)'],
  [['?'], 'Open this guide'],
  [['↑', '↓'], 'Move through search results'],
  [['Enter'], 'Open the selected result or row'],
  [['Tab'], 'Move to the next button or field'],
  [['Esc'], 'Close the dialog or menu'],
]

const glossary = [
  [
    'FIFO (oldest stock first)',
    'First in, first out. When goods leave a warehouse, CropLedger takes them from the oldest purchase still in that warehouse. The cost of a sale is worked out from those purchases.',
  ],
  ['Batch', 'The stock that came in with one purchase. A batch keeps its supplier, date and cost, even after a transfer.'],
  [
    'Cost of goods',
    'What the goods you sold cost you: the purchase price plus transport paid to bring them in, taken from the oldest batches first.',
  ],
  ['Gross profit', 'Sales minus the cost of goods sold minus transport you paid on those sales.'],
  [
    'Net profit',
    'Gross profit minus stock losses (at cost) minus running expenses such as labour, rent and levies. This is what the business really made.',
  ],
  ['Margin', 'Gross profit as a share of sales. ₦289,000 profit on ₦1,050,000 of sales is a 27.5% margin.'],
  ['Outstanding', 'The part of a trade that has not been paid yet. Buyers owe you; you owe suppliers.'],
  ['Due date', 'The date by which a buyer should pay you, or you should pay a supplier.'],
  ['Overdue', 'Still unpaid after its due date. A trade without a due date is never overdue.'],
  [
    'Ageing of debts',
    'Unpaid amounts grouped by how long ago the trade happened: 0–30, 31–60, 61–90 and over 90 days. Older debts are harder to collect.',
  ],
  ['Transport', 'Haulage you paid on a trade. On a purchase it adds to the cost of the stock; on a sale it reduces the profit.'],
  ['Loss', 'Stock that is gone without a sale: spoilage, moisture damage, pests, theft or shrinkage. Recorded at cost.'],
  [
    'Days of cover',
    'How long your stock will last at your recent selling pace: stock on hand divided by the average kilograms sold per day over the last 30 days.',
  ],
  ['Stock value', 'What the stock on hand cost you, including inbound transport.'],
  ['Statement', 'A list of every trade and payment with one supplier or buyer, with a running balance. You can print it.'],
  ['Workspace', 'A separate set of records. The demo workspace holds sample data; My business holds your own.'],
]

const faq = [
  [
    'Why is my profit different from the money I have?',
    'Profit counts a sale when you make it, even if the buyer pays later. Cash only counts money that actually came in or went out. Credit sales, unpaid suppliers and stock still in the store all make the two differ. Reports shows both.',
  ],
  [
    'How do I record stock I already had before using CropLedger?',
    'Record it as a purchase with its original date and price. If you do not know the supplier, add one called “Opening stock”.',
  ],
  [
    'Why does the sale form say I can only sell a smaller quantity?',
    'CropLedger checks the stock in that warehouse on that date, and makes sure later sales and transfers still have their stock. Choose another warehouse or date, or record the missing purchase first.',
  ],
  [
    'I made a mistake in an old entry. What do I do?',
    'Open it and choose Edit. CropLedger recalculates the cost of every later sale. If you saved by mistake, choose Undo in the message that appears, or restore an earlier version in Settings.',
  ],
  [
    'A buyer paid part of what they owe across several trades.',
    'Open the buyer and choose Receive payment. Enter the amount once and CropLedger shares it across their open trades, oldest first.',
  ],
  [
    'My bags are not all the same weight.',
    'Record them in kilograms instead, or record separate lines for each bag weight.',
  ],
  [
    'Where do I put labour, rent or market levies?',
    'On the Expenses page. Transport on a particular purchase or sale goes on that trade instead, so it counts in that trade’s cost or profit.',
  ],
  [
    'How do I move to a new computer?',
    'In Settings choose Download backup, copy the file to the new computer, start CropLedger there and choose Restore from backup….',
  ],
  [
    'Is my information sent anywhere?',
    'No. Everything stays on this computer. There is no account and no internet sync, so keep regular backups on a flash drive or another device.',
  ],
]

const sections = [
  ['start', 'Getting started'],
  ['trade', 'Buying and selling'],
  ['units', 'Bags, kilograms and tonnes'],
  ['fifo', 'Stock and costing: oldest stock first'],
  ['pay', 'Payments and debts'],
  ['due', 'Due dates and overdue'],
  ['expenses', 'Expenses and net profit'],
  ['reports', 'Reports explained'],
  ['safe', 'Backups and undo'],
  ['keys', 'Keyboard shortcuts'],
  ['glossary', 'Glossary'],
  ['faq', 'Questions and answers'],
]

function Section({ id, children }) {
  const title = sections.find(([k]) => k === id)[1]
  return (
    <div className="helpSection">
      <h3 id={'help-' + id} tabIndex={-1}>
        {title}
      </h3>
      {children}
    </div>
  )
}

export default function Help() {
  const body = useRef()
  // Contents links move within the dialog; a #hash link would navigate the app instead.
  function jump(id) {
    const heading = body.current?.querySelector('#help-' + id)
    heading?.scrollIntoView({ block: 'start' })
    heading?.focus({ preventScroll: true })
  }
  return (
    <Modal title="Help & guide" wide>
      <div className="help" ref={body}>
        <p className="lead">
          CropLedger keeps the books for a produce trading business: what you buy, what you store, what
          you sell, who owes whom and what you really made. This guide explains each part in plain
          language, with worked examples.
        </p>
        <nav aria-label="Guide contents" className="toc">
          <h3>Contents</h3>
          <ol>
            {sections.map(([id, title]) => (
              <li key={id}>
                <button type="button" className="link" onClick={() => jump(id)}>
                  {title}
                </button>
              </li>
            ))}
          </ol>
        </nav>

        <Section id="start">
          <ol>
            <li>
              The <strong>demo workspace</strong> holds sample records so you can look around safely.
              When you are ready, select the business name at the bottom of the menu and choose{' '}
              <strong>My business</strong>. Your records are kept separate from the sample.
            </li>
            <li>
              In <strong>Settings</strong>, enter your business name, phone, address and bank details.
              They appear on printed receipts and statements.
            </li>
            <li>
              In <strong>Warehouse</strong>, rename the main warehouse and add your other stores.
            </li>
            <li>
              Record your stock on hand as purchases (see Questions and answers), then record each new
              purchase and sale as it happens.
            </li>
          </ol>
        </Section>

        <Section id="trade">
          <p>
            <strong>Purchase:</strong> goods come in from a supplier into a warehouse. Enter the
            supplier, product, warehouse, quantity, price and any transport you paid. You can add a new
            supplier or product straight from the form.
          </p>
          <p>
            <strong>Sale:</strong> goods leave a warehouse to a buyer. The form shows how much is
            available in that warehouse on that date, and an estimate of the cost and gross profit.
          </p>
          <p>
            <strong>Transfer:</strong> moves stock between your warehouses. It keeps the original cost
            and supplier. <strong>Loss:</strong> records spoilage, moisture damage, pests or shrinkage.
          </p>
          <p>
            Open any transaction to add a payment, edit it, print a receipt or choose{' '}
            <strong>Record similar</strong> to start a new one with the same details.
          </p>
        </Section>

        <Section id="units">
          <p>
            Trade in kilograms, bags or tonnes. The price is per unit you choose. For bags, enter the
            weight of one bag in whole kilograms. CropLedger keeps all stock in kilograms.
          </p>
          <div className="example">
            <strong>Example</strong>
            <p>
              You buy 20 bags of maize, 100 kg each, at ₦48,000 per bag.
              <br />
              Weight: 20 × 100 kg = 2,000 kg. Total: 20 × ₦48,000 = ₦960,000. That is ₦480 per kg.
              <br />
              The same deal in tonnes: 2 tonnes at ₦480,000 per tonne = ₦960,000.
            </p>
          </div>
        </Section>

        <Section id="fifo">
          <p>
            CropLedger assumes the oldest stock in a warehouse leaves first (often called FIFO: first
            in, first out). Each sale is linked to the purchases it came from, so the cost and profit of
            every sale are exact. Transport paid on a purchase is added to that batch’s cost.
          </p>
          <div className="example">
            <strong>Worked example</strong>
            <table>
              <caption className="sr">Oldest stock first: two purchases and one sale</caption>
              <tbody>
                <tr>
                  <th scope="row">1 March: buy 1,000 kg at ₦480/kg, ₦7,000 transport</th>
                  <td className="num">₦487,000 (₦487/kg)</td>
                </tr>
                <tr>
                  <th scope="row">10 March: buy 1,000 kg at ₦520/kg, ₦7,000 transport</th>
                  <td className="num">₦527,000 (₦527/kg)</td>
                </tr>
                <tr>
                  <th scope="row">15 March: sell 1,500 kg at ₦700/kg</th>
                  <td className="num">₦1,050,000</td>
                </tr>
                <tr>
                  <th scope="row">Cost of goods: 1,000 kg × ₦487 + 500 kg × ₦527</th>
                  <td className="num">₦750,500</td>
                </tr>
                <tr>
                  <th scope="row">Transport paid on the sale</th>
                  <td className="num">₦10,500</td>
                </tr>
                <tr>
                  <th scope="row">Gross profit: ₦1,050,000 − ₦750,500 − ₦10,500</th>
                  <td className="num">
                    <strong>₦289,000</strong>
                  </td>
                </tr>
                <tr>
                  <th scope="row">Left in store: 500 kg from the 10 March batch × ₦527</th>
                  <td className="num">₦263,500</td>
                </tr>
              </tbody>
            </table>
          </div>
          <p>
            If the goods you physically load are not the oldest, the totals are still right over time,
            but the link from a sale to a supplier may not match the actual bags. Keep dispatch in date
            order if you need that link to be exact.
          </p>
        </Section>

        <Section id="pay">
          <p>
            When you record a trade, choose <strong>Paid</strong>, <strong>Partial</strong> or{' '}
            <strong>Unpaid</strong>. Add later payments by opening the trade, or open a supplier or
            buyer to record one payment that is shared across their open trades, oldest first.
          </p>
          <div className="example">
            <strong>Example</strong>
            <p>
              You sell maize to a buyer for ₦1,050,000 on 15 March. They pay ₦600,000 on the day. The
              outstanding balance is ₦1,050,000 − ₦600,000 = ₦450,000. It shows under{' '}
              <strong>To collect</strong> on the dashboard and in Notifications until it is paid.
            </p>
          </div>
          <p>
            Open a supplier or buyer and choose <strong>Statement</strong> for every trade and payment
            with them, with a running balance you can print and share.
          </p>
        </Section>

        <Section id="due">
          <p>
            Give a trade a <strong>due date</strong> when you agree one. You can set default payment
            terms on a supplier or buyer (for example 30 days) so new trades get a due date
            automatically. A trade is <strong>overdue</strong> when it is still unpaid after its due
            date. Overdue trades are listed first in Notifications and in Reports.
          </p>
          <div className="example">
            <strong>Example</strong>
            <p>
              The sale above on 15 March with 30 days’ terms is due on 14 April. If ₦450,000 is still
              unpaid on 15 April, it becomes overdue.
            </p>
          </div>
          <p>
            You can also set a <strong>credit limit</strong> for a buyer. CropLedger warns you when a new
            sale would take them over it; it never stops the sale.
          </p>
        </Section>

        <Section id="expenses">
          <p>
            Record running costs on the <strong>Expenses</strong> page: labour and loading, rent and
            storage, levies and market fees, fumigation, fuel, wages, bags, phone and data. Transport on
            a particular purchase or sale belongs on that trade instead.
          </p>
          <div className="example">
            <strong>Worked example</strong>
            <table>
              <caption className="sr">From gross profit to net profit</caption>
              <tbody>
                <tr>
                  <th scope="row">Gross profit for March (from the example above)</th>
                  <td className="num">₦289,000</td>
                </tr>
                <tr>
                  <th scope="row">Loss: 50 kg spoiled from the 10 March batch, 50 × ₦527</th>
                  <td className="num">− ₦26,350</td>
                </tr>
                <tr>
                  <th scope="row">Expenses: labour ₦15,000 + market levy ₦5,000 + rent ₦40,000</th>
                  <td className="num">− ₦60,000</td>
                </tr>
                <tr>
                  <th scope="row">Net profit</th>
                  <td className="num">
                    <strong>₦202,650</strong>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </Section>

        <Section id="reports">
          <ul>
            <li>
              <strong>Profit and loss:</strong> sales, cost of goods, transport, gross profit, losses,
              expenses by category and net profit for the period you choose.
            </li>
            <li>
              <strong>Cash:</strong> money collected from buyers, and money paid out to suppliers,
              for transport and for expenses, by the date the money moved. Transport counts as paid
              on the date of its trade.
            </li>
            <li>
              <strong>12-month trend:</strong> sales and profit month by month.
            </li>
            <li>
              <strong>Best buyers and suppliers:</strong> who you trade with most, their share, average
              price per kg and how fast buyers pay.
            </li>
            <li>
              <strong>Stock movement:</strong> opening stock, bought, sold, lost and closing stock per
              product.
            </li>
            <li>
              <strong>Ageing of debts</strong> and <strong>Overdue:</strong> who owes what, and for how
              long.
            </li>
          </ul>
          <p>
            The dashboard shows this month so far, compared with last month. The{' '}
            <strong>Day book</strong> (in the account menu and in Reports) shows one day or week at a
            glance: trades, payments, expenses and cash in and out. It is a good end-of-day check.
          </p>
          <div className="example">
            <strong>Days of cover</strong>
            <p>
              You have 2,000 kg of maize and sold 1,500 kg in the last 30 days, which is 50 kg a day.
              2,000 ÷ 50 = 40 days of cover.
            </p>
          </div>
        </Section>

        <Section id="safe">
          <p>
            After every save, a message offers <strong>Undo</strong>. Settings keeps your recent saved
            versions so you can go back further. CropLedger also saves a daily backup file on this
            computer; Settings shows where.
          </p>
          <p>
            Those copies are on the same computer, so they do not help if it is lost or damaged. Choose{' '}
            <strong>Download backup</strong> in Settings every week and keep the file on a flash drive
            or another device. Keep it private: it contains your contacts and figures.
          </p>
        </Section>

        <Section id="keys">
          <dl className="shortcuts">
            {shortcuts.map(([keys, text]) => (
              <React.Fragment key={text}>
                <dt>
                  {keys.map((k) => (
                    <kbd key={k}>{k}</kbd>
                  ))}
                </dt>
                <dd>{text}</dd>
              </React.Fragment>
            ))}
          </dl>
        </Section>

        <Section id="glossary">
          <dl className="glossary">
            {glossary.map(([term, text]) => (
              <React.Fragment key={term}>
                <dt>{term}</dt>
                <dd>{text}</dd>
              </React.Fragment>
            ))}
          </dl>
        </Section>

        <Section id="faq">
          {faq.map(([q, a]) => (
            <details key={q}>
              <summary>{q}</summary>
              <p>{a}</p>
            </details>
          ))}
        </Section>
      </div>
    </Modal>
  )
}
