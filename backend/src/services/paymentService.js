import crypto from "crypto";
import Razorpay from "razorpay";
import Stripe from "stripe";
import { config } from "../config.js";
import { db } from "../db/connection.js";

const stripe = config.stripe.secretKey ? new Stripe(config.stripe.secretKey) : null;
const razorpay =
  config.razorpay.keyId && config.razorpay.keySecret
    ? new Razorpay({ key_id: config.razorpay.keyId, key_secret: config.razorpay.keySecret })
    : null;

export const checkoutPlans = {
  "India Launch": {
    amount: 9900,
    currency: "INR",
    licenseType: "standard",
    description: "Keshav With Velo India Launch",
  },
  International: {
    amount: 200,
    currency: "USD",
    licenseType: "standard",
    description: "Keshav With Velo International",
  },
};

function formatPrice(amount, currency) {
  return new Intl.NumberFormat(currency === "INR" ? "en-IN" : "en-US", {
    style: "currency",
    currency,
    maximumFractionDigits: amount % 100 === 0 ? 0 : 2,
  })
    .format(amount / 100)
    .replace("₹", "Rs ");
}

function rowToPlan(row) {
  return {
    key: row.plan_key,
    title: row.title,
    amount: row.amount,
    currency: row.currency,
    price: formatPrice(row.amount, row.currency),
    licenseType: row.license_type,
    description: row.description,
    isActive: Boolean(row.is_active),
  };
}

export function getCheckoutPlans() {
  const rows = db.prepare("SELECT * FROM product_plans ORDER BY rowid").all();
  return rows.map(rowToPlan);
}

function getPlan(planKey) {
  const row = db.prepare("SELECT * FROM product_plans WHERE plan_key = ? AND is_active = 1").get(planKey);
  if (row) return rowToPlan(row);

  throw Object.assign(new Error("This plan is unavailable."), { statusCode: 409 });
}

function normalizeCouponCode(code) {
  return String(code || "")
    .trim()
    .toUpperCase();
}

export function areCheckoutCouponsEnabled() {
  const row = db.prepare("SELECT value FROM site_settings WHERE key = ?").get("checkout_coupons_enabled");
  return row ? row.value === "1" : true;
}

export function calculateCheckout({ plan, couponCode }) {
  const details = getPlan(plan);
  const code = areCheckoutCouponsEnabled() ? normalizeCouponCode(couponCode) : "";
  let discount = null;
  let finalAmount = details.amount;

  if (code) {
    const coupon = db.prepare("SELECT * FROM coupons WHERE code = ?").get(code);
    const now = new Date();
    const expired = coupon?.expires_at && new Date(coupon.expires_at) < now;
    const limitReached = coupon?.max_redemptions && coupon.redeemed_count >= coupon.max_redemptions;
    const currencyMismatch = coupon?.currency && coupon.currency !== details.currency;

    if (!coupon || !coupon.is_active || expired || limitReached || currencyMismatch) {
      console.log("[checkout coupon ignored]", {
        code,
        reason: !coupon
          ? "not_found"
          : !coupon.is_active
            ? "inactive"
            : expired
              ? "expired"
              : limitReached
                ? "limit_reached"
                : "currency_mismatch",
      });
      return {
        ...details,
        originalAmount: details.amount,
        amount: details.amount,
        price: formatPrice(details.amount, details.currency),
        originalPrice: formatPrice(details.amount, details.currency),
        discount: null,
        couponWarning: "Coupon ignored because it is invalid or expired.",
      };
    }

    const discountAmount =
      coupon.discount_type === "percent"
        ? Math.floor((details.amount * Math.min(coupon.discount_value, 100)) / 100)
        : Math.min(coupon.discount_value, details.amount);

    finalAmount = Math.max(100, details.amount - discountAmount);
    discount = {
      code,
      type: coupon.discount_type,
      value: coupon.discount_value,
      amount: details.amount - finalAmount,
      label: `-${formatPrice(details.amount - finalAmount, details.currency)}`,
    };
  }

  return {
    ...details,
    originalAmount: details.amount,
    amount: finalAmount,
    price: formatPrice(finalAmount, details.currency),
    originalPrice: formatPrice(details.amount, details.currency),
    discount,
  };
}

export async function createRazorpayOrder({ plan, productId, name, email, couponCode, gift }) {
  if (!razorpay) {
    const error = new Error("Razorpay is not configured");
    error.statusCode = 503;
    throw error;
  }

  const details = calculateCheckout({ plan, couponCode });
  if (couponCode && !details.discount) {
    throw Object.assign(new Error("This coupon is invalid, expired or unavailable."), { statusCode: 400 });
  }
  const receipt = `${productId}-${Date.now()}`.slice(0, 40);

  const order = await razorpay.orders.create({
    amount: details.amount,
    currency: details.currency,
    receipt,
    notes: {
      productId,
      plan,
      name,
      email,
      licenseType: details.licenseType,
      ...(gift ? { recipient: gift.email, recipientName: gift.name, giftMessage: gift.message } : {}),
      couponCode: details.discount?.code || "",
    },
  });

  return {
    giftEnabled: true,
    keyId: config.razorpay.keyId,
    orderId: order.id,
    amount: order.amount,
    currency: order.currency,
    receipt: order.receipt,
    plan: details.key,
    couponCode: details.discount?.code || "",
    originalAmount: details.originalAmount,
    finalAmount: details.amount,
    discount: details.discount,
    licenseType: details.licenseType,
    description: details.description,
  };
}

export const replacementPrice = { amount: 6900, currency: "INR" };
export async function createReplacementOrder(id, email, name) {
  if (!razorpay) throw Object.assign(new Error("Payments are unavailable."), { statusCode: 503 });
  const order = await razorpay.orders.create({
    ...replacementPrice,
    receipt: "rep-" + id,
    notes: { productId: config.productId, replacementId: id, email, name },
  });
  if (
    !order?.id ||
    Number(order.amount) !== replacementPrice.amount ||
    order.currency !== replacementPrice.currency
  )
    throw Object.assign(new Error("Could not confirm the replacement price."), { statusCode: 502 });
  return order.id;
}

export async function verifyPayment({ paymentProvider, paymentId, razorpayOrderId, razorpaySignature }) {
  if (config.nodeEnv === "test" && paymentProvider === "manual") {
    return { verified: true, amount: 9900, currency: "INR", raw: { mode: "manual-dev" } };
  }

  if (paymentProvider === "stripe") {
    if (!stripe) return { verified: false, reason: "Stripe is not configured" };

    const session = await stripe.checkout.sessions.retrieve(paymentId);
    if (
      session.payment_status !== "paid" ||
      session.metadata?.productId !== config.productId ||
      !session.customer_details?.email
    ) {
      return { verified: false, reason: "Stripe payment is not paid" };
    }

    return {
      verified: true,
      amount: session.amount_total,
      currency: session.currency,
      buyer: {
        email: session.customer_details.email.trim().toLowerCase(),
        name: session.customer_details.name || "Customer",
      },
      raw: session,
    };
  }

  if (paymentProvider === "razorpay") {
    if (!razorpay) return { verified: false, reason: "Razorpay is not configured" };

    const expected = crypto
      .createHmac("sha256", config.razorpay.keySecret)
      .update(`${razorpayOrderId}|${paymentId}`)
      .digest("hex");

    if (
      !/^[a-f0-9]{64}$/.test(razorpaySignature || "") ||
      !crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(razorpaySignature))
    ) {
      return { verified: false, reason: "Razorpay signature verification failed" };
    }

    return fetchCapturedOrder(paymentId, razorpayOrderId);
  }

  return { verified: false, reason: "Unsupported payment provider" };
}

export async function fetchCapturedOrder(paymentId, razorpayOrderId) {
  let [payment, order] = await Promise.all([
    razorpay.payments.fetch(paymentId),
    razorpay.orders.fetch(razorpayOrderId),
  ]);
  // A successful payment callback can precede automatic capture.
  for (const delay of [800, 1600, 3200]) {
    if (payment.status !== "authorized" || payment.order_id !== order.id) break;
    await new Promise((resolve) => setTimeout(resolve, delay));
    payment = await razorpay.payments.fetch(paymentId);
  }
  const notes = order.notes || {};
  if (
    (payment.id && payment.id !== paymentId) ||
    payment.status !== "captured" ||
    payment.order_id !== order.id ||
    order.id !== razorpayOrderId ||
    payment.amount !== order.amount ||
    payment.currency !== order.currency ||
    notes.productId !== config.productId ||
    !notes.email ||
    !notes.name
  ) {
    return { verified: false, reason: "The payment is not captured or does not match this order." };
  }

  return {
    verified: true,
    amount: payment.amount,
    currency: payment.currency,
    buyer: { email: notes.email, name: notes.name },
    orderId: order.id,
    replacementId: notes.replacementId,
    gift: notes.recipient
      ? { email: notes.recipient, name: notes.recipientName, message: notes.giftMessage || "" }
      : null,
    licenseType: notes.licenseType || "standard",
    couponCode: notes.couponCode,
    raw: { ...payment, notes },
  };
}
