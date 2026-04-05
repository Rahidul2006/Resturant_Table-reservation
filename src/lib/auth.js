import { createHmac, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { parse as parseCookie, serialize as serializeCookie } from 'cookie';

const SESSION_COOKIE_NAME = 'admin_session';
const SESSION_DURATION_SECONDS = 60 * 60 * 12;
const SESSION_SECRET = process.env.SESSION_SECRET ?? 'replace-this-session-secret-in-production';

function encode(value) {
  return Buffer.from(value, 'utf8').toString('base64url');
}

function decode(value) {
  return Buffer.from(value, 'base64url').toString('utf8');
}

function createSignature(encodedPayload) {
  return createHmac('sha256', SESSION_SECRET).update(encodedPayload).digest('base64url');
}

export function hashPassword(password) {
  const normalizedPassword = String(password ?? '');
  const salt = randomBytes(16).toString('hex');
  const derivedKey = scryptSync(normalizedPassword, salt, 64).toString('hex');
  return `${salt}:${derivedKey}`;
}

export function verifyPassword(password, storedHash) {
  if (typeof storedHash !== 'string' || !storedHash.includes(':')) {
    return false;
  }

  const [salt, hash] = storedHash.split(':');
  const candidate = scryptSync(String(password ?? ''), salt, 64).toString('hex');
  const hashBuffer = Buffer.from(hash, 'hex');
  const candidateBuffer = Buffer.from(candidate, 'hex');

  if (hashBuffer.length !== candidateBuffer.length) {
    return false;
  }

  return timingSafeEqual(hashBuffer, candidateBuffer);
}

export function createSessionToken(admin) {
  const payload = {
    adminId: Number(admin.id),
    email: String(admin.email),
    exp: Math.floor(Date.now() / 1000) + SESSION_DURATION_SECONDS
  };

  const encodedPayload = encode(JSON.stringify(payload));
  const signature = createSignature(encodedPayload);

  return `${encodedPayload}.${signature}`;
}

export function parseSessionToken(token) {
  if (typeof token !== 'string' || !token.includes('.')) {
    return null;
  }

  const [encodedPayload, signature] = token.split('.');
  const expectedSignature = createSignature(encodedPayload);

  const signatureBuffer = Buffer.from(signature, 'utf8');
  const expectedBuffer = Buffer.from(expectedSignature, 'utf8');

  if (
    signatureBuffer.length !== expectedBuffer.length ||
    !timingSafeEqual(signatureBuffer, expectedBuffer)
  ) {
    return null;
  }

  let payload;

  try {
    payload = JSON.parse(decode(encodedPayload));
  } catch {
    return null;
  }

  if (!payload || typeof payload.adminId !== 'number' || typeof payload.email !== 'string') {
    return null;
  }

  if (typeof payload.exp !== 'number' || payload.exp < Math.floor(Date.now() / 1000)) {
    return null;
  }

  return {
    id: payload.adminId,
    email: payload.email,
    exp: payload.exp
  };
}

export function getSessionFromRequest(request) {
  const cookieHeader = request.headers.get('cookie') ?? '';
  const cookies = parseCookie(cookieHeader);
  const token = cookies[SESSION_COOKIE_NAME];

  if (!token) {
    return null;
  }

  return parseSessionToken(token);
}

export function setSessionCookie(headers, token) {
  headers.append(
    'Set-Cookie',
    serializeCookie(SESSION_COOKIE_NAME, token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      maxAge: SESSION_DURATION_SECONDS,
      path: '/'
    })
  );
}

export function clearSessionCookie(headers) {
  headers.append(
    'Set-Cookie',
    serializeCookie(SESSION_COOKIE_NAME, '', {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      maxAge: 0,
      expires: new Date(0),
      path: '/'
    })
  );
}

export function getSessionCookieName() {
  return SESSION_COOKIE_NAME;
}
