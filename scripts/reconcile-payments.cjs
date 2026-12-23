// Run once per minute inside the storefront container. Only new payment
// attempts explicitly queued by createOrder are eligible.

function paymentDecision(order, payment) {
  if (payment.state === "FAILED") return "failed";
  if (payment.state !== "COMPLETED") return "wait";
  const expected = Math.round(100 * Number(order.paymentMethod === "COD" ? order.codAdvanceAmount : order.totalAmount));
  return expected > 0 && payment.amount === expected ? "paid" : "review";
}

async function main() {
  const { initializeApp } = require("firebase/app");
  const { collection, deleteField, getDocs, getFirestore, limit, orderBy, query, runTransaction, where } = require("firebase/firestore");
  const { StandardCheckoutClient, Env } = require("pg-sdk-node");
  const env = process.env;
  const db = getFirestore(initializeApp({
    apiKey: env.NEXT_PUBLIC_FIREBASE_API_KEY,
    appId: env.NEXT_PUBLIC_FIREBASE_APP_ID,
    projectId: env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  }));
  const provider = StandardCheckoutClient.getInstance(env.PHONE_PE_CLIENT_ID, env.PHONE_PE_CLIENT_SECRET,
    Number(env.PHONE_PE_CLIENT_VERSION || 1), env.PHONE_PE_ENVIRONMENT === "PRODUCTION" ? Env.PRODUCTION : Env.SANDBOX);
  const due = await getDocs(query(collection(db, "orders"), where("fulfillmentCheckAt", "<=", Date.now()),
    orderBy("fulfillmentCheckAt"), limit(30)));
  for (const doc of due.docs) {
    try {
      const order = await runTransaction(db, async tx => {
        const current = (await tx.get(doc.ref)).data();
        if (!current?.fulfillmentCheckAt || current.fulfillmentCheckAt > Date.now()) return;
        if (!["COD", "ONLINE"].includes(current.paymentMethod) || !["pending", "Payment Failed"].includes(current.status)) {
          tx.update(doc.ref, { fulfillmentCheckAt: deleteField() });
          return;
        }
        const attempts = (current.fulfillmentAttempts || 0) + 1;
        if (attempts > 72) {
          tx.update(doc.ref, { fulfillmentCheckAt: deleteField(), fulfillmentOutcome: "manual_review" });
          console.warn("Order needs manual fulfillment review", doc.id);
          return;
        }
        tx.update(doc.ref, { fulfillmentAttempts: attempts,
          fulfillmentCheckAt: Date.now() + Math.min(60, attempts * 2) * 60000 });
        return current;
      });
      if (!order) continue;
      const payment = await provider.getOrderStatus(doc.id, true);
      const decision = paymentDecision(order, payment);
      if (decision === "wait") continue;
      const ready = await runTransaction(db, async tx => {
        const current = (await tx.get(doc.ref)).data();
        if (!current?.fulfillmentCheckAt || current.paymentMethod !== order.paymentMethod ||
            !["pending", "Payment Failed"].includes(current.status)) return false;
        if (decision !== "paid" || paymentDecision(current, payment) !== "paid") {
          tx.update(doc.ref, { fulfillmentCheckAt: deleteField(), fulfillmentOutcome: decision === "failed" ? "payment_failed" : "amount_review" });
          return false;
        }
        tx.update(doc.ref, {
          paymentVerified: true,
          paidAmount: payment.amount / 100,
          ...(current.purchaseTrackingVersion === 1 && !current.purchaseReceiptClaimedAt
            ? { purchaseReceiptAvailable: true }
            : {}),
        });
        return true;
      });
      if (!ready) continue;
      const response = await fetch("http://127.0.0.1:3000/api/ship", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderId: doc.id, userId: order.userId }), signal: AbortSignal.timeout(55000),
      });
      if (!response.ok || !(await response.json()).success) throw new Error("shipping pending");
      await runTransaction(db, async tx => {
        const current = (await tx.get(doc.ref)).data();
        if (current?.fulfillmentCheckAt && current.paymentVerified && current.paymentMethod === order.paymentMethod) {
          tx.update(doc.ref, { fulfillmentCheckAt: deleteField(), status: order.paymentMethod === "COD" ?
            "COD Advance Paid - Ready to Ship" : "Payment Verified - Ready to Ship!" });
        }
      });
    } catch {
      console.warn("Payment reconciliation deferred for order", doc.id);
    }
  }
  console.log("Due orders checked:", due.size);
}
module.exports = { paymentDecision };
if (require.main === module) main().then(() => process.exit(0), () => {
  console.error("Payment reconciliation scan failed");
  process.exit(1);
});
