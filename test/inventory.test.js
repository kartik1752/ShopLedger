'use strict';

var test = require('node:test');
var assert = require('node:assert/strict');
var inventory = require('../lib/inventory');
var orders = require('../lib/orders');

test('CURRENT BEHAVIOUR: inventory.check allows buying exactly the one sellable unit', function () {
  var products = [{ id: 1, name: 'Tea', stock: 1, reserved: 0 }];
  assert.deepEqual(inventory.check(products, [{ id: 1, qty: 1 }]), { ok: true });
});

test('CURRENT BEHAVIOUR: inventory.check rejects a quantity above one sellable unit', function () {
  var products = [{ id: 1, name: 'Tea', stock: 1, reserved: 0 }];
  assert.deepEqual(inventory.check(products, [{ id: 1, qty: 2 }]), {
    ok: false,
    msg: 'Tea is out of stock (1 sellable available)'
  });
});

test('CURRENT BEHAVIOUR: inventory.check accepts quantity zero when one unit is sellable', function () {
  var products = [{ id: 1, name: 'Tea', stock: 1, reserved: 0 }];
  assert.deepEqual(inventory.check(products, [{ id: 1, qty: 0 }]), { ok: true });
});

test('CURRENT BEHAVIOUR: inventory.check allows the one unreserved unit when stock is 4 and reserved is 3', function () {
  var products = [{ id: 1, name: 'Tea', stock: 4, reserved: 3 }];
  assert.deepEqual(inventory.check(products, [{ id: 1, qty: 1 }]), { ok: true });
});

test('CURRENT BEHAVIOUR: reserve then cancel restores route-shaped order stock and preserves reserved units exactly once', function () {
  var product = { id: 7, sku: 'TEA-7', name: 'Tea', hsn: '0902', price: 100, stock: 5, reserved: 2 };
  var items = [{ id: product.id, sku: product.sku, name: product.name, hsn: product.hsn, price: product.price, qty: 1 }];
  var db = {
    products: [product],
    orders: [{ id: 1001, status: 'pending', paymentMode: 'cash', items: items, total: 100 }]
  };
  var before = { stock: product.stock, reserved: product.reserved };

  inventory.reserve(db.products, items);
  var afterReserve = { stock: product.stock, reserved: product.reserved };
  var result = orders.cancel(db, 1001, 'test cancellation');
  var afterCancel = { stock: product.stock, reserved: product.reserved };

  assert.deepEqual(before, { stock: 5, reserved: 2 });
  assert.deepEqual(afterReserve, { stock: 4, reserved: 2 });
  assert.equal(result.ok, true);
  assert.deepEqual(afterCancel, { stock: 5, reserved: 2 });
  assert.equal(orders.cancel(db, 1001, 'duplicate cancellation').ok, false);
  assert.deepEqual({ stock: product.stock, reserved: product.reserved }, { stock: 5, reserved: 2 });
});

test('Correct behaviour: exact sellable quantity is allowed, excess is rejected, and cancelling restores stock once', function () {
  var product = { id: 7, sku: 'TEA-7', name: 'Tea', hsn: '0902', price: 100, stock: 5, reserved: 2 };
  var items = [{ id: product.id, sku: product.sku, name: product.name, hsn: product.hsn, price: product.price, qty: 3 }];
  var db = {
    products: [product],
    orders: [{ id: 1002, status: 'pending', paymentMode: 'cash', items: items, total: 300 }]
  };

  assert.deepEqual(inventory.check(db.products, items), { ok: true });
  assert.equal(inventory.check(db.products, [{ id: product.id, qty: 4 }]).ok, false);

  inventory.reserve(db.products, items);
  assert.deepEqual({ stock: product.stock, reserved: product.reserved }, { stock: 2, reserved: 2 });
  assert.equal(orders.cancel(db, 1002, 'test cancellation').ok, true);
  assert.deepEqual({ stock: product.stock, reserved: product.reserved }, { stock: 5, reserved: 2 });

  assert.equal(orders.cancel(db, 1002, 'duplicate cancellation').ok, false);
  assert.deepEqual({ stock: product.stock, reserved: product.reserved }, { stock: 5, reserved: 2 });
});
