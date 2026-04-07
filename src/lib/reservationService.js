import { getCollection, ObjectId, ensureInitialized } from './db.js';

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

function normalizeId(idValue) {
  if (idValue === '' || idValue === null || idValue === undefined) {
    return null;
  }
  try {
    return new ObjectId(idValue);
  } catch {
    return null;
  }
}

function normalizeSectionId(sectionIdValue) {
  return normalizeId(sectionIdValue);
}

function normalizeTableId(tableIdValue) {
  return normalizeId(tableIdValue);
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

  if (payload.section_id && sectionId === null) {
    errors.push('Preferred section is invalid.');
  }

  if (payload.table_id && tableId === null) {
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
      section_id: sectionId ? String(sectionId) : null,
      table_id: tableId ? String(tableId) : null
    }
  };
}

async function getTableById(tableId) {
  await ensureInitialized();
  const tablesCollection = await getCollection('tables');
  const sectionsCollection = await getCollection('sections');
  
  const idValue = normalizeId(tableId);
  if (!idValue) return null;

  const table = await tablesCollection.findOne({ _id: idValue });
  if (!table) return null;

  let sectionName = null;
  if (table.section_id) {
    const sectionIdVal = normalizeId(table.section_id);
    if(sectionIdVal) {
      const section = await sectionsCollection.findOne({ _id: sectionIdVal });
      if (section) sectionName = section.name;
    }
  }

  return {
    ...table,
    id: table._id.toString(),
    section_id: table.section_id ? table.section_id.toString() : null,
    section_name: sectionName
  };
}

async function getSectionRows(sectionId = null) {
  await ensureInitialized();
  const sectionsCollection = await getCollection('sections');
  
  const query = {};
  const idValue = normalizeId(sectionId);
  if (idValue) {
    query._id = idValue;
  }

  const sections = await sectionsCollection.find(query).sort({ name: 1 }).toArray();
  return sections.map(s => ({
    ...s,
    id: s._id.toString()
  }));
}

async function getActiveTableRows(sectionId = null) {
  await ensureInitialized();
  const tablesCollection = await getCollection('tables');
  const sectionsCollection = await getCollection('sections');

  // Preload sections to join
  const allSections = await sectionsCollection.find().toArray();
  const sectionMap = new Map(allSections.map(s => [s._id.toString(), s.name]));

  const query = { status: 'active' };
  const idValue = normalizeId(sectionId);
  if (idValue) {
    query.section_id = idValue;
  }

  const tablesRaw = await tablesCollection.find(query).toArray();
  
  const tables = tablesRaw.map(t => ({
    ...t,
    id: t._id.toString(),
    section_id: t.section_id ? t.section_id.toString() : null,
    section_name: sectionMap.get(t.section_id ? t.section_id.toString() : '') || 'Unknown'
  }));

  tables.sort((a, b) => {
    if (a.section_name !== b.section_name) {
      return a.section_name.localeCompare(b.section_name);
    }
    if (a.layout_row !== b.layout_row) return a.layout_row - b.layout_row;
    if (a.layout_col !== b.layout_col) return a.layout_col - b.layout_col;
    return a.table_number.localeCompare(b.table_number);
  });

  return tables;
}

export async function hasTimeConflict(tableId, reservationDate, reservationTime) {
  const requestedMinutes = toMinutes(reservationTime);

  if (requestedMinutes === null) {
    return true;
  }

  await ensureInitialized();
  const reservationsCollection = await getCollection('reservations');
  
  const idValue = normalizeId(tableId);
  if (!idValue) return true;

  const existingReservations = await reservationsCollection.find({
    table_id: idValue,
    reservation_date: reservationDate,
    status: { $in: ['pending', 'confirmed'] }
  }).toArray();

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

export async function findAvailableTable({ guests, sectionId, reservationDate, reservationTime }) {
  await ensureInitialized();
  const tablesCollection = await getCollection('tables');
  const sectionsCollection = await getCollection('sections');

  const allSections = await sectionsCollection.find().toArray();
  const sectionMap = new Map(allSections.map(s => [s._id.toString(), s.name]));

  const query = {
    status: 'active',
    capacity: { $gte: Number(guests) }
  };

  const idValue = normalizeId(sectionId);
  if (idValue) {
    query.section_id = idValue;
  }

  const candidateTablesRaw = await tablesCollection.find(query).toArray();
  const candidateTables = candidateTablesRaw.map(t => ({
    ...t,
    id: t._id.toString(),
    section_id: t.section_id ? t.section_id.toString() : null,
    section_name: sectionMap.get(t.section_id ? t.section_id.toString() : '') || 'Unknown'
  }));

  candidateTables.sort((a, b) => {
    if (a.capacity !== b.capacity) return a.capacity - b.capacity;
    return a.table_number.localeCompare(b.table_number);
  });

  for (const table of candidateTables) {
    const conflict = await hasTimeConflict(table.id, reservationDate, reservationTime);
    if (!conflict) {
      return table;
    }
  }

  return null;
}

export async function getSeatMapAvailability({ reservationDate, reservationTime, guests, sectionId }) {
  const parsedGuests = Number(guests);
  const guestCount = Number.isInteger(parsedGuests) && parsedGuests > 0 ? parsedGuests : null;
  const hasValidDateTime = isValidDate(reservationDate) && isValidTime(reservationTime);

  const sectionsRaw = await getSectionRows(sectionId);
  const sections = sectionsRaw.map(section => ({
    ...section,
    tables: []
  }));

  const sectionMap = new Map(sections.map(section => [section.id, section]));
  const tables = await getActiveTableRows(sectionId);

  for (const table of tables) {
    const tableSection = sectionMap.get(table.section_id);

    if (!tableSection) {
      continue;
    }

    const matchesGuestCount = guestCount ? table.capacity >= guestCount : true;
    const hasConflict = hasValidDateTime
      ? await hasTimeConflict(table.id, reservationDate, reservationTime)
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

export async function getReservationById(reservationId) {
  await ensureInitialized();
  const reservationsCollection = await getCollection('reservations');
  const tablesCollection = await getCollection('tables');
  const sectionsCollection = await getCollection('sections');
  
  const idValue = normalizeId(reservationId);
  if (!idValue) return null;

  const reservation = await reservationsCollection.findOne({ _id: idValue });
  if (!reservation) return null;

  let tableNumber = null;
  let tableCapacity = null;
  if (reservation.table_id) {
    const tableValue = normalizeId(reservation.table_id);
    if(tableValue) {
      const table = await tablesCollection.findOne({ _id: tableValue });
      if (table) {
        tableNumber = table.table_number;
        tableCapacity = table.capacity;
      }
    }
  }

  let sectionName = null;
  if (reservation.section_id) {
    const sectionValue = normalizeId(reservation.section_id);
    if(sectionValue) {
      const section = await sectionsCollection.findOne({ _id: sectionValue });
      if (section) {
        sectionName = section.name;
      }
    }
  }

  return {
    ...reservation,
    id: reservation._id.toString(),
    table_id: reservation.table_id ? reservation.table_id.toString() : null,
    section_id: reservation.section_id ? reservation.section_id.toString() : null,
    table_number: tableNumber,
    table_capacity: tableCapacity,
    section_name: sectionName
  };
}

export async function createReservation(payload) {
  const { errors, data } = validateReservationInput(payload);

  if (errors.length > 0) {
    throw buildValidationError(errors.join('\n'));
  }

  let selectedTable = null;

  if (data.table_id) {
    selectedTable = await getTableById(data.table_id);

    if (!selectedTable || selectedTable.status !== 'active') {
      throw buildNoTableError('Selected table is not available.');
    }

    if (data.section_id && selectedTable.section_id !== data.section_id) {
      throw buildValidationError('Selected table does not belong to your preferred section.');
    }

    if (selectedTable.capacity < data.guests) {
      throw buildValidationError('Selected table cannot accommodate the selected guest count.');
    }

    if (await hasTimeConflict(selectedTable.id, data.reservation_date, data.reservation_time)) {
      throw buildNoTableError('Selected table is already booked for this date and time.');
    }
  } else {
    selectedTable = await findAvailableTable({
      guests: data.guests,
      sectionId: data.section_id,
      reservationDate: data.reservation_date,
      reservationTime: data.reservation_time
    });
  }

  if (!selectedTable) {
    throw buildNoTableError('No table available for this date/time and guest count.');
  }

  await ensureInitialized();
  const reservationsCollection = await getCollection('reservations');

  const insertResult = await reservationsCollection.insertOne({
    customer_name: data.customer_name,
    phone: data.phone,
    email: data.email,
    guests: data.guests,
    reservation_date: data.reservation_date,
    reservation_time: data.reservation_time,
    table_id: new ObjectId(selectedTable.id),
    section_id: new ObjectId(selectedTable.section_id),
    status: 'pending',
    created_at: new Date().toISOString()
  });

  return await getReservationById(insertResult.insertedId);
}

export async function listReservations(scope = 'all') {
  await ensureInitialized();
  const reservationsCollection = await getCollection('reservations');
  const tablesCollection = await getCollection('tables');
  const sectionsCollection = await getCollection('sections');
  
  const today = new Date().toISOString().slice(0, 10);
  const query = {};

  if (scope === 'today') {
    query.reservation_date = today;
  } else if (scope === 'upcoming') {
    query.reservation_date = { $gt: today };
  }

  const reservationsRaw = await reservationsCollection
    .find(query)
    .sort({ reservation_date: 1, reservation_time: 1 })
    .toArray();

  const allTables = await tablesCollection.find().toArray();
  const tableMap = new Map(allTables.map(t => [t._id.toString(), t]));

  const allSections = await sectionsCollection.find().toArray();
  const sectionMap = new Map(allSections.map(s => [s._id.toString(), s.name]));

  const mapped = reservationsRaw.map(r => {
    const tableIdStr = r.table_id ? r.table_id.toString() : '';
    const sectionIdStr = r.section_id ? r.section_id.toString() : '';
    const table = tableMap.get(tableIdStr);

    return {
      ...r,
      id: r._id.toString(),
      table_id: tableIdStr,
      section_id: sectionIdStr,
      table_number: table ? table.table_number : null,
      table_capacity: table ? table.capacity : null,
      section_name: sectionMap.get(sectionIdStr) || null
    };
  });

  return mapped;
}

export async function updateReservationStatus(reservationId, status) {
  const normalizedStatus = String(status ?? '').trim().toLowerCase();

  if (!RESERVATION_STATUSES.has(normalizedStatus)) {
    const statusError = new Error('Invalid reservation status.');
    statusError.code = 'VALIDATION';
    throw statusError;
  }

  const existingReservation = await getReservationById(reservationId);

  if (!existingReservation) {
    return null;
  }

  if (existingReservation.status === normalizedStatus) {
    return existingReservation;
  }

  await ensureInitialized();
  const reservationsCollection = await getCollection('reservations');

  const idValue = normalizeId(reservationId);
  const updateResult = await reservationsCollection.updateOne(
    { _id: idValue },
    { $set: { status: normalizedStatus } }
  );

  if (updateResult.modifiedCount === 0) {
    return await getReservationById(reservationId);
  }

  return await getReservationById(reservationId);
}

export async function getDashboardStats() {
  await ensureInitialized();
  const sectionsCollection = await getCollection('sections');
  const tablesCollection = await getCollection('tables');
  const reservationsCollection = await getCollection('reservations');

  const today = new Date().toISOString().slice(0, 10);

  const sectionsCount = await sectionsCollection.countDocuments();
  const tablesCount = await tablesCollection.countDocuments();
  const todayReservationsCount = await reservationsCollection.countDocuments({ reservation_date: today });
  const upcomingReservationsCount = await reservationsCollection.countDocuments({ reservation_date: { $gt: today } });
  const pendingReservationsCount = await reservationsCollection.countDocuments({ status: 'pending' });

  return {
    sections: sectionsCount,
    tables: tablesCount,
    todayReservations: todayReservationsCount,
    upcomingReservations: upcomingReservationsCount,
    pendingReservations: pendingReservationsCount
  };
}
