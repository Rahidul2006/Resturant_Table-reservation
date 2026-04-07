import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const Razorpay = require('razorpay') as any;
import { getCollection, ObjectId, ensureInitialized } from '../../../../../lib/db.js';
import { jsonResponse, parseRequestBody } from '../../../../../lib/apiUtils';

export const runtime = 'nodejs';
const SECURITY_CHARGE_PAISE = 5000;

export async function POST(request: Request): Promise<Response> {
  const key_id = process.env.RAZORPAY_KEY_ID;
  const key_secret = process.env.RAZORPAY_KEY_SECRET;

  if (!key_id || !key_secret) {
    return jsonResponse(
      {
        success: false,
        message: 'Razorpay credentials are not configured.'
      },
      500
    );
  }

  const rzp = new Razorpay({ key_id, key_secret });

  const body = await parseRequestBody(request);
  const reservationIdValue = String(body.reservation_id ?? '').trim();

  if (!reservationIdValue || !ObjectId.isValid(reservationIdValue)) {
    return jsonResponse({ success: false, message: 'A valid reservation_id is required.' }, 400);
  }

  await ensureInitialized();
  const reservationsCollection = await getCollection('reservations');
  const reservation = await reservationsCollection.findOne({ _id: new ObjectId(reservationIdValue) });

  if (!reservation) {
    return jsonResponse({ success: false, message: 'Reservation not found.' }, 404);
  }

  if (reservation.status === 'cancelled') {
    return jsonResponse({ success: false, message: 'Cancelled reservations cannot be paid.' }, 409);
  }

  const options = {
    amount: SECURITY_CHARGE_PAISE,
    currency: 'INR',
    receipt: `receipt_${reservationIdValue}`
  };

  try {
    const order = await rzp.orders.create(options);

    const paymentsCollection = await getCollection('payments');
    await paymentsCollection.insertOne({
      reservation_id: new ObjectId(reservationIdValue),
      amount: SECURITY_CHARGE_PAISE,
      gateway_order_id: order.id,
      payment_status: 'pending',
      created_at: new Date().toISOString()
    });

    return jsonResponse({
      success: true,
      key_id,
      amount: order.amount,
      currency: order.currency,
      order_id: order.id
    });
  } catch (error) {
    return jsonResponse({ success: false, message: 'Unable to initialize Razorpay transaction.' }, 502);
  }
}
