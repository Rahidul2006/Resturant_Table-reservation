import AdminShell from '../../../components/AdminShell';
import { getCollection, ensureInitialized } from '../../../lib/db.js';
import { requireAdminSession } from '../../../lib/serverAuth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type SectionRow = {
  id: number;
  name: string;
  description: string | null;
};

type TableRow = {
  id: number;
  table_number: string;
  capacity: number;
  section_id: number;
  layout_row: number;
  layout_col: number;
  status: 'active' | 'inactive';
  created_at: string;
  section_name: string;
};

type GroupedSection = SectionRow & {
  tables: TableRow[];
  gridColumns: number;
};

export default async function AdminTablesPage() {
  const session = await requireAdminSession();

  await ensureInitialized();
  const sectionsCollection = await getCollection('sections');
  const sectionsRaw = await sectionsCollection.find().sort({ name: 1 }).toArray();
  const sections = sectionsRaw.map((s: any) => ({
    ...s,
    id: s._id.toString(),
  })) as SectionRow[];

  const tablesCollection = await getCollection('tables');
  const tablesRaw = await tablesCollection.find().toArray();
  const tables = tablesRaw.map((t: any) => {
    const section = sections.find(s => s.id === (t.section_id ? t.section_id.toString() : ''));
    return {
      ...t,
      id: t._id.toString(),
      section_id: t.section_id ? t.section_id.toString() : null,
      section_name: section ? section.name : 'Unknown'
    };
  }).sort((a: any, b: any) => {
    if (a.section_name !== b.section_name) return a.section_name.localeCompare(b.section_name);
    if (a.layout_row !== b.layout_row) return a.layout_row - b.layout_row;
    if (a.layout_col !== b.layout_col) return a.layout_col - b.layout_col;
    return a.table_number.localeCompare(b.table_number);
  }) as TableRow[];

  const groupedSections = sections.map((section) => {
    const sectionTables = tables.filter((table) => table.section_id === section.id);
    const maxColumn = sectionTables.reduce((max, table) => Math.max(max, Number(table.layout_col ?? 0)), 5);

    return {
      ...section,
      tables: sectionTables,
      gridColumns: Math.max(maxColumn + 1, 6)
    } satisfies GroupedSection;
  });

  const inlineScript = `
    const createForm = document.getElementById('table-create-form');
    const blockForm = document.getElementById('table-block-form');
    const editorForm = document.getElementById('table-editor-form');
    const editorEmpty = document.getElementById('table-editor-empty');
    const deleteButton = document.getElementById('table-delete-button');
    const selectedLabel = document.getElementById('selected-seat-label');
    const seatButtons = Array.from(document.querySelectorAll('[data-seat-id]'));

    async function callTablesApi(method, payload) {
      const response = await fetch('/api/tables', {
        method,
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(payload)
      });

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.message || 'Tables request failed.');
      }

      return result;
    }

    function getEditorInput(name) {
      if (!editorForm) {
        return null;
      }

      return editorForm.querySelector('[name="' + name + '"]');
    }

    function setEditorValues(values) {
      const idInput = getEditorInput('id');
      const tableNumberInput = getEditorInput('table_number');
      const capacityInput = getEditorInput('capacity');
      const sectionInput = getEditorInput('section_id');
      const rowInput = getEditorInput('layout_row');
      const colInput = getEditorInput('layout_col');
      const statusInput = getEditorInput('status');

      if (!idInput || !tableNumberInput || !capacityInput || !sectionInput || !rowInput || !colInput || !statusInput) {
        return;
      }

      idInput.value = String(values.id || '');
      tableNumberInput.value = String(values.table_number || '');
      capacityInput.value = String(values.capacity || 1);
      sectionInput.value = String(values.section_id || '');
      rowInput.value = String(values.layout_row || 0);
      colInput.value = String(values.layout_col || 0);
      statusInput.value = String(values.status || 'active');
    }

    function resetSeatClasses() {
      seatButtons.forEach((button) => {
        button.classList.remove('seat-chip-selected');

        if (button.dataset.status === 'inactive') {
          button.classList.remove('seat-chip-available');
          button.classList.add('seat-chip-sold');
        } else {
          button.classList.remove('seat-chip-sold');
          button.classList.add('seat-chip-available');
        }
      });
    }

    function selectSeat(button) {
      resetSeatClasses();
      button.classList.remove('seat-chip-available', 'seat-chip-sold');
      button.classList.add('seat-chip-selected');

      setEditorValues({
        id: button.dataset.seatId,
        table_number: button.dataset.tableNumber,
        capacity: button.dataset.capacity,
        section_id: button.dataset.sectionId,
        layout_row: button.dataset.layoutRow,
        layout_col: button.dataset.layoutCol,
        status: button.dataset.status
      });

      if (selectedLabel) {
        selectedLabel.textContent = 'Selected: Table ' + String(button.dataset.tableNumber || '-') + ' in ' + String(button.dataset.sectionName || 'section');
      }

      if (editorForm) {
        editorForm.classList.remove('hidden');
      }

      if (editorEmpty) {
        editorEmpty.classList.add('hidden');
      }
    }

    seatButtons.forEach((button) => {
      button.addEventListener('click', () => {
        selectSeat(button);
      });
    });

    if (createForm) {
      createForm.addEventListener('submit', async (event) => {
        event.preventDefault();

        const payload = Object.fromEntries(new FormData(createForm).entries());

        try {
          await callTablesApi('POST', payload);
          window.location.reload();
        } catch (error) {
          window.alert(error instanceof Error ? error.message : 'Create failed.');
        }
      });
    }

    if (blockForm) {
      blockForm.addEventListener('submit', async (event) => {
        event.preventDefault();

        const data = Object.fromEntries(new FormData(blockForm).entries());
        const sectionId = String(data.section_id || '').trim();
        const rows = Number(data.rows);
        const cols = Number(data.cols);
        const startRow = Number(data.start_row);
        const startCol = Number(data.start_col);
        const startNumber = Number(data.start_number);
        const padding = Math.max(1, Number(data.padding) || 2);
        const capacity = Number(data.capacity);
        const status = String(data.status || 'active');
        const prefix = String(data.prefix || '').trim();
        const descending = String(data.descending || '') === 'on';

        if (!sectionId) {
          window.alert('Please select a valid section for block generation.');
          return;
        }

        if (!Number.isInteger(rows) || !Number.isInteger(cols) || rows < 1 || cols < 1) {
          window.alert('Rows and columns must be positive integers.');
          return;
        }

        if (!Number.isInteger(startRow) || !Number.isInteger(startCol) || startRow < 0 || startCol < 0) {
          window.alert('Start row and start column must be 0 or greater.');
          return;
        }

        if (!Number.isInteger(startNumber)) {
          window.alert('Start number must be an integer.');
          return;
        }

        if (!Number.isInteger(capacity) || capacity < 1) {
          window.alert('Capacity must be at least 1.');
          return;
        }

        const seatCount = rows * cols;

        if (descending && startNumber - (seatCount - 1) < 0) {
          window.alert('Descending numbering would produce negative table numbers. Increase start number.');
          return;
        }

        try {
          let generated = 0;

          for (let row = 0; row < rows; row += 1) {
            for (let col = 0; col < cols; col += 1) {
              const step = row * cols + col;
              const numericPart = descending ? startNumber - step : startNumber + step;
              const tableNumber = prefix + String(numericPart).padStart(padding, '0');

              await callTablesApi('POST', {
                table_number: tableNumber,
                capacity,
                section_id: sectionId,
                layout_row: startRow + row,
                layout_col: startCol + col,
                status
              });

              generated += 1;
            }
          }

          window.location.reload();
        } catch (error) {
          window.alert(error instanceof Error ? error.message : 'Failed to generate table block.');
        }
      });
    }

    if (editorForm) {
      editorForm.addEventListener('submit', async (event) => {
        event.preventDefault();

        const payload = Object.fromEntries(new FormData(editorForm).entries());

        try {
          await callTablesApi('PUT', payload);
          window.location.reload();
        } catch (error) {
          window.alert(error instanceof Error ? error.message : 'Update failed.');
        }
      });
    }

    if (deleteButton) {
      deleteButton.addEventListener('click', async () => {
        const idInput = getEditorInput('id');

        if (!idInput || !idInput.value) {
          window.alert('Select a table first.');
          return;
        }

        if (!window.confirm('Delete this table and related reservations?')) {
          return;
        }

        try {
          await callTablesApi('DELETE', { id: idInput.value });
          window.location.reload();
        } catch (error) {
          window.alert(error instanceof Error ? error.message : 'Delete failed.');
        }
      });
    }

    try {
      const socket = io();
      socket.on('system_update', (data) => {
        if (!editorForm || editorForm.classList.contains('hidden')) {
           window.location.reload();
        }
      });
    } catch(e) {}
  `;

  return (
    <AdminShell title="Tables" email={session.email} pathname="/admin/tables">
      <section className="space-y-4">
        <article className="card p-5 sm:p-6">
          <h2 className="text-lg font-bold text-slate-900">Seat Layout Builder</h2>
          <p className="mt-1 text-sm text-slate-600">
            Create single tables or generate full seat blocks with row/column coordinates.
          </p>

          {sections.length === 0 ? (
            <p className="mt-3 rounded-xl bg-amber-100 px-3 py-2 text-sm font-semibold text-amber-900">
              Create a section first before adding tables.
            </p>
          ) : (
            <div className="mt-4 grid gap-4 lg:grid-cols-2">
              <form id="table-create-form" className="rounded-2xl border border-slate-200 bg-white p-4">
                <h3 className="text-sm font-bold uppercase tracking-[0.14em] text-slate-500">Add Single Table</h3>
                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  <label className="space-y-1 sm:col-span-2">
                    <span className="text-xs font-semibold uppercase tracking-widest text-slate-500">Table Number</span>
                    <input className="field" name="table_number" required placeholder="01" />
                  </label>
                  <label className="space-y-1">
                    <span className="text-xs font-semibold uppercase tracking-widest text-slate-500">Capacity</span>
                    <input className="field" type="number" min={1} name="capacity" required defaultValue={4} />
                  </label>
                  <label className="space-y-1">
                    <span className="text-xs font-semibold uppercase tracking-widest text-slate-500">Section</span>
                    <select className="field" name="section_id" required defaultValue={String(sections[0]?.id ?? '')}>
                      {sections.map((section) => (
                        <option key={section.id} value={section.id}>
                          {section.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="space-y-1">
                    <span className="text-xs font-semibold uppercase tracking-widest text-slate-500">Layout Row</span>
                    <input className="field" type="number" min={0} name="layout_row" required defaultValue={0} />
                  </label>
                  <label className="space-y-1">
                    <span className="text-xs font-semibold uppercase tracking-widest text-slate-500">Layout Column</span>
                    <input className="field" type="number" min={0} name="layout_col" required defaultValue={0} />
                  </label>
                  <label className="space-y-1 sm:col-span-2">
                    <span className="text-xs font-semibold uppercase tracking-widest text-slate-500">Status</span>
                    <select className="field" name="status" required defaultValue="active">
                      <option value="active">Active</option>
                      <option value="inactive">Inactive</option>
                    </select>
                  </label>
                </div>
                <button className="btn btn-primary mt-4 w-full" type="submit">
                  Add Table
                </button>
              </form>

              <form id="table-block-form" className="rounded-2xl border border-slate-200 bg-white p-4">
                <h3 className="text-sm font-bold uppercase tracking-[0.14em] text-slate-500">Generate Table Block</h3>
                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  <label className="space-y-1 sm:col-span-2">
                    <span className="text-xs font-semibold uppercase tracking-widest text-slate-500">Section</span>
                    <select className="field" name="section_id" required defaultValue={String(sections[0]?.id ?? '')}>
                      {sections.map((section) => (
                        <option key={section.id} value={section.id}>
                          {section.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="space-y-1">
                    <span className="text-xs font-semibold uppercase tracking-widest text-slate-500">Prefix</span>
                    <input className="field" name="prefix" placeholder="A-" />
                  </label>
                  <label className="space-y-1">
                    <span className="text-xs font-semibold uppercase tracking-widest text-slate-500">Start Number</span>
                    <input className="field" type="number" name="start_number" required defaultValue={1} />
                  </label>
                  <label className="space-y-1">
                    <span className="text-xs font-semibold uppercase tracking-widest text-slate-500">Rows</span>
                    <input className="field" type="number" min={1} name="rows" required defaultValue={3} />
                  </label>
                  <label className="space-y-1">
                    <span className="text-xs font-semibold uppercase tracking-widest text-slate-500">Columns</span>
                    <input className="field" type="number" min={1} name="cols" required defaultValue={4} />
                  </label>
                  <label className="space-y-1">
                    <span className="text-xs font-semibold uppercase tracking-widest text-slate-500">Start Row</span>
                    <input className="field" type="number" min={0} name="start_row" required defaultValue={0} />
                  </label>
                  <label className="space-y-1">
                    <span className="text-xs font-semibold uppercase tracking-widest text-slate-500">Start Column</span>
                    <input className="field" type="number" min={0} name="start_col" required defaultValue={0} />
                  </label>
                  <label className="space-y-1">
                    <span className="text-xs font-semibold uppercase tracking-widest text-slate-500">Zero Padding</span>
                    <input className="field" type="number" min={1} max={4} name="padding" required defaultValue={2} />
                  </label>
                  <label className="space-y-1">
                    <span className="text-xs font-semibold uppercase tracking-widest text-slate-500">Capacity</span>
                    <input className="field" type="number" min={1} name="capacity" required defaultValue={4} />
                  </label>
                  <label className="space-y-1">
                    <span className="text-xs font-semibold uppercase tracking-widest text-slate-500">Status</span>
                    <select className="field" name="status" defaultValue="active">
                      <option value="active">Active</option>
                      <option value="inactive">Inactive</option>
                    </select>
                  </label>
                  <label className="flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-700">
                    <input type="checkbox" name="descending" />
                    Descending numbering
                  </label>
                </div>
                <button className="btn btn-secondary mt-4 w-full" type="submit">
                  Generate Block
                </button>
              </form>
            </div>
          )}

        </article>

        <article className="card p-5 sm:p-6">
          <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
            <div>
              <h2 className="text-xl font-bold text-slate-900">Interactive Seat Map</h2>
              <p className="text-sm text-slate-600">Click any seat to edit table details.</p>
            </div>
            <div className="seat-legend">
              <span className="seat-legend-item">
                <i className="seat-dot seat-dot-available" /> Active
              </span>
              <span className="seat-legend-item">
                <i className="seat-dot seat-dot-selected" /> Selected
              </span>
              <span className="seat-legend-item">
                <i className="seat-dot seat-dot-sold" /> Inactive
              </span>
            </div>
          </header>

          <div className="mt-4 space-y-6">
            {groupedSections.map((section) => (
              <section key={section.id} className="space-y-3" id={`section-${section.id}`}>
                <div className="flex items-center justify-between gap-3 border-b border-slate-200 pb-2">
                  <div>
                    <h3 className="text-sm font-extrabold uppercase tracking-[0.16em] text-slate-700">{section.name}</h3>
                    <p className="text-xs text-slate-500">{section.description || 'No description provided.'}</p>
                  </div>
                  <span className="badge badge-pending">{section.tables.length} seats</span>
                </div>

                {section.tables.length === 0 ? (
                  <p className="text-sm text-slate-600">No tables in this section yet.</p>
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
                          className={[
                            'seat-chip',
                            table.status === 'inactive' ? 'seat-chip-sold' : 'seat-chip-available'
                          ].join(' ')}
                          style={{
                            gridRowStart: Number(table.layout_row) + 1,
                            gridColumnStart: Number(table.layout_col) + 1
                          }}
                          data-seat-id={table.id}
                          data-table-number={table.table_number}
                          data-capacity={table.capacity}
                          data-section-id={table.section_id}
                          data-section-name={section.name}
                          data-layout-row={table.layout_row}
                          data-layout-col={table.layout_col}
                          data-status={table.status}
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
        </article>

        <article id="table-editor-empty" className="card p-5 text-sm text-slate-600">
          Click a seat in the map to edit, move, or delete it.
        </article>

        <form id="table-editor-form" className="card hidden p-5 sm:p-6">
          <header>
            <h2 className="text-lg font-bold text-slate-900">Edit Selected Table</h2>
            <p id="selected-seat-label" className="mt-1 text-sm font-semibold text-slate-600" />
          </header>

          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <label className="space-y-1">
              <span className="text-xs font-semibold uppercase tracking-widest text-slate-500">Table ID</span>
              <input className="field bg-slate-100" name="id" readOnly />
            </label>
            <label className="space-y-1">
              <span className="text-xs font-semibold uppercase tracking-widest text-slate-500">Table Number</span>
              <input className="field" name="table_number" required />
            </label>
            <label className="space-y-1">
              <span className="text-xs font-semibold uppercase tracking-widest text-slate-500">Capacity</span>
              <input className="field" type="number" min={1} name="capacity" required />
            </label>
            <label className="space-y-1">
              <span className="text-xs font-semibold uppercase tracking-widest text-slate-500">Section</span>
              <select className="field" name="section_id" required defaultValue={String(sections[0]?.id ?? '')}>
                {sections.map((sectionOption) => (
                  <option key={sectionOption.id} value={sectionOption.id}>
                    {sectionOption.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-xs font-semibold uppercase tracking-widest text-slate-500">Layout Row</span>
              <input className="field" type="number" min={0} name="layout_row" required />
            </label>
            <label className="space-y-1">
              <span className="text-xs font-semibold uppercase tracking-widest text-slate-500">Layout Column</span>
              <input className="field" type="number" min={0} name="layout_col" required />
            </label>
            <label className="space-y-1 sm:col-span-2 lg:col-span-3">
              <span className="text-xs font-semibold uppercase tracking-widest text-slate-500">Status</span>
              <select className="field" name="status" required defaultValue="active">
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </select>
            </label>
          </div>

          <div className="mt-4 flex flex-wrap gap-2">
            <button className="btn btn-primary" type="submit">
              Save Changes
            </button>
            <button id="table-delete-button" className="btn bg-rose-600 text-white" type="button">
              Delete Table
            </button>
          </div>
        </form>
      </section>

      <script src="https://cdn.socket.io/4.7.5/socket.io.min.js"></script>
      <script dangerouslySetInnerHTML={{ __html: inlineScript }} />
    </AdminShell>
  );
}
