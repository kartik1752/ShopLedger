const test = require('node:test');
const assert = require('node:assert/strict');
const invoice = require('../lib/invoice');
const pricing = require('../lib/pricing');

// These mirror order-line fields created by routes/orders.js. Existing order
// lines have price, qty and HSN, but do not persist gstRate.
const scenarios = [
  {
    id: 1001,
    coupon: '',
    items: [
      { id: 1, name: 'Rice', sku: 'GRN-001', hsn: '1006', price: 640, qty: 1 },
      { id: 6, name: 'Ghee', sku: 'DRY-001', hsn: '0405', price: 450, qty: 1 }
    ]
  },
  {
    id: 1002,
    coupon: 'SAVE10',
    items: [
      { id: 1, name: 'Rice', sku: 'GRN-001', hsn: '1006', price: 640, qty: 1 },
      { id: 8, name: 'Tea', sku: 'BEV-001', hsn: '0902', price: 140, qty: 1 }
    ]
  },
  {
    id: 1004,
    coupon: 'SAVE10',
    items: [
      { id: 5, name: 'Groundnut Oil', sku: 'OIL-002', hsn: '1508', price: 1120, qty: 2 }
    ]
  },
  {
    id: 1008,
    coupon: '',
    items: [
      { id: 8, name: 'Tea', sku: 'BEV-001', hsn: '0902', price: 140, qty: 1 },
      { id: 9, name: 'Coffee', sku: 'BEV-002', hsn: '0901', price: 310, qty: 1 },
      { id: 12, name: 'Kokum Sherbet', sku: 'BEV-003', hsn: '2106', price: 180, qty: 1 }
    ]
  }
];

function figures(scenario) {
  const order = { id: scenario.id, coupon: scenario.coupon, items: scenario.items };
  return {
    invoice: invoice.computeInvoiceFigures(order),
    checkout: pricing.computeTotals(scenario.items, scenario.coupon)
  };
}

test('CURRENT BEHAVIOUR: order #1001 invoice uses checkout 5% and 12% GST figures', () => {
  const result = figures(scenarios[0]);
  assert.deepEqual(
    { subtotal: result.invoice.subtotal, discount: result.invoice.discount, tax: result.invoice.tax, cgst: result.invoice.cgst, sgst: result.invoice.sgst, total: result.invoice.total },
    { subtotal: 1090, discount: 0, tax: 86, cgst: 43, sgst: 43, total: 1176 }
  );
  assert.deepEqual(result.invoice.rows.map(({ gstPercent, lineTax }) => ({ gstPercent, lineTax })), [
    { gstPercent: 5, lineTax: 32 }, { gstPercent: 12, lineTax: 54 }
  ]);
  assert.deepEqual(
    { subtotal: result.checkout.subtotal, discount: result.checkout.discount, tax: result.checkout.tax, total: result.checkout.total },
    { subtotal: 1090, discount: 0, tax: 86, total: 1176 }
  );
});

test('CURRENT BEHAVIOUR: order #1002 invoice applies SAVE10 before HSN GST', () => {
  const result = figures(scenarios[1]);
  assert.deepEqual(
    { subtotal: result.invoice.subtotal, discount: result.invoice.discount, tax: result.invoice.tax, total: result.invoice.total },
    { subtotal: 780, discount: 78, tax: 51.48, total: 753.48 }
  );
  assert.deepEqual(result.invoice.rows.map(({ gstPercent, lineTax }) => ({ gstPercent, lineTax })), [
    { gstPercent: 5, lineTax: 28.8 }, { gstPercent: 18, lineTax: 22.68 }
  ]);
  assert.deepEqual(
    { subtotal: result.checkout.subtotal, discount: result.checkout.discount, tax: result.checkout.tax, total: result.checkout.total },
    { subtotal: 780, discount: 78, tax: 51.48, total: 753.48 }
  );
});

test('CURRENT BEHAVIOUR: order #1004 invoice uses SAVE10 cap before HSN GST', () => {
  const result = figures(scenarios[2]);
  assert.deepEqual(
    { subtotal: result.invoice.subtotal, discount: result.invoice.discount, tax: result.invoice.tax, total: result.invoice.total },
    { subtotal: 2240, discount: 150, tax: 104.5, total: 2194.5 }
  );
  assert.deepEqual(result.invoice.rows.map(({ gstPercent, lineTax }) => ({ gstPercent, lineTax })), [
    { gstPercent: 5, lineTax: 104.5 }
  ]);
  assert.deepEqual(
    { subtotal: result.checkout.subtotal, discount: result.checkout.discount, tax: result.checkout.tax, total: result.checkout.total },
    { subtotal: 2240, discount: 150, tax: 104.5, total: 2194.5 }
  );
});

test('CURRENT BEHAVIOUR: order #1008 all-18% no-coupon invoice agrees with checkout', () => {
  const result = figures(scenarios[3]);
  assert.deepEqual(
    { subtotal: result.invoice.subtotal, discount: result.invoice.discount, tax: result.invoice.tax, cgst: result.invoice.cgst, sgst: result.invoice.sgst, total: result.invoice.total },
    { subtotal: 630, discount: 0, tax: 113.4, cgst: 56.7, sgst: 56.7, total: 743.4 }
  );
  assert.deepEqual(result.invoice.rows.map(({ gstPercent, lineTax }) => ({ gstPercent, lineTax })), [
    { gstPercent: 18, lineTax: 25.2 }, { gstPercent: 18, lineTax: 55.8 }, { gstPercent: 18, lineTax: 32.4 }
  ]);
  assert.deepEqual(
    { subtotal: result.checkout.subtotal, discount: result.checkout.discount, tax: result.checkout.tax, total: result.checkout.total },
    { subtotal: 630, discount: 0, tax: 113.4, total: 743.4 }
  );
});

test('Invoice figures match checkout HSN slabs and capped pre-tax coupon totals', () => {
  for (const scenario of scenarios) {
    const result = figures(scenario);
    assert.deepEqual(
      { subtotal: result.invoice.subtotal, discount: result.invoice.discount, tax: result.invoice.tax, total: result.invoice.total },
      { subtotal: result.checkout.subtotal, discount: result.checkout.discount, tax: result.checkout.tax, total: result.checkout.total },
      `order #${scenario.id} invoice totals should equal checkout`
    );
    assert.deepEqual(
      result.invoice.rows.map(({ gstPercent, lineTax }) => ({ gstPercent, lineTax })),
      result.checkout.lines.map(({ gstPercent, tax }) => ({ gstPercent, lineTax: tax })),
      `order #${scenario.id} invoice line GST should match checkout`
    );
  }
});
