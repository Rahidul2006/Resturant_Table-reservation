import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { getSessionCookieName, parseSessionToken } from './auth.js';

type AdminSession = {
  id: number;
  email: string;
  exp: number;
};

export async function getServerSession(): Promise<AdminSession | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(getSessionCookieName())?.value;

  if (!token) {
    return null;
  }

  return parseSessionToken(token) as AdminSession | null;
}

export async function requireAdminSession(): Promise<AdminSession> {
  const session = await getServerSession();

  if (!session) {
    redirect('/admin/login');
  }

  return session;
}

export async function redirectIfAuthenticated(): Promise<void> {
  const session = await getServerSession();

  if (session) {
    redirect('/admin/dashboard');
  }
}
