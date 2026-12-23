import { queuePurchase } from "@/lib/purchase.mjs";

interface AdsReceipt {
  orderId: string;
  totalPaise: number;
  currency: "INR";
}

export async function trackConfirmedPurchase(orderId: string, userId: string) {
  try {
    const response = await fetch("/api/order/purchase-receipt", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ orderId, userId }),
    });
    if (!response.ok) return false;

    const data = (await response.json()) as { adsReceipt?: AdsReceipt | null };
    return queuePurchase(data.adsReceipt);
  } catch {
    return false;
  }
}
