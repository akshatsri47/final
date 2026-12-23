import { NextRequest, NextResponse } from "next/server";
import { doc, runTransaction } from "firebase/firestore";
import { db } from "../../../../../utils/firebase";
import { buildReceipt } from "@/lib/purchase.mjs";

const CONFIRMED_STATUSES = new Set([
  "COD Advance Paid - Ready to Ship",
  "Payment Verified - Ready to Ship!",
  "Full COD Confirmed - Ready to Ship",
]);

export async function POST(req: NextRequest) {
  try {
    const { orderId, userId } = await req.json();
    if (typeof orderId !== "string" || typeof userId !== "string" || !orderId || !userId) {
      return NextResponse.json({ success: false, error: "Order ID and user ID are required" }, { status: 400 });
    }

    const orderRef = doc(db, "orders", orderId);
    const adsReceipt = await runTransaction(db, async (transaction) => {
      const snapshot = await transaction.get(orderRef);
      if (!snapshot.exists()) throw new Error("Order not found");

      const order = snapshot.data();
      if (order.userId !== userId) throw new Error("Not authorized");
      if (!CONFIRMED_STATUSES.has(order.status)) return null;
      if (order.purchaseReceiptAvailable !== true || order.purchaseReceiptClaimedAt) return null;

      const receipt = buildReceipt({
        orderId,
        totalPaise: Math.round(Number(order.totalAmount) * 100),
        currency: "INR",
      });
      if (!receipt) return null;

      transaction.update(orderRef, {
        purchaseReceiptAvailable: false,
        purchaseReceiptClaimedAt: new Date().toISOString(),
      });
      return receipt;
    });

    return NextResponse.json({ success: true, adsReceipt });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not claim purchase receipt";
    const status = message === "Order not found" ? 404 : message === "Not authorized" ? 403 : 500;
    return NextResponse.json({ success: false, error: message }, { status });
  }
}
