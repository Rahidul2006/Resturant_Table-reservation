import { db } from '../../../lib/db.js';
import { jsonResponse, parseRequestBody, requireAdminSession, toPositiveInteger } from '../../../lib/apiUtils';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type SectionRecord = {
  id: number;
  name: string;
  description: string | null;
};

type TableRecord = {
  id: number;
  table_number: string;
  capacity: number;
  section_id: number;
  layout_row: number;
  layout_col: number;
  status: 'active' | 'inactive';
  created_at: string;
  section_name: string;
};

type GroupedSection = SectionRecord & {
  tables: TableRecord[];
};

function toNonNegativeInteger(value: string | undefined): number | null {
  const parsed = Number(value);

  if (!Number.isInteger(parsed) || parsed < 0) {
    return null;
  }

  return parsed;
}

function getGroupedTables(): GroupedSection[] {
  const sections = db
    .prepare('SELECT id, name, description FROM sections ORDER BY name ASC')
    .all() as SectionRecord[];

  const tables = db
    .prepare(
      `
      SELECT t.id, t.table_number, t.capacity, t.section_id, t.layout_row, t.layout_col, t.status, t.created_at, s.name AS section_name
      FROM tables t
      INNER JOIN sections s ON s.id = t.section_id
      ORDER BY s.name ASC, t.layout_row ASC, t.layout_col ASC, t.table_number ASC
    `
    )
    .all() as TableRecord[];

  return sections.map((section) => ({
    ...section,
    tables: tables.filter((table) => table.section_id === section.id)
  }));
}

function hasSection(sectionId: number) {
  const row = db.prepare('SELECT id FROM sections WHERE id = ?').get(sectionId);
  return Boolean(row);
}

export async function GET(request: Request): Promise<Response> {
  if (!requireAdminSession(request)) {
    return jsonResponse({ success: false, message: 'Unauthorized.' }, 401);
  }

  return jsonResponse({ success: true, sections: getGroupedTables() });
}

export async function POST(request: Request): Promise<Response> {
  if (!requireAdminSession(request)) {
    return jsonResponse({ success: false, message: 'Unauthorized.' }, 401);
  }

  const body = await parseRequestBody(request);
  const tableNumber = String(body.table_number ?? '').trim();
  const capacity = toPositiveInteger(body.capacity);
  const sectionId = toPositiveInteger(body.section_id);
  const layoutRow = body.layout_row === undefined ? 0 : toNonNegativeInteger(body.layout_row);
  const layoutCol = body.layout_col === undefined ? 0 : toNonNegativeInteger(body.layout_col);
  const status = String(body.status ?? 'active').trim().toLowerCase();

  if (!tableNumber) {
    return jsonResponse({ success: false, message: 'Table number is required.' }, 400);
  }

  if (!capacity) {
    return jsonResponse({ success: false, message: 'A valid table capacity is required.' }, 400);
  }

  if (!sectionId || !hasSection(sectionId)) {
    return jsonResponse({ success: false, message: 'A valid section is required.' }, 400);
  }

  if (layoutRow === null || layoutCol === null) {
    return jsonResponse({ success: false, message: 'Layout row and column must be 0 or greater.' }, 400);
  }

  if (!['active', 'inactive'].includes(status)) {
    return jsonResponse({ success: false, message: 'Status must be active or inactive.' }, 400);
  }

  try {
    const result = db
      .prepare(
        'INSERT INTO tables (table_number, capacity, section_id, layout_row, layout_col, status) VALUES (?, ?, ?, ?, ?, ?)'
      )
      .run(tableNumber, capacity, sectionId, layoutRow, layoutCol, status);

    const table = db
      .prepare(
        `
        SELECT t.id, t.table_number, t.capacity, t.section_id, t.layout_row, t.layout_col, t.status, t.created_at, s.name AS section_name
        FROM tables t
        INNER JOIN sections s ON s.id = t.section_id
        WHERE t.id = ?
      `
      )
      .get(result.lastInsertRowid) as TableRecord;

    return jsonResponse({ success: true, table }, 201);
  } catch (error) {
    if (error instanceof Error && error.message.includes('UNIQUE')) {
      return jsonResponse(
        { success: false, message: 'Table number already exists in this section.' },
        409
      );
    }

    return jsonResponse({ success: false, message: 'Failed to create table.' }, 500);
  }
}

export async function PUT(request: Request): Promise<Response> {
  if (!requireAdminSession(request)) {
    return jsonResponse({ success: false, message: 'Unauthorized.' }, 401);
  }

  const body = await parseRequestBody(request);
  const id = toPositiveInteger(body.id);
  const tableNumber = String(body.table_number ?? '').trim();
  const capacity = toPositiveInteger(body.capacity);
  const sectionId = toPositiveInteger(body.section_id);
  const requestedLayoutRow = body.layout_row === undefined ? null : toNonNegativeInteger(body.layout_row);
  const requestedLayoutCol = body.layout_col === undefined ? null : toNonNegativeInteger(body.layout_col);
  const status = String(body.status ?? 'active').trim().toLowerCase();

  if (!id) {
    return jsonResponse({ success: false, message: 'A valid table id is required.' }, 400);
  }

  if (!tableNumber) {
    return jsonResponse({ success: false, message: 'Table number is required.' }, 400);
  }

  if (!capacity) {
    return jsonResponse({ success: false, message: 'A valid table capacity is required.' }, 400);
  }

  if (!sectionId || !hasSection(sectionId)) {
    return jsonResponse({ success: false, message: 'A valid section is required.' }, 400);
  }

  if (body.layout_row !== undefined && requestedLayoutRow === null) {
    return jsonResponse({ success: false, message: 'Layout row must be 0 or greater.' }, 400);
  }

  if (body.layout_col !== undefined && requestedLayoutCol === null) {
    return jsonResponse({ success: false, message: 'Layout column must be 0 or greater.' }, 400);
  }

  if (!['active', 'inactive'].includes(status)) {
    return jsonResponse({ success: false, message: 'Status must be active or inactive.' }, 400);
  }

  const existing = db
    .prepare('SELECT id, layout_row, layout_col FROM tables WHERE id = ?')
    .get(id) as { id: number; layout_row: number; layout_col: number } | undefined;

  if (!existing) {
    return jsonResponse({ success: false, message: 'Table not found.' }, 404);
  }

  const layoutRow = requestedLayoutRow ?? Number(existing.layout_row ?? 0);
  const layoutCol = requestedLayoutCol ?? Number(existing.layout_col ?? 0);

  try {
    const result = db
      .prepare(
        'UPDATE tables SET table_number = ?, capacity = ?, section_id = ?, layout_row = ?, layout_col = ?, status = ? WHERE id = ?'
      )
      .run(tableNumber, capacity, sectionId, layoutRow, layoutCol, status, id);

    if (result.changes === 0) {
      return jsonResponse({ success: false, message: 'Table not found.' }, 404);
    }

    const updated = db
      .prepare(
        `
        SELECT t.id, t.table_number, t.capacity, t.section_id, t.layout_row, t.layout_col, t.status, t.created_at, s.name AS section_name
        FROM tables t
        INNER JOIN sections s ON s.id = t.section_id
        WHERE t.id = ?
      `
      )
      .get(id) as TableRecord;

    return jsonResponse({ success: true, table: updated });
  } catch (error) {
    if (error instanceof Error && error.message.includes('UNIQUE')) {
      return jsonResponse(
        { success: false, message: 'Table number already exists in this section.' },
        409
      );
    }

    return jsonResponse({ success: false, message: 'Failed to update table.' }, 500);
  }
}

export async function DELETE(request: Request): Promise<Response> {
  if (!requireAdminSession(request)) {
    return jsonResponse({ success: false, message: 'Unauthorized.' }, 401);
  }

  const body = await parseRequestBody(request);
  const id = toPositiveInteger(body.id);

  if (!id) {
    return jsonResponse({ success: false, message: 'A valid table id is required.' }, 400);
  }

  const result = db.prepare('DELETE FROM tables WHERE id = ?').run(id);

  if (result.changes === 0) {
    return jsonResponse({ success: false, message: 'Table not found.' }, 404);
  }

  return jsonResponse({ success: true, message: 'Table deleted successfully.' });
}
