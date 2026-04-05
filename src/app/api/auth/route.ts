import { db } from '../../../lib/db.js';
import {
  clearSessionCookie,
  createSessionToken,
  getSessionFromRequest,
  setSessionCookie,
  verifyPassword
} from '../../../lib/auth.js';
import { jsonResponse, parseRequestBody } from '../../../lib/apiUtils';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type AdminRecord = {
  id: number;
  email: string;
  password_hash: string;
};

export async function GET(request: Request): Promise<Response> {
  const session = getSessionFromRequest(request);

  return jsonResponse({
    authenticated: Boolean(session),
    admin: session ? { id: session.id, email: session.email } : null
  });
}

export async function POST(request: Request): Promise<Response> {
  const body = await parseRequestBody(request);
  const action = String(body.action ?? 'login').trim().toLowerCase();
  const headers = new Headers();

  if (action === 'logout') {
    clearSessionCookie(headers);
    return jsonResponse({ success: true, message: 'Logged out successfully.' }, 200, headers);
  }

  const email = String(body.email ?? '').trim().toLowerCase();
  const password = String(body.password ?? '');

  if (!email || !password) {
    return jsonResponse(
      {
        success: false,
        message: 'Email and password are required.'
      },
      400
    );
  }

  const admin = db
    .prepare('SELECT id, email, password_hash FROM admins WHERE email = ?')
    .get(email) as AdminRecord | undefined;

  if (!admin || !verifyPassword(password, admin.password_hash)) {
    return jsonResponse(
      {
        success: false,
        message: 'Invalid email or password.'
      },
      401
    );
  }

  const sessionToken = createSessionToken({ id: admin.id, email: admin.email });
  setSessionCookie(headers, sessionToken);

  return jsonResponse(
    {
      success: true,
      message: 'Login successful.',
      admin: {
        id: admin.id,
        email: admin.email
      }
    },
    200,
    headers
  );
}
