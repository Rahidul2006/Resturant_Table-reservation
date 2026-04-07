import { getCollection, ObjectId, ensureInitialized } from '../../../lib/db.js';
import { jsonResponse, parseRequestBody, requireAdminSession } from '../../../lib/apiUtils';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

async function getSections() {
  await ensureInitialized();
  const sectionsCollection = await getCollection('sections');
  const sections = await sectionsCollection.find().sort({ created_at: -1, _id: -1 }).toArray();
  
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
    const sectionsCollection = await getCollection('sections');
    
    const doc = {
      name,
      description: description || null,
      created_at: new Date().toISOString()
    };
    
    const result = await sectionsCollection.insertOne(doc);

    const section = await sectionsCollection.findOne({ _id: result.insertedId });

    return jsonResponse({ 
      success: true, 
      section: { ...section, id: section._id.toString() } 
    }, 201);
  } catch (error) {
    if (error instanceof Error && error.message.includes('duplicate key error')) {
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
    const sectionsCollection = await getCollection('sections');
    
    const result = await sectionsCollection.updateOne(
      { _id: new ObjectId(idValue) },
      { $set: { name, description: description || null } }
    );

    if (result.matchedCount === 0) {
      return jsonResponse({ success: false, message: 'Section not found.' }, 404);
    }

    const updated = await sectionsCollection.findOne({ _id: new ObjectId(idValue) });

    return jsonResponse({ 
      success: true, 
      section: { ...updated, id: updated._id.toString() } 
    });
  } catch (error) {
    if (error instanceof Error && error.message.includes('duplicate key error')) {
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
  const sectionsCollection = await getCollection('sections');
  
  const result = await sectionsCollection.deleteOne({ _id: new ObjectId(idValue) });

  if (result.deletedCount === 0) {
    return jsonResponse({ success: false, message: 'Section not found.' }, 404);
  }

  return jsonResponse({ success: true, message: 'Section deleted successfully.' });
}
