import crypto from 'crypto';
import { getCollection, ObjectId, ensureInitialized } from '../../../../../lib/db.js';
import { jsonResponse, parseRequestBody } from '../../../../../lib/apiUtils';
import { emitUpdate } from '../../../../../lib/socketClient.js';

export const runtime = 'nodejs';

export async function POST(request: Request): Promise<Response> {
  const key_secret = process.env.RAZORPAY_KEY_SECRET;

  if (!key_secret) {
    return jsonResponse({ success: false, message: 'RAZORPAY_KEY_SECRET is not configured.' }, 500);
  }

  const body = await parseRequestBody(request);
  const { razorpay_payment_id, razorpay_order_id, razorpay_signature, reservation_id } = body;

  if (!razorpay_payment_id || !razorpay_order_id || !razorpay_signature || !reservation_id) {
    return jsonResponse({ success: false, message: 'Missing required parameters.' }, 400);
  }

  const text = razorpay_order_id + '|' + razorpay_payment_id;
  const generated_signature = crypto.createHmac('sha256', key_secret).update(text).digest('hex');

  await ensureInitialized();
  const paymentsCollection = await getCollection('payments');
  const reservationsCollection = await getCollection('reservations');

  if (generated_signature !== razorpay_signature) {
    await paymentsCollection.updateOne(
      { gateway_order_id: razorpay_order_id },
      { $set: { payment_status: 'failed', gateway_payment_id: razorpay_payment_id } }
    );
    return jsonResponse({ success: false, message: 'Signature verification failed.' }, 400);
  }

  await paymentsCollection.updateOne(
    { gateway_order_id: razorpay_order_id },
    { $set: { payment_status: 'success', gateway_payment_id: razorpay_payment_id } }
  );

  if (ObjectId.isValid(reservation_id)) {
    await reservationsCollection.updateOne(
      { _id: new ObjectId(reservation_id) },
      { $set: { status: 'confirmed' } }
    );
    emitUpdate('RESERVATIONS_UPDATED');
  }

  return jsonResponse({ success: true });
}
