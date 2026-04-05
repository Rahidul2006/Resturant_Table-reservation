import { createHmac, timingSafeEqual } from 'node:crypto';
import { db } from '../../../../lib/db.js';

export const runtime = 'nodejs';

const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET ?? '';

const paymentsSchemaSql = [
  'CREATE TABLE IF NOT EXISTS payments (',
  '  id INTEGER PRIMARY KEY AUTOINCREMENT,',
  '  reservation_id INTEGER,',
  '  amount INTEGER NOT NULL,',
  '  razorpay_order_id TEXT NOT NULL UNIQUE,',
  '  razorpay_payment_id TEXT,',
  "  payment_status TEXT NOT NULL CHECK(payment_status IN ('pending', 'success', 'failed')),",
  '  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,',
  '  FOREIGN KEY (reservation_id) REFERENCES reservations(id) ON DELETE SET NULL',
  ');',
  '',
  'CREATE INDEX IF NOT EXISTS idx_payments_order_id ON payments(razorpay_order_id);',
  'CREATE INDEX IF NOT EXISTS idx_payments_reservation_id ON payments(reservation_id);'
].join('\n');

const markSuccessSql = [
  'UPDATE payments',
  "SET payment_status = 'success',",
  '    razorpay_payment_id = COALESCE(?, razorpay_payment_id)',
  'WHERE razorpay_order_id = ?'
].join('\n');

const markFailedSql = [
  'UPDATE payments',
  "SET payment_status = 'failed',",
  '    razorpay_payment_id = COALESCE(?, razorpay_payment_id)',
  'WHERE razorpay_order_id = ?'
].join('\n');

db.exec(paymentsSchemaSql);

type RazorpayPaymentEntity = {
  id?: string;
  order_id?: string;
};

type RazorpayWebhookPayload = {
  event?: string;
  payload?: {
    payment?: {
      entity?: RazorpayPaymentEntity;
    };
  };
};

function isSignatureValid(rawBody: string, receivedSignature: string) {
  const expectedSignature = createHmac('sha256', webhookSecret).update(rawBody).digest('hex');

  const expectedBuffer = Buffer.from(expectedSignature, 'utf8');
  const receivedBuffer = Buffer.from(receivedSignature, 'utf8');

  if (expectedBuffer.length !== receivedBuffer.length) {
    return false;
  }

  return timingSafeEqual(expectedBuffer, receivedBuffer);
}

function markPaymentSuccess(orderId: string, paymentId: string | null) {
  const tx = db.transaction(() => {
    db.prepare(markSuccessSql).run(paymentId, orderId);

    const payment = db
      .prepare('SELECT reservation_id FROM payments WHERE razorpay_order_id = ? LIMIT 1')
      .get(orderId) as { reservation_id?: number } | undefined;

    if (payment?.reservation_id) {
      db.prepare("UPDATE reservations SET status = 'confirmed' WHERE id = ?").run(payment.reservation_id);
    }
  });

  tx();
}

function markPaymentFailed(orderId: string, paymentId: string | null) {
  db.prepare(markFailedSql).run(paymentId, orderId);
}

export async function POST(request: Request): Promise<Response> {
  const receivedSignature = request.headers.get('x-razorpay-signature') ?? '';

  if (!webhookSecret || !receivedSignature) {
    return new Response('Invalid webhook signature', { status: 400 });
  }

  const rawBody = await request.text();

  if (!isSignatureValid(rawBody, receivedSignature)) {
    return new Response('Invalid webhook signature', { status: 400 });
  }

  let eventData: RazorpayWebhookPayload;

  try {
    eventData = JSON.parse(rawBody) as RazorpayWebhookPayload;
  } catch {
    return new Response('Invalid payload', { status: 400 });
  }

  const eventName = String(eventData.event ?? '');
  const paymentEntity = eventData.payload?.payment?.entity;
  const orderId = String(paymentEntity?.order_id ?? '');
  const paymentId = paymentEntity?.id ? String(paymentEntity.id) : null;

  if (orderId) {
    if (eventName === 'payment.captured') {
      markPaymentSuccess(orderId, paymentId);
    } else if (eventName === 'payment.failed') {
      markPaymentFailed(orderId, paymentId);
    }
  }

  return new Response('Webhook received', { status: 200 });
}
