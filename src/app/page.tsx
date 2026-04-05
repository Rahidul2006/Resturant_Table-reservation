export const runtime = 'nodejs';

export default function HomePage() {
  return (
    <section className="mx-auto flex min-h-screen w-full max-w-6xl items-center px-4 py-16 sm:px-8">
      <div className="grid w-full gap-8 lg:grid-cols-[1.2fr_0.8fr] lg:gap-10">
        <div className="space-y-6 rounded-3xl border border-amber-200/60 bg-white/75 p-8 shadow-2xl shadow-amber-900/10 backdrop-blur-sm sm:p-10">
          <p className="inline-flex items-center rounded-full bg-amber-100 px-4 py-1 text-xs font-bold uppercase tracking-[0.24em] text-amber-800">
            Table Ready in Seconds
          </p>
          <h1 className="text-4xl font-extrabold leading-tight text-slate-900 sm:text-5xl">
            Restaurant Table Reservation System
          </h1>
          <p className="max-w-xl text-base leading-relaxed text-slate-700 sm:text-lg">
            Let customers request tables instantly while your staff controls sections, tables, and status updates from one admin dashboard powered by Next.js + SQLite.
          </p>
          <div className="flex flex-wrap gap-3">
            <a href="/reserve" className="btn btn-primary">
              Reserve a Table
            </a>
            <a href="/admin/login" className="btn btn-secondary">
              Admin Login
            </a>
          </div>
        </div>

        <aside className="card flex flex-col justify-between gap-4 p-6 sm:p-7">
          <div className="space-y-2">
            <h2 className="text-xl font-bold text-slate-900">What You Can Manage</h2>
            <p className="text-sm text-slate-600">Everything updates server-side through Next API routes.</p>
          </div>
          <ul className="space-y-3 text-sm font-medium text-slate-700">
            <li className="rounded-xl border border-amber-200/70 bg-amber-50 px-3 py-2">
              Section CRUD: Indoor, Outdoor, Open Roof, VIP
            </li>
            <li className="rounded-xl border border-amber-200/70 bg-amber-50 px-3 py-2">
              Table CRUD grouped by section + QR code
            </li>
            <li className="rounded-xl border border-amber-200/70 bg-amber-50 px-3 py-2">
              Smart reservation assignment with conflict check
            </li>
            <li className="rounded-xl border border-amber-200/70 bg-amber-50 px-3 py-2">
              Admin dashboard for today and upcoming reservations
            </li>
          </ul>
        </aside>
      </div>
    </section>
  );
}
