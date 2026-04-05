import { getSessionFromRequest } from './auth.js';

type Session = {
  id: number;
  email: string;
  exp: number;
};

function normalizeBody(input: Record<string, unknown>): Record<string, string> {
  const body: Record<string, string> = {};

  for (const [key, value] of Object.entries(input)) {
    if (value === null || value === undefined) {
      continue;
    }

    body[key] = String(value);
  }

  return body;
}

export async function parseRequestBody(request: Request): Promise<Record<string, string>> {
  const contentType = request.headers.get('content-type') ?? '';

  if (contentType.includes('application/json')) {
    try {
      const json = (await request.json()) as Record<string, unknown>;
      return normalizeBody(json);
    } catch {
      return {};
    }
  }

  if (
    contentType.includes('application/x-www-form-urlencoded') ||
    contentType.includes('multipart/form-data')
  ) {
    const formData = await request.formData();
    const body: Record<string, string> = {};

    for (const [key, value] of formData.entries()) {
      body[key] = String(value);
    }

    return body;
  }

  return {};
}

export function jsonResponse(data: unknown, status = 200, headers?: Headers): Response {
  const responseHeaders = new Headers(headers);

  if (!responseHeaders.has('Content-Type')) {
    responseHeaders.set('Content-Type', 'application/json; charset=utf-8');
  }

  return new Response(JSON.stringify(data), {
    status,
    headers: responseHeaders
  });
}

export function requireAdminSession(request: Request): Session | null {
  return getSessionFromRequest(request) as Session | null;
}

export function toPositiveInteger(value: string | undefined): number | null {
  const parsed = Number(value);

  if (!Number.isInteger(parsed) || parsed <= 0) {
    return null;
  }

  return parsed;
}
