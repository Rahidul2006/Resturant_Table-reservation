import AdminShell from '../../../components/AdminShell';
import { getCollection, ensureInitialized } from '../../../lib/db.js';
import { requireAdminSession } from '../../../lib/serverAuth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type SectionRow = {
  id: number;
  name: string;
  description: string | null;
  created_at: string;
};

export default async function AdminSectionsPage() {
  const session = await requireAdminSession();
  
  await ensureInitialized();
  const sectionsCollection = await getCollection('sections');
  const sectionsRaw = await sectionsCollection.find().sort({ created_at: -1, _id: -1 }).toArray();
  const sections = sectionsRaw.map((s: any) => ({
    ...s,
    id: s._id.toString()
  })) as SectionRow[];

  const inlineScript = `
    const createForm = document.getElementById('section-create-form');

    async function callSectionsApi(method, payload) {
      const response = await fetch('/api/sections', {
        method,
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(payload)
      });

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.message || 'Section request failed.');
      }

      return result;
    }

    if (createForm) {
      createForm.addEventListener('submit', async (event) => {
        event.preventDefault();

        const payload = Object.fromEntries(new FormData(createForm).entries());

        try {
          await callSectionsApi('POST', payload);
          window.location.reload();
        } catch (error) {
          window.alert(error instanceof Error ? error.message : 'Failed to create section.');
        }
      });
    }

    document.querySelectorAll('[data-section-id]').forEach((row) => {
      const id = row.getAttribute('data-section-id');
      const nameInput = row.querySelector('.section-name');
      const descriptionInput = row.querySelector('.section-description');
      const saveButton = row.querySelector('.save-section');
      const deleteButton = row.querySelector('.delete-section');

      if (!id || !nameInput || !descriptionInput || !saveButton || !deleteButton) {
        return;
      }

      saveButton.addEventListener('click', async () => {
        try {
          await callSectionsApi('PUT', {
            id,
            name: nameInput.value,
            description: descriptionInput.value
          });

          window.location.reload();
        } catch (error) {
          window.alert(error instanceof Error ? error.message : 'Update failed.');
        }
      });

      deleteButton.addEventListener('click', async () => {
        if (!window.confirm('Delete this section and its tables?')) {
          return;
        }

        try {
          await callSectionsApi('DELETE', { id });
          window.location.reload();
        } catch (error) {
          window.alert(error instanceof Error ? error.message : 'Delete failed.');
        }
      });
    });
  `;

  return (
    <AdminShell title="Sections" email={session.email} pathname="/admin/sections">
      <section className="space-y-4">
        <article className="card p-5 sm:p-6">
          <h2 className="text-lg font-bold text-slate-900">Create Section</h2>
          <form id="section-create-form" className="mt-4 grid gap-3 sm:grid-cols-[1fr_1fr_auto]">
            <input className="field" name="name" required minLength={2} placeholder="Indoor" />
            <input className="field" name="description" placeholder="Main hall with AC" />
            <button className="btn btn-primary" type="submit">
              Add Section
            </button>
          </form>
        </article>

        <article className="card overflow-hidden">
          <header className="border-b border-amber-200/70 px-4 py-3">
            <h2 className="text-lg font-bold text-slate-900">All Sections</h2>
          </header>

          {sections.length === 0 ? (
            <p className="px-4 py-6 text-sm text-slate-600">No sections added yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full text-sm">
                <thead>
                  <tr className="bg-slate-50 text-left text-xs uppercase tracking-[0.14em] text-slate-500">
                    <th className="px-4 py-3">Name</th>
                    <th className="px-4 py-3">Description</th>
                    <th className="px-4 py-3">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {sections.map((section) => (
                    <tr key={section.id} className="border-t border-slate-100" data-section-id={section.id}>
                      <td className="px-4 py-3">
                        <input className="field section-name" defaultValue={section.name} minLength={2} />
                      </td>
                      <td className="px-4 py-3">
                        <input className="field section-description" defaultValue={section.description ?? ''} />
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap gap-2">
                          <button className="btn btn-soft save-section" type="button">
                            Save
                          </button>
                          <button className="btn bg-rose-600 text-white delete-section" type="button">
                            Delete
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
      </section>

      <script dangerouslySetInnerHTML={{ __html: inlineScript }} />
    </AdminShell>
  );
}
