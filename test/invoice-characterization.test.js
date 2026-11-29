var test = require('node:test');
var assert = require('node:assert/strict');

var invoice = require('../lib/invoice');
var orders = require('../lib/orders');
var pricing = require('../lib/pricing');

function makeOrder(items, coupon) {
  var billed = pricing.computeTotals(items, coupon || '');
  var db = { nextOrderId: 1, orders: [] };

  return orders.add(db, {
    date: '2026-11-29',
    items: items,
    coupon: coupon || '',
    subtotal: billed.subtotal,
    discount: billed.discount,
    tax: billed.tax,
    total: billed.total
  });
}

test('invoice figures match the billed order for an explicit 18% GST line without a coupon', function () {
  var order = makeOrder([
    { id: 1, name: 'Tea', sku: 'TEA-1', price: 100, qty: 2, gstRate: 18 }
  ]);
  var figures = invoice.computeInvoiceFigures(order);

  assert.deepEqual(figures, {
    subtotal: 200,
    discount: 0,
    tax: 36,
    cgst: 18,
    sgst: 18,
    total: 236,
    rows: [{
      name: 'Tea',
      sku: 'TEA-1',
      hsn: '-',
      qty: 2,
      price: 100,
      gstPercent: 18,
      line: 200,
      lineTax: 36
    }]
  });
  assert.equal(figures.total, order.total);
});

test('invoice uses the billed 5% HSN slab in its line GST amount', function () {
  var order = makeOrder([
    { id: 1, name: 'Rice', sku: 'RICE-1', hsn: '1006', price: 100, qty: 1 }
  ]);
  var figures = invoice.computeInvoiceFigures(order);

  assert.deepEqual(
    figures.rows[0],
    {
      name: 'Rice',
      sku: 'RICE-1',
      hsn: '1006',
      qty: 1,
      price: 100,
      gstPercent: 5,
      line: 100,
      lineTax: 5
    }
  );
});

test('invoice uses the HSN GST rate and breakdown that were used to bill the order', function () {
  var order = makeOrder([
    { id: 1, name: 'Rice', sku: 'RICE-1', hsn: '1006', price: 100, qty: 1 }
  ]);
  var figures = invoice.computeInvoiceFigures(order);

  assert.deepEqual(
    { tax: figures.tax, cgst: figures.cgst, sgst: figures.sgst, total: figures.total },
    { tax: 5, cgst: 2.5, sgst: 2.5, total: 105 }
  );
});

test('invoice applies SAVE10 with the billed subtotal cap before GST', function () {
  var order = makeOrder([
    { id: 1, name: 'Bulk tea', sku: 'BTEA-1', price: 2000, qty: 1, gstRate: 18 }
  ], 'SAVE10');
  var figures = invoice.computeInvoiceFigures(order);

  assert.deepEqual(
    {
      billedDiscount: order.discount,
      billedTax: order.tax,
      billedCgst: pricing.computeTotals(order.items, order.coupon).cgst,
      billedSgst: pricing.computeTotals(order.items, order.coupon).sgst,
      billedTotal: order.total,
      invoiceDiscount: figures.discount,
      invoiceTax: figures.tax,
      invoiceCgst: figures.cgst,
      invoiceSgst: figures.sgst,
      invoiceTotal: figures.total
    },
    {
      billedDiscount: 150,
      billedTax: 333,
      billedCgst: 166.5,
      billedSgst: 166.5,
      billedTotal: 2183,
      invoiceDiscount: 150,
      invoiceTax: 333,
      invoiceCgst: 166.5,
      invoiceSgst: 166.5,
      invoiceTotal: 2183
    }
  );
});

test('invoice preserves a numeric zero GST rate used to bill the order', function () {
  var order = makeOrder([
    { id: 1, name: 'Zero-rated item', sku: 'ZERO-1', price: 100, qty: 1, gstRate: 0 }
  ]);
  var figures = invoice.computeInvoiceFigures(order);

  assert.deepEqual(
    {
      billedTax: order.tax,
      billedCgst: pricing.computeTotals(order.items).cgst,
      billedSgst: pricing.computeTotals(order.items).sgst,
      billedTotal: order.total,
      invoiceTax: figures.tax,
      invoiceCgst: figures.cgst,
      invoiceSgst: figures.sgst,
      invoiceTotal: figures.total
    },
    {
      billedTax: 0,
      billedCgst: 0,
      billedSgst: 0,
      billedTotal: 100,
      invoiceTax: 0,
      invoiceCgst: 0,
      invoiceSgst: 0,
      invoiceTotal: 100
    }
  );
});

test('rendered invoice omits a reconciliation warning when its total matches the billed order', function () {
  var order = makeOrder([
    { id: 1, name: 'Rice', sku: 'RICE-1', hsn: '1006', price: 100, qty: 1 }
  ]);
  var html = invoice.render(order);

  assert.doesNotMatch(html, /Accountant Reconciliation Notice/);
});
