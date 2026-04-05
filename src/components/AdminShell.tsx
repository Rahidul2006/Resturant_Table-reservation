import type { ReactNode } from 'react';

type AdminShellProps = {
  title: string;
  email: string;
  pathname: string;
  children: ReactNode;
};

const navItems = [
  { href: '/admin/dashboard', label: 'Dashboard' },
  { href: '/admin/sections', label: 'Sections' },
  { href: '/admin/tables', label: 'Tables' },
  { href: '/admin/reservations', label: 'Reservations' }
];

export default function AdminShell({ title, email, pathname, children }: AdminShellProps) {
  return (
    <section className="mx-auto min-h-screen w-full max-w-7xl px-4 py-6 sm:px-8">
      <div className="grid items-start gap-4 lg:grid-cols-[17rem_1fr] lg:gap-6">
        <aside className="card h-fit w-full p-4 lg:sticky lg:top-6 lg:max-w-xs">
          <div className="mb-6 space-y-1 border-b border-amber-200/70 pb-4">
            <p className="text-xs font-semibold uppercase tracking-[0.22em] text-amber-700">Admin</p>
            <h2 className="text-xl font-extrabold text-slate-900">Control Room</h2>
          </div>

          <nav className="space-y-2">
            {navItems.map((item) => (
              <a
                key={item.href}
                href={item.href}
                className={[
                  'block rounded-xl px-3 py-2 text-sm font-semibold transition',
                  pathname === item.href
                    ? 'bg-amber-100 text-amber-900'
                    : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
                ].join(' ')}
              >
                {item.label}
              </a>
            ))}
          </nav>

          <div className="mt-6 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs leading-relaxed text-amber-900">
            Seeded login: <strong>admin@restaurant.com</strong> / <strong>admin123</strong>
          </div>
        </aside>

        <div className="space-y-4">
          <header className="card flex flex-col justify-between gap-3 p-5 sm:flex-row sm:items-center">
            <div>
              <h1 className="text-2xl font-extrabold text-slate-900 sm:text-3xl">{title}</h1>
              <p className="text-sm text-slate-600">Signed in as {email}</p>
            </div>

            <button id="admin-logout-button" className="btn btn-soft text-sm" type="button">
              Logout
            </button>
          </header>

          {children}
        </div>
      </div>

      <script
        dangerouslySetInnerHTML={{
          __html: `
            const logoutButton = document.getElementById('admin-logout-button');
            if (logoutButton) {
              logoutButton.addEventListener('click', async () => {
                await fetch('/api/auth', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ action: 'logout' })
                });
                window.location.href = '/admin/login';
              });
            }
          `
        }}
      />
    </section>
  );
}
