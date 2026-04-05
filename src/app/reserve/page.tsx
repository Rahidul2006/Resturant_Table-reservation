import { db } from '../../lib/db.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type SectionRow = {
  id: number;
  name: string;
  description: string | null;
};

type TableSeatRow = {
  id: number;
  table_number: string;
  capacity: number;
  section_id: number;
  layout_row: number;
  layout_col: number;
  section_name: string;
};

type GroupedSectionMap = SectionRow & {
  tables: TableSeatRow[];
  gridColumns: number;
};

export default function ReservePage() {
  const sections = db
    .prepare('SELECT id, name, description FROM sections ORDER BY name ASC')
    .all() as SectionRow[];

  const activeTables = db
    .prepare(
      `
      SELECT t.id, t.table_number, t.capacity, t.section_id, t.layout_row, t.layout_col, s.name AS section_name
      FROM tables t
      INNER JOIN sections s ON s.id = t.section_id
      WHERE t.status = 'active'
      ORDER BY s.name ASC, t.layout_row ASC, t.layout_col ASC, t.table_number ASC
    `
    )
    .all() as TableSeatRow[];

  const groupedSections = sections.map((section) => {
    const sectionTables = activeTables.filter((table) => table.section_id === section.id);
    const maxColumn = sectionTables.reduce((max, table) => Math.max(max, Number(table.layout_col ?? 0)), 5);

    return {
      ...section,
      tables: sectionTables,
      gridColumns: Math.max(maxColumn + 1, 6)
    } satisfies GroupedSectionMap;
  });

  const hasSeatData = groupedSections.some((section) => section.tables.length > 0);
  const minDate = new Date().toISOString().slice(0, 10);
  const razorpayKeyId = process.env.RAZORPAY_KEY_ID ?? '';

  const inlineScript = `
    const razorpayKeyId = ${JSON.stringify(razorpayKeyId)};
    const form = document.getElementById('reservation-form');
    const submitButton = document.getElementById('reservation-submit');
    const selectedTableInput = document.getElementById('selected-table-id');
    const selectedTableLabel = document.getElementById('selected-table-label');
    const sectionPanels = Array.from(document.querySelectorAll('[data-section-panel]'));
    const seatButtons = Array.from(document.querySelectorAll('[data-seat-id]'));

    let selectedSeatButton = null;
    let latestAvailabilityToken = 0;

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
            throw new Error('Server returned an HTML page instead of API JSON. Please run this app using npm run dev or npm start.');
          }

          throw new Error(fallbackMessage);
        }
      }

      if (!response.ok) {
        throw new Error((data && data.message) || fallbackMessage);
      }

      return data || {};
    }

    function updateSeatVisual(button, status) {
      button.classList.remove('seat-chip-available', 'seat-chip-sold', 'seat-chip-selected');

      if (status === 'selected') {
        button.classList.add('seat-chip-selected');
        return;
      }

      if (status === 'available') {
        button.classList.add('seat-chip-available');
        return;
      }

      button.classList.add('seat-chip-sold');
    }

    function clearSelectedSeat(message) {
      if (selectedSeatButton) {
        const wasAvailable = selectedSeatButton.dataset.available === '1';
        updateSeatVisual(selectedSeatButton, wasAvailable ? 'available' : 'sold');
      }

      selectedSeatButton = null;

      if (selectedTableInput) {
        selectedTableInput.value = '';
      }

      if (selectedTableLabel) {
        selectedTableLabel.textContent = message || 'No table selected yet.';
      }
    }

    function selectSeat(button) {
      if (button.dataset.available !== '1') {
        return;
      }

      if (selectedSeatButton && selectedSeatButton !== button) {
        updateSeatVisual(selectedSeatButton, 'available');
      }

      selectedSeatButton = button;
      updateSeatVisual(button, 'selected');

      if (selectedTableInput) {
        selectedTableInput.value = String(button.dataset.seatId || '');
      }

      if (selectedTableLabel) {
        selectedTableLabel.textContent =
          'Selected Table ' +
          String(button.dataset.tableNumber || '-') +
          ' • ' +
          String(button.dataset.capacity || '?') +
          ' seats • ' +
          String(button.dataset.sectionName || 'Section');
      }
    }

    function applySectionVisibility() {
      if (!form) {
        return;
      }

      const sectionValue = String(new FormData(form).get('section_id') || '');

      sectionPanels.forEach((panel) => {
        const panelSectionId = panel.getAttribute('data-section-panel');

        if (!sectionValue || panelSectionId === sectionValue) {
          panel.classList.remove('hidden');
        } else {
          panel.classList.add('hidden');
        }
      });

      if (selectedSeatButton && sectionValue && selectedSeatButton.dataset.sectionId !== sectionValue) {
        clearSelectedSeat('No table selected yet.');
      }
    }

    async function refreshSeatAvailability() {
      if (!form) {
        return;
      }

      const formData = new FormData(form);
      const reservationDate = String(formData.get('reservation_date') || '').trim();
      const reservationTime = String(formData.get('reservation_time') || '').trim();
      const guests = String(formData.get('guests') || '').trim();
      const sectionId = String(formData.get('section_id') || '').trim();

      if (!reservationDate || !reservationTime) {
        clearSelectedSeat('No table selected yet.');
        seatButtons.forEach((button) => {
          button.dataset.available = '0';
          updateSeatVisual(button, 'sold');
        });
        return;
      }

      const params = new URLSearchParams();
      params.set('reservation_date', reservationDate);
      params.set('reservation_time', reservationTime);

      if (guests) {
        params.set('guests', guests);
      }

      if (sectionId) {
        params.set('section_id', sectionId);
      }

      const requestToken = ++latestAvailabilityToken;

      try {
        const response = await fetch('/api/tables/availability?' + params.toString());
        const result = await parseApiJson(response, 'Unable to load seat availability.');

        if (requestToken !== latestAvailabilityToken) {
          return;
        }

        const availabilityMap = new Map();

        for (const section of result.sections || []) {
          for (const table of section.tables || []) {
            availabilityMap.set(String(table.id), {
              isAvailable: Boolean(table.is_available),
              sectionName: String(section.name || '')
            });
          }
        }

        let availableCount = 0;

        seatButtons.forEach((button) => {
          const entry = availabilityMap.get(String(button.dataset.seatId || ''));

          if (!entry) {
            button.dataset.available = '0';
            updateSeatVisual(button, 'sold');
            return;
          }

          button.dataset.available = entry.isAvailable ? '1' : '0';

          if (entry.sectionName) {
            button.dataset.sectionName = entry.sectionName;
          }

          if (entry.isAvailable) {
            availableCount += 1;

            if (selectedSeatButton && selectedSeatButton === button) {
              updateSeatVisual(button, 'selected');
            } else {
              updateSeatVisual(button, 'available');
            }
          } else {
            if (selectedSeatButton && selectedSeatButton === button) {
              clearSelectedSeat('Previously selected table is no longer available.');
            }

            updateSeatVisual(button, 'sold');
          }
        });

        if (availableCount === 0) {
          clearSelectedSeat('No table selected yet.');
        }
      } catch {
        clearSelectedSeat('No table selected yet.');
      }
    }

    seatButtons.forEach((button) => {
      button.addEventListener('click', () => {
        selectSeat(button);
      });
    });

    if (form && submitButton) {
      ['reservation_date', 'reservation_time', 'guests', 'section_id'].forEach((fieldName) => {
        const field = form.querySelector('[name="' + fieldName + '"]');

        if (!field) {
          return;
        }

        field.addEventListener('change', async () => {
          applySectionVisibility();
          await refreshSeatAvailability();
        });
      });

      applySectionVisibility();
      refreshSeatAvailability();

      form.addEventListener('submit', async (event) => {
        event.preventDefault();

        submitButton.setAttribute('disabled', 'true');

        try {
          if (!selectedTableInput || !selectedTableInput.value) {
            throw new Error('Please select an available table from the seat map.');
          }

          const payload = Object.fromEntries(new FormData(form).entries());

          const response = await fetch('/api/reservations', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json'
            },
            body: JSON.stringify(payload)
          });

          const result = await parseApiJson(response, 'Unable to submit reservation.');

          const reservation = result.reservation;

          const orderResponse = await fetch('/api/payments/create-order', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json'
            },
            body: JSON.stringify({
              reservation_id: reservation.id
            })
          });

          const orderResult = await parseApiJson(orderResponse, 'Unable to create payment order.');

          const RazorpayCtor = window.Razorpay;

          if (!RazorpayCtor) {
            throw new Error('Razorpay checkout failed to load. Please refresh and try again.');
          }

          const checkout = new RazorpayCtor({
            key: orderResult.key_id || razorpayKeyId,
            amount: orderResult.amount,
            currency: orderResult.currency,
            name: 'Restaurant Reservation',
            description: 'Reservation Security Charge',
            order_id: orderResult.razorpay_order_id,
            prefill: {
              name: String(payload.customer_name || ''),
              email: String(payload.email || ''),
              contact: String(payload.phone || '')
            },
            handler: async (paymentResult) => {
              try {
                const verifyResponse = await fetch('/api/payments/verify', {
                  method: 'POST',
                  headers: {
                    'Content-Type': 'application/json'
                  },
                  body: JSON.stringify({
                    reservation_id: reservation.id,
                    razorpay_order_id: paymentResult.razorpay_order_id,
                    razorpay_payment_id: paymentResult.razorpay_payment_id,
                    razorpay_signature: paymentResult.razorpay_signature
                  })
                });

                await parseApiJson(verifyResponse, 'Payment verification failed.');

                window.location.href = '/reserve/confirmation?reservation_id=' + reservation.id;
              } catch (verificationError) {
                window.alert(
                  verificationError instanceof Error
                    ? verificationError.message
                    : 'Payment verification failed.'
                );
              }
            },
            theme: {
              color: '#b45309'
            }
          });

          checkout.on('payment.failed', () => {
            window.alert('Payment was not completed. Reservation remains unconfirmed.');
          });

          checkout.open();
        } catch (error) {
          window.alert(error instanceof Error ? error.message : 'Something went wrong.');
        } finally {
          submitButton.removeAttribute('disabled');
        }
      });
    }
  `;

  return (
    <section className="mx-auto w-full max-w-6xl px-4 py-10 sm:px-8 sm:py-14">
      <div className="grid gap-6 lg:grid-cols-[1.1fr_0.9fr] lg:gap-8">
        <article className="card p-6 sm:p-8">
          <h1 className="text-3xl font-extrabold text-slate-900 sm:text-4xl">Choose Your Table</h1>
          <p className="mt-2 text-sm text-slate-600 sm:text-base">
            Select your date, time, and guests first, then tap an available seat from the live map.
          </p>
          <p className="mt-2 rounded-xl bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900">
            Reservation security charge: Rs. 50 (paid via Razorpay)
          </p>

          <form id="reservation-form" className="mt-6 grid gap-4 sm:grid-cols-2">
            <label className="space-y-1 sm:col-span-2">
              <span className="text-sm font-semibold text-slate-700">Customer Name</span>
              <input className="field" name="customer_name" required minLength={2} placeholder="John Carter" />
            </label>

            <label className="space-y-1">
              <span className="text-sm font-semibold text-slate-700">Phone Number</span>
              <input className="field" name="phone" required placeholder="+8801XXXXXXXXX" />
            </label>

            <label className="space-y-1">
              <span className="text-sm font-semibold text-slate-700">Email</span>
              <input className="field" type="email" name="email" required placeholder="you@example.com" />
            </label>

            <label className="space-y-1">
              <span className="text-sm font-semibold text-slate-700">Number of Guests</span>
              <input className="field" type="number" name="guests" min={1} max={20} required defaultValue={2} />
            </label>

            <label className="space-y-1">
              <span className="text-sm font-semibold text-slate-700">Reservation Date</span>
              <input className="field" type="date" name="reservation_date" min={minDate} required />
            </label>

            <label className="space-y-1">
              <span className="text-sm font-semibold text-slate-700">Reservation Time</span>
              <input className="field" type="time" name="reservation_time" required />
            </label>

            <label className="space-y-1 sm:col-span-2">
              <span className="text-sm font-semibold text-slate-700">Preferred Section (Optional)</span>
              <select className="field" name="section_id" defaultValue="">
                <option value="">No preference</option>
                {sections.map((section) => (
                  <option key={section.id} value={section.id}>
                    {section.name}
                  </option>
                ))}
              </select>
            </label>

            <input id="selected-table-id" type="hidden" name="table_id" />

            <section className="sm:col-span-2 rounded-2xl border border-slate-200 bg-white p-4">
              <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
                <div>
                  <h2 className="text-lg font-bold text-slate-900">Live Seat Map</h2>
                  <p className="text-xs text-slate-500">Green = available, gray = sold/unavailable, dark = selected</p>
                </div>
                <div className="seat-legend">
                  <span className="seat-legend-item">
                    <i className="seat-dot seat-dot-available" /> Available
                  </span>
                  <span className="seat-legend-item">
                    <i className="seat-dot seat-dot-selected" /> Selected
                  </span>
                  <span className="seat-legend-item">
                    <i className="seat-dot seat-dot-sold" /> Sold
                  </span>
                </div>
              </header>

              {!hasSeatData ? (
                <p className="mt-4 rounded-xl bg-amber-100 px-3 py-2 text-sm font-semibold text-amber-900">
                  No active tables are configured yet. Ask the admin to create seat layouts first.
                </p>
              ) : (
                <>
                  <div className="mt-4 space-y-5">
                    {groupedSections.map((section) => (
                      <section
                        key={section.id}
                        data-section-panel={section.id}
                        className={section.tables.length === 0 ? 'opacity-60' : ''}
                      >
                        <header className="mb-2 flex items-center justify-between border-b border-slate-200 pb-2">
                          <div>
                            <h3 className="text-xs font-extrabold uppercase tracking-[0.16em] text-slate-600">
                              {section.name}
                            </h3>
                            <p className="text-xs text-slate-500">{section.description || 'No section description'}</p>
                          </div>
                          <span className="badge badge-pending">{section.tables.length} seats</span>
                        </header>

                        {section.tables.length === 0 ? (
                          <p className="text-xs text-slate-500">No active seats configured.</p>
                        ) : (
                          <div className="overflow-x-auto">
                            <div
                              className="seat-grid min-w-[24rem]"
                              style={{ gridTemplateColumns: `repeat(${section.gridColumns}, minmax(2.3rem, 1fr))` }}
                            >
                              {section.tables.map((table) => (
                                <button
                                  key={table.id}
                                  type="button"
                                  className="seat-chip seat-chip-sold"
                                  style={{
                                    gridRowStart: Number(table.layout_row) + 1,
                                    gridColumnStart: Number(table.layout_col) + 1
                                  }}
                                  data-seat-id={table.id}
                                  data-table-number={table.table_number}
                                  data-capacity={table.capacity}
                                  data-section-id={table.section_id}
                                  data-section-name={table.section_name}
                                  data-available="0"
                                  title={`Table ${table.table_number} • Capacity ${table.capacity}`}
                                >
                                  {table.table_number}
                                </button>
                              ))}
                            </div>
                          </div>
                        )}
                      </section>
                    ))}
                  </div>

                  <p id="selected-table-label" className="mt-3 text-sm font-semibold text-slate-700">
                    No table selected yet.
                  </p>
                </>
              )}
            </section>

            <div className="sm:col-span-2">
              <button id="reservation-submit" className="btn btn-primary w-full sm:w-auto" type="submit">
                Submit Reservation
              </button>
            </div>
          </form>
        </article>

        <aside className="space-y-4">
          <div className="card p-5 sm:p-6">
            <h2 className="text-lg font-bold text-slate-900">Reservation Rules</h2>
            <ul className="mt-3 space-y-2 text-sm text-slate-700">
              <li>You must select one available table from the seat map.</li>
              <li>Unavailable seats are already booked or cannot fit your guest count.</li>
              <li>Time slots use a conflict window to avoid overlapping bookings.</li>
              <li>Reservations are confirmed after successful security charge payment.</li>
            </ul>
          </div>

          <div className="card p-5 sm:p-6">
            <h2 className="text-lg font-bold text-slate-900">Need Admin Access?</h2>
            <p className="mt-2 text-sm text-slate-700">
              Use the admin dashboard to manage sections, tables, and reservations.
            </p>
            <a href="/admin/login" className="btn btn-secondary mt-4">
              Go To Admin Login
            </a>
          </div>
        </aside>
      </div>

      <script src="https://checkout.razorpay.com/v1/checkout.js" />
      <script dangerouslySetInnerHTML={{ __html: inlineScript }} />
    </section>
  );
}
