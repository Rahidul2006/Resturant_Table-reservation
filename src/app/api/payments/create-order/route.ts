import { db } from '../../../../lib/db.js';
import { jsonResponse, parseRequestBody, toPositiveInteger } from '../../../../lib/apiUtils';

export const runtime = 'nodejs';

const SECURITY_CHARGE_PAISE = 5000;

type RazorpayOrderResponse = {
  id: string;
  amount: number;
  currency: string;
};

export async function POST(request: Request): Promise<Response> {
  const razorpayKeyId = process.env.RAZORPAY_KEY_ID ?? '';
  const razorpaySecret = process.env.RAZORPAY_SECRET ?? '';

  if (!razorpayKeyId || !razorpaySecret) {
    return jsonResponse({ success: false, message: 'Razorpay credentials are not configured.' }, 500);
  }

  const body = await parseRequestBody(request);
  const reservationId = toPositiveInteger(body.reservation_id);

  if (!reservationId) {
    return jsonResponse({ success: false, message: 'A valid reservation_id is required.' }, 400);
  }

  const reservation = db
    .prepare('SELECT id, status FROM reservations WHERE id = ? LIMIT 1')
    .get(reservationId) as { id: number; status: string } | undefined;

  if (!reservation) {
    return jsonResponse({ success: false, message: 'Reservation not found.' }, 404);
  }

  if (reservation.status === 'cancelled') {
    return jsonResponse({ success: false, message: 'Cancelled reservations cannot be paid.' }, 409);
  }

  const authorization = Buffer.from(`${razorpayKeyId}:${razorpaySecret}`).toString('base64');
  const receipt = `reservation_${reservationId}_${Date.now()}`;

  const razorpayResponse = await fetch('https://api.razorpay.com/v1/orders', {
    method: 'POST',
    headers: {
      Authorization: `Basic ${authorization}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      amount: SECURITY_CHARGE_PAISE,
      currency: 'INR',
      receipt,
      notes: {
        reservation_id: String(reservationId)
      }
    })
  });

  const razorpayPayload = (await razorpayResponse.json()) as
    | RazorpayOrderResponse
    | { error?: { description?: string } };

  if (!razorpayResponse.ok || !('id' in razorpayPayload)) {
    return jsonResponse(
      {
        success: false,
        message:
          ('error' in razorpayPayload && razorpayPayload.error?.description) ||
          'Unable to create Razorpay order.'
      },
      502
    );
  }

  db.prepare(
    `
    INSERT INTO payments (reservation_id, amount, razorpay_order_id, payment_status)
    VALUES (?, ?, ?, 'pending')
  `
  ).run(reservationId, SECURITY_CHARGE_PAISE, razorpayPayload.id);

  return jsonResponse({
    success: true,
    reservation_id: reservationId,
    razorpay_order_id: razorpayPayload.id,
    amount: razorpayPayload.amount,
    currency: razorpayPayload.currency,
    key_id: razorpayKeyId
  });
}
