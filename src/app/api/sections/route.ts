import { Section, ObjectId, ensureInitialized } from '../../../lib/db.js';
import { jsonResponse, parseRequestBody, requireAdminSession } from '../../../lib/apiUtils';
import { emitUpdate } from '../../../lib/socketClient.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

async function getSections() {
  await ensureInitialized();
  const sections = await Section.find().sort({ created_at: -1, _id: -1 }).lean();
  
  return sections.map((s: any) => ({
    ...s,
    id: s._id.toString()
  }));
}

export async function GET(request: Request): Promise<Response> {
  if (!requireAdminSession(request)) {
    return jsonResponse({ success: false, message: 'Unauthorized.' }, 401);
  }

  const sections = await getSections();
  return jsonResponse({ success: true, sections });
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
    await ensureInitialized();
    
    const section = await Section.create({
      name,
      description: description || null,
      created_at: new Date().toISOString()
    });

    emitUpdate('SECTIONS_UPDATED');

    return jsonResponse({ 
      success: true, 
      section: { ...section.toObject(), id: section._id.toString() } 
    }, 201);
  } catch (error: any) {
    if (error && (String(error.message).includes('duplicate key') || error.code === 11000)) {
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
  const idValue = String(body.id ?? '').trim();
  const name = String(body.name ?? '').trim();
  const description = String(body.description ?? '').trim();

  if (!idValue || !ObjectId.isValid(idValue)) {
    return jsonResponse({ success: false, message: 'A valid section id is required.' }, 400);
  }

  if (name.length < 2) {
    return jsonResponse({ success: false, message: 'Section name must be at least 2 characters.' }, 400);
  }

  try {
    await ensureInitialized();
    
    const updated = await Section.findByIdAndUpdate(
      idValue,
      { name, description: description || null },
      { new: true, lean: true }
    );

    if (!updated) {
      return jsonResponse({ success: false, message: 'Section not found.' }, 404);
    }

    emitUpdate('SECTIONS_UPDATED');

    return jsonResponse({ 
      success: true, 
      section: { ...updated, id: updated._id.toString() } 
    });
  } catch (error: any) {
    if (error && (String(error.message).includes('duplicate key') || error.code === 11000)) {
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
  const idValue = String(body.id ?? '').trim();

  if (!idValue || !ObjectId.isValid(idValue)) {
    return jsonResponse({ success: false, message: 'A valid section id is required.' }, 400);
  }

  await ensureInitialized();
  const result = await Section.findByIdAndDelete(idValue);

  if (!result) {
    return jsonResponse({ success: false, message: 'Section not found.' }, 404);
  }

  emitUpdate('SECTIONS_UPDATED');

  return jsonResponse({ success: true, message: 'Section deleted successfully.' });
}
