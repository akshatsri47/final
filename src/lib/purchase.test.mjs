import assert from "node:assert/strict";
import test from "node:test";
import { buildReceipt, queuePurchase } from "./purchase.mjs";

test("buildReceipt accepts a valid INR order", () => {
  assert.deepEqual(buildReceipt({ orderId: "ORDER_255", totalPaise: 25500, currency: "INR" }), {
    orderId: "ORDER_255",
    totalPaise: 25500,
    currency: "INR",
  });
});

test("buildReceipt rejects invalid IDs and amounts", () => {
  assert.equal(buildReceipt({ orderId: "customer@example.com", totalPaise: 25500, currency: "INR" }), null);
  assert.equal(buildReceipt({ orderId: "ORDER_255", totalPaise: 0, currency: "INR" }), null);
  assert.equal(buildReceipt({ orderId: "ORDER_255", totalPaise: 255.5, currency: "INR" }), null);
});

test("queuePurchase emits the exact event once", () => {
  global.window = { dataLayer: [] };
  const receipt = { orderId: "ORDER_160", totalPaise: 16000, currency: "INR" };

  assert.equal(queuePurchase(receipt), true);
  assert.deepEqual(global.window.dataLayer, [
    { ecommerce: null },
    {
      event: "krishdoctor_purchase",
      ecommerce: { transaction_id: "ORDER_160", value: 160, currency: "INR" },
    },
  ]);
  assert.equal(queuePurchase(receipt), false);
  assert.equal(global.window.dataLayer.length, 2);
  delete global.window;
});
