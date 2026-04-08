import { getCollection, ObjectId, ensureInitialized } from '../../../lib/db.js';
import { jsonResponse, parseRequestBody, requireAdminSession, toPositiveInteger } from '../../../lib/apiUtils';
import { emitUpdate } from '../../../lib/socketClient.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function toNonNegativeInteger(value: string | undefined): number | null {
  const parsed = Number(value);

  if (!Number.isInteger(parsed) || parsed < 0) {
    return null;
  }

  return parsed;
}

async function getGroupedTables() {
  await ensureInitialized();
  const sectionsCollection = await getCollection('sections');
  const tablesCollection = await getCollection('tables');

  const sectionsRaw = await sectionsCollection.find().sort({ name: 1 }).toArray();
  const sections = sectionsRaw.map((s: any) => ({
    ...s,
    id: s._id.toString()
  }));

  const tablesRaw = await tablesCollection.find().toArray();
  const tables = tablesRaw.map((t: any) => {
    const section = sections.find((s: any) => s.id === (t.section_id ? t.section_id.toString() : ''));
    return {
      ...t,
      id: t._id.toString(),
      section_id: t.section_id ? t.section_id.toString() : null,
      section_name: section ? section.name : 'Unknown'
    };
  });

  tables.sort((a: any, b: any) => {
    if (a.section_name !== b.section_name) {
      return a.section_name.localeCompare(b.section_name);
    }
    if (a.layout_row !== b.layout_row) return a.layout_row - b.layout_row;
    if (a.layout_col !== b.layout_col) return a.layout_col - b.layout_col;
    return a.table_number.localeCompare(b.table_number);
  });

  return sections.map((section: any) => ({
    ...section,
    tables: tables.filter((table: any) => table.section_id === section.id)
  }));
}

async function hasSection(sectionIdValue: string) {
  if (!ObjectId.isValid(sectionIdValue)) return false;
  await ensureInitialized();
  const sectionsCollection = await getCollection('sections');
  const row = await sectionsCollection.findOne({ _id: new ObjectId(sectionIdValue) });
  return Boolean(row);
}

export async function GET(request: Request): Promise<Response> {
  if (!requireAdminSession(request)) {
    return jsonResponse({ success: false, message: 'Unauthorized.' }, 401);
  }

  const sections = await getGroupedTables();
  return jsonResponse({ success: true, sections });
}

export async function POST(request: Request): Promise<Response> {
  if (!requireAdminSession(request)) {
    return jsonResponse({ success: false, message: 'Unauthorized.' }, 401);
  }

  const body = await parseRequestBody(request);
  const tableNumber = String(body.table_number ?? '').trim();
  const capacity = toPositiveInteger(body.capacity);
  const sectionIdValue = String(body.section_id ?? '').trim();
  const layoutRow = body.layout_row === undefined ? 0 : toNonNegativeInteger(body.layout_row);
  const layoutCol = body.layout_col === undefined ? 0 : toNonNegativeInteger(body.layout_col);
  const status = String(body.status ?? 'active').trim().toLowerCase();

  if (!tableNumber) {
    return jsonResponse({ success: false, message: 'Table number is required.' }, 400);
  }

  if (!capacity) {
    return jsonResponse({ success: false, message: 'A valid table capacity is required.' }, 400);
  }

  if (!sectionIdValue || !(await hasSection(sectionIdValue))) {
    return jsonResponse({ success: false, message: 'A valid section is required.' }, 400);
  }

  if (layoutRow === null || layoutCol === null) {
    return jsonResponse({ success: false, message: 'Layout row and column must be 0 or greater.' }, 400);
  }

  if (!['active', 'inactive'].includes(status)) {
    return jsonResponse({ success: false, message: 'Status must be active or inactive.' }, 400);
  }

  try {
    await ensureInitialized();
    const tablesCollection = await getCollection('tables');

    const doc = {
      table_number: tableNumber,
      capacity,
      section_id: new ObjectId(sectionIdValue),
      layout_row: layoutRow,
      layout_col: layoutCol,
      status,
      created_at: new Date().toISOString()
    };

    const result = await tablesCollection.insertOne(doc);
    const table = await tablesCollection.findOne({ _id: result.insertedId });
    if (!table) throw new Error('Failed to retrieve inserted table');
    
    const sectionsCollection = await getCollection('sections');
    const section = await sectionsCollection.findOne({ _id: new ObjectId(sectionIdValue) });

    emitUpdate('TABLES_UPDATED');

    return jsonResponse({ 
      success: true, 
      table: {
        ...table,
        id: table._id.toString(),
        section_id: table.section_id ? table.section_id.toString() : null,
        section_name: section ? section.name : 'Unknown'
      }
    }, 201);
  } catch (error) {
    if (error instanceof Error && error.message.includes('duplicate key error')) {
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
  const idValue = String(body.id ?? '').trim();
  const tableNumber = String(body.table_number ?? '').trim();
  const capacity = toPositiveInteger(body.capacity);
  const sectionIdValue = String(body.section_id ?? '').trim();
  const requestedLayoutRow = body.layout_row === undefined ? null : toNonNegativeInteger(body.layout_row);
  const requestedLayoutCol = body.layout_col === undefined ? null : toNonNegativeInteger(body.layout_col);
  const status = String(body.status ?? 'active').trim().toLowerCase();

  if (!idValue || !ObjectId.isValid(idValue)) {
    return jsonResponse({ success: false, message: 'A valid table id is required.' }, 400);
  }

  if (!tableNumber) {
    return jsonResponse({ success: false, message: 'Table number is required.' }, 400);
  }

  if (!capacity) {
    return jsonResponse({ success: false, message: 'A valid table capacity is required.' }, 400);
  }

  if (!sectionIdValue || !(await hasSection(sectionIdValue))) {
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

  await ensureInitialized();
  const tablesCollection = await getCollection('tables');
  
  const existing = await tablesCollection.findOne({ _id: new ObjectId(idValue) });

  if (!existing) {
    return jsonResponse({ success: false, message: 'Table not found.' }, 404);
  }

  const layoutRow = requestedLayoutRow ?? Number(existing.layout_row ?? 0);
  const layoutCol = requestedLayoutCol ?? Number(existing.layout_col ?? 0);

  try {
    const result = await tablesCollection.updateOne(
      { _id: new ObjectId(idValue) },
      {
        $set: {
          table_number: tableNumber,
          capacity,
          section_id: new ObjectId(sectionIdValue),
          layout_row: layoutRow,
          layout_col: layoutCol,
          status
        }
      }
    );

    if (result.matchedCount === 0) {
      return jsonResponse({ success: false, message: 'Table not found.' }, 404);
    }

    const updated = await tablesCollection.findOne({ _id: new ObjectId(idValue) });
    if (!updated) throw new Error('Failed to retrieve updated table');
    
    const sectionsCollection = await getCollection('sections');
    const section = await sectionsCollection.findOne({ _id: new ObjectId(sectionIdValue) });

    emitUpdate('TABLES_UPDATED');

    return jsonResponse({ 
      success: true, 
      table: {
        ...updated,
        id: updated._id.toString(),
        section_id: updated.section_id ? updated.section_id.toString() : null,
        section_name: section ? section.name : 'Unknown'
      }
    });
  } catch (error) {
    if (error instanceof Error && error.message.includes('duplicate key error')) {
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
  const idValue = String(body.id ?? '').trim();

  if (!idValue || !ObjectId.isValid(idValue)) {
    return jsonResponse({ success: false, message: 'A valid table id is required.' }, 400);
  }

  await ensureInitialized();
  const tablesCollection = await getCollection('tables');
  
  const result = await tablesCollection.deleteOne({ _id: new ObjectId(idValue) });

  if (result.deletedCount === 0) {
    return jsonResponse({ success: false, message: 'Table not found.' }, 404);
  }

  emitUpdate('TABLES_UPDATED');

  return jsonResponse({ success: true, message: 'Table deleted successfully.' });
}
