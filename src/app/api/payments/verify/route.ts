import { createHmac, timingSafeEqual } from 'node:crypto';
import { db } from '../../../../lib/db.js';
import { jsonResponse, parseRequestBody } from '../../../../lib/apiUtils';

export const runtime = 'nodejs';

function signaturesMatch(orderId: string, paymentId: string, signature: string, secret: string) {
  const payload = `${orderId}|${paymentId}`;
  const expectedSignature = createHmac('sha256', secret).update(payload).digest('hex');

  const expectedBuffer = Buffer.from(expectedSignature, 'utf8');
  const signatureBuffer = Buffer.from(signature, 'utf8');

  if (expectedBuffer.length !== signatureBuffer.length) {
    return false;
  }

  return timingSafeEqual(expectedBuffer, signatureBuffer);
}

function markFailed(orderId: string, paymentId: string) {
  db.prepare(
    `
    UPDATE payments
    SET payment_status = 'failed',
        razorpay_payment_id = COALESCE(?, razorpay_payment_id)
    WHERE razorpay_order_id = ?
  `
  ).run(paymentId || null, orderId);
}

function markSuccess(orderId: string, paymentId: string) {
  const tx = db.transaction(() => {
    db.prepare(
      `
      UPDATE payments
      SET payment_status = 'success',
          razorpay_payment_id = ?
      WHERE razorpay_order_id = ?
    `
    ).run(paymentId, orderId);

    const payment = db
      .prepare('SELECT reservation_id FROM payments WHERE razorpay_order_id = ? LIMIT 1')
      .get(orderId) as { reservation_id?: number } | undefined;

    if (payment?.reservation_id) {
      db.prepare("UPDATE reservations SET status = 'confirmed' WHERE id = ?").run(payment.reservation_id);
    }
  });

  tx();
}

export async function POST(request: Request): Promise<Response> {
  const razorpaySecret = process.env.RAZORPAY_SECRET ?? '';

  if (!razorpaySecret) {
    return jsonResponse({ success: false, message: 'Razorpay secret is not configured.' }, 500);
  }

  const body = await parseRequestBody(request);
  const orderId = String(body.razorpay_order_id ?? '').trim();
  const paymentId = String(body.razorpay_payment_id ?? '').trim();
  const signature = String(body.razorpay_signature ?? '').trim();

  if (!orderId) {
    return jsonResponse({ success: false, message: 'razorpay_order_id is required.' }, 400);
  }

  if (!paymentId || !signature) {
    markFailed(orderId, paymentId);
    return jsonResponse({ success: false, message: 'Payment verification failed.' }, 400);
  }

  const valid = signaturesMatch(orderId, paymentId, signature, razorpaySecret);

  if (!valid) {
    markFailed(orderId, paymentId);
    return jsonResponse({ success: false, message: 'Invalid payment signature.' }, 400);
  }

  markSuccess(orderId, paymentId);

  return jsonResponse({
    success: true,
    message: 'Payment verified successfully.'
  });
}
