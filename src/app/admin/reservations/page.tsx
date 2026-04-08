import AdminShell from '../../../components/AdminShell';
import { listReservations } from '../../../lib/reservationService.js';
import { requireAdminSession } from '../../../lib/serverAuth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type ReservationStatus = 'pending' | 'confirmed' | 'cancelled';

type ReservationRow = {
  id: number;
  customer_name: string;
  phone: string;
  email: string;
  guests: number;
  reservation_date: string;
  reservation_time: string;
  table_number: string;
  section_name: string;
  status: ReservationStatus;
};

function statusClass(status: ReservationStatus) {
  if (status === 'confirmed') {
    return 'badge badge-confirmed';
  }

  if (status === 'cancelled') {
    return 'badge badge-cancelled';
  }

  return 'badge badge-pending';
}

export default async function AdminReservationsPage() {
  const session = await requireAdminSession();
  const todayReservations = (await listReservations('today')) as unknown as ReservationRow[];
  const upcomingReservations = (await listReservations('upcoming')) as unknown as ReservationRow[];

  const inlineScript = `
    async function parseApiJson(response, fallbackMessage) {
      const rawText = await response.text();
      const contentType = String(response.headers.get('content-type') || '').toLowerCase();
      let data = null;

      if (rawText) {
        try {
          data = JSON.parse(rawText);
        } catch {
          const normalizedText = rawText.trim().toLowerCase();
          const looksLikeHtml =
            contentType.includes('text/html') ||
            normalizedText.startsWith('<!doctype') ||
            normalizedText.startsWith('<html');

          if (looksLikeHtml) {
            throw new Error('Server returned an HTML page instead of API JSON. Please restart the app server.');
          }

          throw new Error(fallbackMessage);
        }
      }

      if (!response.ok) {
        throw new Error((data && data.message) || fallbackMessage);
      }

      return data || {};
    }

    document.querySelectorAll('[data-reservation-id]').forEach((row) => {
      const reservationId = row.getAttribute('data-reservation-id');

      row.querySelectorAll('.status-action').forEach((button) => {
        button.addEventListener('click', async () => {
          const status = button.getAttribute('data-status');

          if (!reservationId || !status) {
            return;
          }

          try {
            const response = await fetch('/api/reservations', {
              method: 'PUT',
              headers: {
                'Content-Type': 'application/json'
              },
              body: JSON.stringify({
                id: reservationId,
                status
              })
            });

            await parseApiJson(response, 'Failed to update reservation.');

            window.location.reload();
          } catch (error) {
            window.alert(error instanceof Error ? error.message : 'Update failed.');
          }
        });
      });
    });
  `;

  return (
    <AdminShell title="Reservations" email={session.email} pathname="/admin/reservations">
      <section className="space-y-4">
        <article className="card overflow-hidden">
          <header className="border-b border-amber-200/70 px-4 py-3">
            <h2 className="text-lg font-bold text-slate-900">Today&apos;s Reservations</h2>
          </header>
          {todayReservations.length === 0 ? (
            <p className="px-4 py-6 text-sm text-slate-600">No reservations scheduled for today.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full text-sm">
                <thead>
                  <tr className="bg-slate-50 text-left text-xs uppercase tracking-[0.14em] text-slate-500">
                    <th className="px-4 py-3">Customer</th>
                    <th className="px-4 py-3">Contact</th>
                    <th className="px-4 py-3">Date & Time</th>
                    <th className="px-4 py-3">Guests</th>
                    <th className="px-4 py-3">Table</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {todayReservations.map((reservation) => (
                    <tr key={reservation.id} className="border-t border-slate-100" data-reservation-id={reservation.id}>
                      <td className="px-4 py-3 font-semibold text-slate-900">{reservation.customer_name}</td>
                      <td className="px-4 py-3 text-slate-700">
                        <div>{reservation.phone}</div>
                        <div className="text-xs text-slate-500">{reservation.email}</div>
                      </td>
                      <td className="px-4 py-3 text-slate-700">
                        {reservation.reservation_date} at {reservation.reservation_time}
                      </td>
                      <td className="px-4 py-3 text-slate-700">{reservation.guests}</td>
                      <td className="px-4 py-3 text-slate-700">
                        #{reservation.table_number} ({reservation.section_name})
                      </td>
                      <td className="px-4 py-3">
                        <span className={statusClass(reservation.status)}>{reservation.status}</span>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap gap-2">
                          <button
                            className="btn btn-soft status-action"
                            type="button"
                            data-status="confirmed"
                          >
                            Confirm
                          </button>
                          <button
                            className="btn bg-rose-600 text-white status-action"
                            type="button"
                            data-status="cancelled"
                            disabled={reservation.status === 'cancelled'}
                          >
                            Cancel
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </article>

        <article className="card overflow-hidden">
          <header className="border-b border-amber-200/70 px-4 py-3">
            <h2 className="text-lg font-bold text-slate-900">Upcoming Reservations</h2>
          </header>
          {upcomingReservations.length === 0 ? (
            <p className="px-4 py-6 text-sm text-slate-600">No upcoming reservations available.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full text-sm">
                <thead>
                  <tr className="bg-slate-50 text-left text-xs uppercase tracking-[0.14em] text-slate-500">
                    <th className="px-4 py-3">Customer</th>
                    <th className="px-4 py-3">Date & Time</th>
                    <th className="px-4 py-3">Guests</th>
                    <th className="px-4 py-3">Table</th>
                    <th className="px-4 py-3">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {upcomingReservations.map((reservation) => (
                    <tr key={reservation.id} className="border-t border-slate-100">
                      <td className="px-4 py-3 font-semibold text-slate-900">{reservation.customer_name}</td>
                      <td className="px-4 py-3 text-slate-700">
                        {reservation.reservation_date} at {reservation.reservation_time}
                      </td>
                      <td className="px-4 py-3 text-slate-700">{reservation.guests}</td>
                      <td className="px-4 py-3 text-slate-700">
                        #{reservation.table_number} ({reservation.section_name})
                      </td>
                      <td className="px-4 py-3">
                        <span className={statusClass(reservation.status)}>{reservation.status}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </article>
      </section>

      <script src="https://cdn.socket.io/4.7.5/socket.io.min.js"></script>
      <script dangerouslySetInnerHTML={{ __html: inlineScript + `
        try {
          var socket = io();
          socket.on('system_update', function() { window.location.reload(); });
        } catch(e) {}
      ` }} />
    </AdminShell>
  );
}
