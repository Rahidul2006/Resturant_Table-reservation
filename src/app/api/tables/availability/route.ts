import { jsonResponse } from '../../../../lib/apiUtils';
import { getSeatMapAvailability } from '../../../../lib/reservationService.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function toPositiveIntegerOrNull(value: string | null): number | null {
  if (!value) {
    return null;
  }

  const parsed = Number(value);

  if (!Number.isInteger(parsed) || parsed <= 0) {
    return null;
  }

  return parsed;
}

function isDate(value: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(value);
}

function isTime(value: string) {
  if (!/^\d{2}:\d{2}$/.test(value)) {
    return false;
  }

  const [hourPart, minutePart] = value.split(':');
  const hours = Number(hourPart);
  const minutes = Number(minutePart);

  return Number.isInteger(hours) && Number.isInteger(minutes) && hours >= 0 && hours <= 23 && minutes >= 0 && minutes <= 59;
}

export async function GET(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const reservationDate = String(url.searchParams.get('reservation_date') ?? '').trim();
  const reservationTime = String(url.searchParams.get('reservation_time') ?? '').trim();
  const guestsValue = url.searchParams.get('guests');
  const sectionIdValue = url.searchParams.get('section_id');

  if (!isDate(reservationDate)) {
    return jsonResponse(
      {
        success: false,
        message: 'reservation_date must be in YYYY-MM-DD format.'
      },
      400
    );
  }

  if (!isTime(reservationTime)) {
    return jsonResponse(
      {
        success: false,
        message: 'reservation_time must be in HH:MM format.'
      },
      400
    );
  }

  let guests: number | undefined;

  if (guestsValue !== null && guestsValue !== '') {
    const parsedGuests = Number(guestsValue);

    if (!Number.isInteger(parsedGuests) || parsedGuests < 1 || parsedGuests > 20) {
      return jsonResponse(
        {
          success: false,
          message: 'guests must be an integer between 1 and 20.'
        },
        400
      );
    }

    guests = parsedGuests;
  }

  let sectionId: number | undefined;

  if (sectionIdValue !== null && sectionIdValue !== '') {
    const parsedSectionId = toPositiveIntegerOrNull(sectionIdValue);

    if (!parsedSectionId) {
      return jsonResponse(
        {
          success: false,
          message: 'section_id must be a positive integer.'
        },
        400
      );
    }

    sectionId = parsedSectionId;
  }

  const sections = await getSeatMapAvailability({
    reservationDate,
    reservationTime,
    guests,
    sectionId: sectionId ? String(sectionId) : null
  });

  return jsonResponse({
    success: true,
    query: {
      reservation_date: reservationDate,
      reservation_time: reservationTime,
      guests: guests ?? null,
      section_id: sectionId ?? null
    },
    sections
  });
}
