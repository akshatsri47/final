export interface AdsReceipt {
  orderId: string;
  totalPaise: number;
  currency: "INR";
}

export function buildReceipt(input: {
  orderId: unknown;
  totalPaise: unknown;
  currency?: unknown;
}): AdsReceipt | null;

export function queuePurchase(receipt: AdsReceipt | null | undefined): boolean;

declare global {
  interface Window {
    dataLayer: Array<Record<string, unknown>>;
  }
}
