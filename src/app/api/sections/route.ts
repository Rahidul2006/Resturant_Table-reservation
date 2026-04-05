import { db } from '../../../lib/db.js';
import { jsonResponse, parseRequestBody, requireAdminSession, toPositiveInteger } from '../../../lib/apiUtils';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type SectionRecord = {
  id: number;
  name: string;
  description: string | null;
  created_at: string;
};

function getSections() {
  return db
    .prepare('SELECT id, name, description, created_at FROM sections ORDER BY created_at DESC, id DESC')
    .all() as SectionRecord[];
}

export async function GET(request: Request): Promise<Response> {
  if (!requireAdminSession(request)) {
    return jsonResponse({ success: false, message: 'Unauthorized.' }, 401);
  }

  return jsonResponse({ success: true, sections: getSections() });
}

export async function POST(request: Request): Promise<Response> {
  if (!requireAdminSession(request)) {
    return jsonResponse({ success: false, message: 'Unauthorized.' }, 401);
  }

  const body = await parseRequestBody(request);
  const name = String(body.name ?? '').trim();
  const description = String(body.description ?? '').trim();

  if (name.length < 2) {
    return jsonResponse({ success: false, message: 'Section name must be at least 2 characters.' }, 400);
  }

  try {
    const result = db
      .prepare('INSERT INTO sections (name, description) VALUES (?, ?)')
      .run(name, description || null);

    const section = db
      .prepare('SELECT id, name, description, created_at FROM sections WHERE id = ?')
      .get(result.lastInsertRowid) as SectionRecord;

    return jsonResponse({ success: true, section }, 201);
  } catch (error) {
    if (error instanceof Error && error.message.includes('UNIQUE')) {
      return jsonResponse({ success: false, message: 'Section name already exists.' }, 409);
    }

    return jsonResponse({ success: false, message: 'Failed to create section.' }, 500);
  }
}

export async function PUT(request: Request): Promise<Response> {
  if (!requireAdminSession(request)) {
    return jsonResponse({ success: false, message: 'Unauthorized.' }, 401);
  }

  const body = await parseRequestBody(request);
  const id = toPositiveInteger(body.id);
  const name = String(body.name ?? '').trim();
  const description = String(body.description ?? '').trim();

  if (!id) {
    return jsonResponse({ success: false, message: 'A valid section id is required.' }, 400);
  }

  if (name.length < 2) {
    return jsonResponse({ success: false, message: 'Section name must be at least 2 characters.' }, 400);
  }

  try {
    const result = db
      .prepare('UPDATE sections SET name = ?, description = ? WHERE id = ?')
      .run(name, description || null, id);

    if (result.changes === 0) {
      return jsonResponse({ success: false, message: 'Section not found.' }, 404);
    }

    const updated = db
      .prepare('SELECT id, name, description, created_at FROM sections WHERE id = ?')
      .get(id) as SectionRecord;

    return jsonResponse({ success: true, section: updated });
  } catch (error) {
    if (error instanceof Error && error.message.includes('UNIQUE')) {
      return jsonResponse({ success: false, message: 'Section name already exists.' }, 409);
    }

    return jsonResponse({ success: false, message: 'Failed to update section.' }, 500);
  }
}

export async function DELETE(request: Request): Promise<Response> {
  if (!requireAdminSession(request)) {
    return jsonResponse({ success: false, message: 'Unauthorized.' }, 401);
  }

  const body = await parseRequestBody(request);
  const id = toPositiveInteger(body.id);

  if (!id) {
    return jsonResponse({ success: false, message: 'A valid section id is required.' }, 400);
  }

  const result = db.prepare('DELETE FROM sections WHERE id = ?').run(id);

  if (result.changes === 0) {
    return jsonResponse({ success: false, message: 'Section not found.' }, 404);
  }

  return jsonResponse({ success: true, message: 'Section deleted successfully.' });
}
