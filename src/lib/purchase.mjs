const queuedTransactions = new Set();

const ORDER_ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;

export function buildReceipt({ orderId, totalPaise, currency = "INR" }) {
  if (!ORDER_ID_PATTERN.test(String(orderId || ""))) return null;
  if (!Number.isSafeInteger(totalPaise) || totalPaise <= 0) return null;
  if (currency !== "INR") return null;

  return {
    orderId: String(orderId),
    totalPaise,
    currency,
  };
}

export function queuePurchase(receipt) {
  if (typeof window === "undefined" || !receipt) return false;

  const validated = buildReceipt(receipt);
  if (!validated || queuedTransactions.has(validated.orderId)) return false;

  const value = validated.totalPaise / 100;
  if (!Number.isFinite(value) || value <= 0) return false;

  window.dataLayer = window.dataLayer || [];
  window.dataLayer.push({ ecommerce: null });
  window.dataLayer.push({
    event: "krishdoctor_purchase",
    ecommerce: {
      transaction_id: validated.orderId,
      value,
      currency: validated.currency,
    },
  });
  queuedTransactions.add(validated.orderId);
  return true;
}
