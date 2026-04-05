import { db } from './db.js';

const CONFLICT_WINDOW_MINUTES = Number(process.env.RESERVATION_CONFLICT_WINDOW_MINUTES ?? 120);
const RESERVATION_STATUSES = new Set(['pending', 'confirmed', 'cancelled']);

function toMinutes(timeValue) {
  const [hourPart, minutePart] = String(timeValue).split(':');
  const hours = Number(hourPart);
  const minutes = Number(minutePart);

  if (!Number.isInteger(hours) || !Number.isInteger(minutes)) {
    return null;
  }

  if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) {
    return null;
  }

  return hours * 60 + minutes;
}

function isValidDate(dateValue) {
  return /^\d{4}-\d{2}-\d{2}$/.test(String(dateValue));
}

function isValidTime(timeValue) {
  return /^\d{2}:\d{2}$/.test(String(timeValue)) && toMinutes(timeValue) !== null;
}

function isValidEmail(emailValue) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(emailValue));
}

function normalizeSectionId(sectionIdValue) {
  if (sectionIdValue === '' || sectionIdValue === null || sectionIdValue === undefined) {
    return null;
  }

  const value = Number(sectionIdValue);
  return Number.isInteger(value) && value > 0 ? value : null;
}

function normalizeTableId(tableIdValue) {
  if (tableIdValue === '' || tableIdValue === null || tableIdValue === undefined) {
    return null;
  }

  const value = Number(tableIdValue);
  return Number.isInteger(value) && value > 0 ? value : null;
}

function buildValidationError(message) {
  const error = new Error(message);
  error.code = 'VALIDATION';
  return error;
}

function buildNoTableError(message) {
  const error = new Error(message);
  error.code = 'NO_TABLE_AVAILABLE';
  return error;
}

function getTableById(tableId) {
  return db
    .prepare(
      `
      SELECT t.id, t.table_number, t.capacity, t.section_id, t.status, s.name AS section_name
      FROM tables t
      INNER JOIN sections s ON s.id = t.section_id
      WHERE t.id = ?
    `
    )
    .get(tableId);
}

function getSectionRows(sectionId = null) {
  let query = 'SELECT id, name, description FROM sections';
  const params = [];

  if (sectionId) {
    query += ' WHERE id = ?';
    params.push(sectionId);
  }

  query += ' ORDER BY name ASC';

  return db.prepare(query).all(...params);
}

function getActiveTableRows(sectionId = null) {
  let query = `
    SELECT t.id, t.table_number, t.capacity, t.section_id, t.layout_row, t.layout_col, t.status, s.name AS section_name
    FROM tables t
    INNER JOIN sections s ON s.id = t.section_id
    WHERE t.status = 'active'
  `;

  const params = [];

  if (sectionId) {
    query += ' AND t.section_id = ?';
    params.push(sectionId);
  }

  query += ' ORDER BY s.name ASC, t.layout_row ASC, t.layout_col ASC, t.table_number ASC';

  return db.prepare(query).all(...params);
}

export function validateReservationInput(payload) {
  const errors = [];

  const customerName = String(payload.customer_name ?? '').trim();
  const phone = String(payload.phone ?? '').trim();
  const email = String(payload.email ?? '').trim().toLowerCase();
  const reservationDate = String(payload.reservation_date ?? '').trim();
  const reservationTime = String(payload.reservation_time ?? '').trim();
  const guests = Number(payload.guests);
  const sectionId = normalizeSectionId(payload.section_id);
  const tableId = normalizeTableId(payload.table_id);

  if (customerName.length < 2) {
    errors.push('Customer name must be at least 2 characters.');
  }

  if (phone.length < 6) {
    errors.push('Phone number must be at least 6 characters.');
  }

  if (!isValidEmail(email)) {
    errors.push('A valid email address is required.');
  }

  if (!Number.isInteger(guests) || guests < 1 || guests > 20) {
    errors.push('Guests must be between 1 and 20.');
  }

  if (!isValidDate(reservationDate)) {
    errors.push('Reservation date format must be YYYY-MM-DD.');
  }

  if (!isValidTime(reservationTime)) {
    errors.push('Reservation time format must be HH:MM.');
  }

  if (payload.section_id !== '' && payload.section_id !== null && payload.section_id !== undefined && sectionId === null) {
    errors.push('Preferred section is invalid.');
  }

  if (payload.table_id !== '' && payload.table_id !== null && payload.table_id !== undefined && tableId === null) {
    errors.push('Selected table is invalid.');
  }

  const requestedDateTime = new Date(`${reservationDate}T${reservationTime}:00`);

  if (!Number.isNaN(requestedDateTime.getTime()) && requestedDateTime.getTime() < Date.now() - 5 * 60 * 1000) {
    errors.push('Reservation date and time cannot be in the past.');
  }

  return {
    errors,
    data: {
      customer_name: customerName,
      phone,
      email,
      guests,
      reservation_date: reservationDate,
      reservation_time: reservationTime,
      section_id: sectionId,
      table_id: tableId
    }
  };
}

export function hasTimeConflict(tableId, reservationDate, reservationTime) {
  const requestedMinutes = toMinutes(reservationTime);

  if (requestedMinutes === null) {
    return true;
  }

  const existingReservations = db
    .prepare(
      `
      SELECT reservation_time
      FROM reservations
      WHERE table_id = ?
        AND reservation_date = ?
        AND status IN ('pending', 'confirmed')
    `
    )
    .all(tableId, reservationDate);

  for (const reservation of existingReservations) {
    const existingMinutes = toMinutes(reservation.reservation_time);

    if (existingMinutes === null) {
      continue;
    }

    if (Math.abs(existingMinutes - requestedMinutes) < CONFLICT_WINDOW_MINUTES) {
      return true;
    }
  }

  return false;
}

export function findAvailableTable({ guests, sectionId, reservationDate, reservationTime }) {
  let query = `
    SELECT t.id, t.table_number, t.capacity, t.section_id, s.name AS section_name
    FROM tables t
    INNER JOIN sections s ON s.id = t.section_id
    WHERE t.status = 'active'
      AND t.capacity >= ?
  `;

  const params = [guests];

  if (sectionId) {
    query += ' AND t.section_id = ?';
    params.push(sectionId);
  }

  query += ' ORDER BY t.capacity ASC, t.table_number ASC';

  const candidateTables = db.prepare(query).all(...params);

  for (const table of candidateTables) {
    if (!hasTimeConflict(table.id, reservationDate, reservationTime)) {
      return table;
    }
  }

  return null;
}

export function getSeatMapAvailability({ reservationDate, reservationTime, guests, sectionId }) {
  const normalizedSectionId = normalizeSectionId(sectionId);
  const parsedGuests = Number(guests);
  const guestCount = Number.isInteger(parsedGuests) && parsedGuests > 0 ? parsedGuests : null;
  const hasValidDateTime = isValidDate(reservationDate) && isValidTime(reservationTime);

  const sections = getSectionRows(normalizedSectionId).map((section) => ({
    ...section,
    tables: []
  }));

  const sectionMap = new Map(sections.map((section) => [section.id, section]));
  const tables = getActiveTableRows(normalizedSectionId);

  for (const table of tables) {
    const tableSection = sectionMap.get(table.section_id);

    if (!tableSection) {
      continue;
    }

    const matchesGuestCount = guestCount ? table.capacity >= guestCount : true;
    const hasConflict = hasValidDateTime
      ? hasTimeConflict(table.id, reservationDate, reservationTime)
      : false;

    tableSection.tables.push({
      ...table,
      is_available: matchesGuestCount && !hasConflict,
      is_conflict: hasConflict,
      matches_guest_count: matchesGuestCount
    });
  }

  return sections;
}

export function getReservationById(reservationId) {
  return db
    .prepare(
      `
      SELECT r.*, t.table_number, t.capacity AS table_capacity, s.name AS section_name
      FROM reservations r
      INNER JOIN tables t ON t.id = r.table_id
      INNER JOIN sections s ON s.id = r.section_id
      WHERE r.id = ?
    `
    )
    .get(reservationId);
}

export function createReservation(payload) {
  const { errors, data } = validateReservationInput(payload);

  if (errors.length > 0) {
    throw buildValidationError(errors.join('\n'));
  }

  let selectedTable = null;

  if (data.table_id) {
    selectedTable = getTableById(data.table_id);

    if (!selectedTable || selectedTable.status !== 'active') {
      throw buildNoTableError('Selected table is not available.');
    }

    if (data.section_id && selectedTable.section_id !== data.section_id) {
      throw buildValidationError('Selected table does not belong to your preferred section.');
    }

    if (selectedTable.capacity < data.guests) {
      throw buildValidationError('Selected table cannot accommodate the selected guest count.');
    }

    if (hasTimeConflict(selectedTable.id, data.reservation_date, data.reservation_time)) {
      throw buildNoTableError('Selected table is already booked for this date and time.');
    }
  } else {
    selectedTable = findAvailableTable({
      guests: data.guests,
      sectionId: data.section_id,
      reservationDate: data.reservation_date,
      reservationTime: data.reservation_time
    });
  }

  if (!selectedTable) {
    throw buildNoTableError('No table available for this date/time and guest count.');
  }

  const result = db
    .prepare(
      `
      INSERT INTO reservations (
        customer_name,
        phone,
        email,
        guests,
        reservation_date,
        reservation_time,
        table_id,
        section_id,
        status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending')
    `
    )
    .run(
      data.customer_name,
      data.phone,
      data.email,
      data.guests,
      data.reservation_date,
      data.reservation_time,
      selectedTable.id,
      selectedTable.section_id
    );

  return getReservationById(result.lastInsertRowid);
}

export function listReservations(scope = 'all') {
  const today = new Date().toISOString().slice(0, 10);
  let whereClause = '';
  const params = [];

  if (scope === 'today') {
    whereClause = 'WHERE r.reservation_date = ?';
    params.push(today);
  } else if (scope === 'upcoming') {
    whereClause = 'WHERE r.reservation_date > ?';
    params.push(today);
  }

  return db
    .prepare(
      `
      SELECT r.*, t.table_number, t.capacity AS table_capacity, s.name AS section_name
      FROM reservations r
      INNER JOIN tables t ON t.id = r.table_id
      INNER JOIN sections s ON s.id = r.section_id
      ${whereClause}
      ORDER BY r.reservation_date ASC, r.reservation_time ASC
    `
    )
    .all(...params);
}

export function updateReservationStatus(reservationId, status) {
  const normalizedStatus = String(status ?? '').trim().toLowerCase();

  if (!RESERVATION_STATUSES.has(normalizedStatus)) {
    const statusError = new Error('Invalid reservation status.');
    statusError.code = 'VALIDATION';
    throw statusError;
  }

  const existingReservation = getReservationById(reservationId);

  if (!existingReservation) {
    return null;
  }

  if (existingReservation.status === normalizedStatus) {
    return existingReservation;
  }

  const result = db
    .prepare('UPDATE reservations SET status = ? WHERE id = ?')
    .run(normalizedStatus, reservationId);

  if (result.changes === 0) {
    return getReservationById(reservationId);
  }

  return getReservationById(reservationId);
}

export function getDashboardStats() {
  const today = new Date().toISOString().slice(0, 10);

  const sections = Number(db.prepare('SELECT COUNT(*) AS count FROM sections').get().count ?? 0);
  const tables = Number(db.prepare('SELECT COUNT(*) AS count FROM tables').get().count ?? 0);
  const todayReservations = Number(
    db.prepare('SELECT COUNT(*) AS count FROM reservations WHERE reservation_date = ?').get(today).count ?? 0
  );
  const upcomingReservations = Number(
    db.prepare('SELECT COUNT(*) AS count FROM reservations WHERE reservation_date > ?').get(today).count ?? 0
  );
  const pendingReservations = Number(
    db.prepare("SELECT COUNT(*) AS count FROM reservations WHERE status = 'pending'").get().count ?? 0
  );

  return {
    sections,
    tables,
    todayReservations,
    upcomingReservations,
    pendingReservations
  };
}
