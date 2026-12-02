import { NextResponse } from "next/server";
import { doc, runTransaction } from "firebase/firestore";
import { Env, StandardCheckoutClient } from "pg-sdk-node";
import { db } from "../../../../../utils/firebase";

export async function POST(req: Request) {
  const username = process.env.PHONE_PE_WEBHOOK_USERNAME;
  const password = process.env.PHONE_PE_WEBHOOK_PASSWORD;
  if (!username || !password) return new Response(null, { status: 503 });
  const body = await req.text();
  let merchantOrderId: string;
  try {
    const client = StandardCheckoutClient.getInstance(process.env.PHONE_PE_CLIENT_ID!,
      process.env.PHONE_PE_CLIENT_SECRET!, Number(process.env.PHONE_PE_CLIENT_VERSION || 1),
      process.env.PHONE_PE_ENVIRONMENT === "PRODUCTION" ? Env.PRODUCTION : Env.SANDBOX);
    client.validateCallback(username, password, req.headers.get("authorization") || "", body);
    merchantOrderId = JSON.parse(body)?.payload?.merchantOrderId;
  } catch {
    return new Response(null, { status: 401 });
  }
  // The callback only wakes a queued order. Payment state and amount are
  // independently verified with PhonePe by the reconciliation worker.
  if (typeof merchantOrderId === "string" && /^[A-Za-z0-9]{20}$/.test(merchantOrderId)) {
    const ref = doc(db, "orders", merchantOrderId);
    await runTransaction(db, async tx => {
      const order = (await tx.get(ref)).data();
      if (order?.fulfillmentCheckAt && !order.shiprocketSubmittedAt) {
        tx.update(ref, { fulfillmentCheckAt: Date.now() });
      }
    });
  }
  return NextResponse.json({ received: true });
}
