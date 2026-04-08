import AdminShell from '../../../components/AdminShell';
import { getDashboardStats, listReservations } from '../../../lib/reservationService.js';
import { requireAdminSession } from '../../../lib/serverAuth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type ReservationRow = {
  id: number;
  customer_name: string;
  reservation_date: string;
  reservation_time: string;
  table_number: string;
  section_name: string;
  status: 'pending' | 'confirmed' | 'cancelled';
};

export default async function AdminDashboardPage() {
  const session = await requireAdminSession();
  const stats = await getDashboardStats();
  const todayReservations = (await listReservations('today')) as unknown as ReservationRow[];
  const upcomingReservations = ((await listReservations('upcoming')) as unknown as ReservationRow[]).slice(0, 8);

  return (
    <AdminShell title="Dashboard" email={session.email} pathname="/admin/dashboard">
      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <article className="card p-4">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-slate-500">Sections</p>
          <p className="mt-2 text-3xl font-extrabold text-slate-900">{stats.sections}</p>
        </article>
        <article className="card p-4">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-slate-500">Tables</p>
          <p className="mt-2 text-3xl font-extrabold text-slate-900">{stats.tables}</p>
        </article>
        <article className="card p-4">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-slate-500">Today</p>
          <p className="mt-2 text-3xl font-extrabold text-slate-900">{stats.todayReservations}</p>
        </article>
        <article className="card p-4">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-slate-500">Upcoming</p>
          <p className="mt-2 text-3xl font-extrabold text-slate-900">{stats.upcomingReservations}</p>
        </article>
        <article className="card p-4">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-slate-500">Pending</p>
          <p className="mt-2 text-3xl font-extrabold text-amber-700">{stats.pendingReservations}</p>
        </article>
      </section>

      <section className="grid gap-4 lg:grid-cols-2">
        <article className="card overflow-hidden">
          <header className="border-b border-amber-200/70 px-4 py-3">
            <h2 className="text-lg font-bold text-slate-900">Today&apos;s Reservations</h2>
          </header>

          {todayReservations.length === 0 ? (
            <p className="px-4 py-6 text-sm text-slate-600">No reservations for today yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full text-sm">
                <thead>
                  <tr className="bg-slate-50 text-left text-xs uppercase tracking-[0.14em] text-slate-500">
                    <th className="px-4 py-3">Guest</th>
                    <th className="px-4 py-3">Time</th>
                    <th className="px-4 py-3">Table</th>
                    <th className="px-4 py-3">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {todayReservations.map((reservation) => (
                    <tr key={reservation.id} className="border-t border-slate-100">
                      <td className="px-4 py-3 font-semibold text-slate-800">{reservation.customer_name}</td>
                      <td className="px-4 py-3 text-slate-700">{reservation.reservation_time}</td>
                      <td className="px-4 py-3 text-slate-700">
                        #{reservation.table_number} ({reservation.section_name})
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={[
                            'badge',
                            reservation.status === 'confirmed'
                              ? 'badge-confirmed'
                              : reservation.status === 'cancelled'
                                ? 'badge-cancelled'
                                : 'badge-pending'
                          ].join(' ')}
                        >
                          {reservation.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </article>

        <article className="card p-4">
          <h2 className="text-lg font-bold text-slate-900">Next Upcoming Reservations</h2>
          {upcomingReservations.length === 0 ? (
            <p className="mt-3 text-sm text-slate-600">No future reservations yet.</p>
          ) : (
            <ul className="mt-4 space-y-2 text-sm text-slate-700">
              {upcomingReservations.map((reservation) => (
                <li key={reservation.id} className="rounded-xl border border-slate-200 px-3 py-2">
                  <div className="font-semibold text-slate-900">{reservation.customer_name}</div>
                  <div>
                    {reservation.reservation_date} at {reservation.reservation_time} • Table #{reservation.table_number}
                  </div>
                </li>
              ))}
            </ul>
          )}

          <div className="mt-6 flex flex-wrap gap-2">
            <a href="/admin/sections" className="btn btn-soft text-sm">
              Manage Sections
            </a>
            <a href="/admin/tables" className="btn btn-soft text-sm">
              Manage Tables
            </a>
            <a href="/admin/reservations" className="btn btn-primary text-sm">
              Manage Reservations
            </a>
          </div>
        </article>
        <script src="https://cdn.socket.io/4.7.5/socket.io.min.js"></script>
        <script dangerouslySetInnerHTML={{ __html: `
          try {
             var socket = io();
             socket.on('system_update', function() {
                window.location.reload();
             });
          } catch(e) {}
        ` }} />
      </section>
    </AdminShell>
  );
}
