import {
  createReservation,
  listReservations,
  updateReservationStatus
} from '../../../lib/reservationService.js';
import { jsonResponse, parseRequestBody, requireAdminSession } from '../../../lib/apiUtils';
import { emitUpdate } from '../../../lib/socketClient.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function normalizeScope(scopeValue: string | null) {
  if (scopeValue === 'today' || scopeValue === 'upcoming') {
    return scopeValue;
  }

  return 'all';
}

export async function GET(request: Request): Promise<Response> {
  if (!requireAdminSession(request)) {
    return jsonResponse({ success: false, message: 'Unauthorized.' }, 401);
  }

  const url = new URL(request.url);
  const scope = normalizeScope(url.searchParams.get('scope'));
  const reservations = await listReservations(scope);

  return jsonResponse({ success: true, reservations });
}

export async function POST(request: Request): Promise<Response> {
  const body = await parseRequestBody(request);

  try {
    const reservation = await createReservation(body);
    emitUpdate('RESERVATIONS_UPDATED');

    return jsonResponse(
      {
        success: true,
        message: 'Reservation submitted successfully.',
        reservation
      },
      201
    );
  } catch (error) {
    if (error instanceof Error) {
      const errorCode = (error as Error & { code?: string }).code;

      if (errorCode === 'VALIDATION') {
        return jsonResponse({ success: false, message: error.message }, 400);
      }

      if (errorCode === 'NO_TABLE_AVAILABLE') {
        return jsonResponse({ success: false, message: error.message }, 409);
      }
    }

    return jsonResponse({ success: false, message: 'Failed to create reservation.' }, 500);
  }
}

export async function PUT(request: Request): Promise<Response> {
  if (!requireAdminSession(request)) {
    return jsonResponse({ success: false, message: 'Unauthorized.' }, 401);
  }

  const body = await parseRequestBody(request);
  const reservationId = String(body.id ?? '').trim();
  const status = String(body.status ?? '').trim().toLowerCase();

  if (!reservationId) {
    return jsonResponse({ success: false, message: 'A valid reservation id is required.' }, 400);
  }

  if (!status) {
    return jsonResponse({ success: false, message: 'Reservation status is required.' }, 400);
  }

  try {
    const reservation = await updateReservationStatus(reservationId, status);

    if (!reservation) {
      return jsonResponse({ success: false, message: 'Reservation not found.' }, 404);
    }
    
    emitUpdate('RESERVATIONS_UPDATED');

    return jsonResponse({ success: true, reservation });
  } catch (error) {
    if (error instanceof Error && (error as Error & { code?: string }).code === 'VALIDATION') {
      return jsonResponse({ success: false, message: error.message }, 400);
    }

    return jsonResponse({ success: false, message: 'Failed to update reservation status.' }, 500);
  }
}
