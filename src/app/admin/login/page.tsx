import { redirectIfAuthenticated } from '../../../lib/serverAuth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export default async function AdminLoginPage() {
  await redirectIfAuthenticated();

  const inlineScript = `
    const form = document.getElementById('admin-login-form');
    const submitButton = document.getElementById('admin-login-submit');

    if (form && submitButton) {
      form.addEventListener('submit', async (event) => {
        event.preventDefault();

        submitButton.setAttribute('disabled', 'true');

        try {
          const payload = Object.fromEntries(new FormData(form).entries());

          const response = await fetch('/api/auth', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json'
            },
            body: JSON.stringify(payload)
          });

          const result = await response.json();

          if (!response.ok) {
            throw new Error(result.message || 'Login failed.');
          }

          window.location.href = '/admin/dashboard';
        } catch (error) {
          window.alert(error instanceof Error ? error.message : 'Unable to log in.');
        } finally {
          submitButton.removeAttribute('disabled');
        }
      });
    }
  `;

  return (
    <section className="mx-auto flex min-h-screen w-full max-w-5xl items-center px-4 py-12 sm:px-8">
      <article className="card mx-auto w-full max-w-md p-7 sm:p-8">
        <p className="inline-flex rounded-full bg-amber-100 px-3 py-1 text-xs font-bold uppercase tracking-[0.2em] text-amber-800">
          Staff Access
        </p>
        <h1 className="mt-4 text-3xl font-extrabold text-slate-900">Admin Login</h1>
        <p className="mt-2 text-sm text-slate-600">Use your email and password to access the dashboard.</p>

        <form id="admin-login-form" className="mt-6 space-y-4">
          <label className="space-y-1">
            <span className="text-sm font-semibold text-slate-700">Email</span>
            <input className="field" type="email" name="email" required defaultValue="admin@restaurant.com" />
          </label>

          <label className="space-y-1">
            <span className="text-sm font-semibold text-slate-700">Password</span>
            <input className="field" type="password" name="password" required defaultValue="admin123" />
          </label>

          <button id="admin-login-submit" className="btn btn-primary w-full" type="submit">
            Sign In
          </button>
        </form>

        <a href="/" className="mt-5 inline-flex text-sm font-semibold text-amber-700 hover:text-amber-900">
          Back to Home
        </a>
      </article>

      <script dangerouslySetInnerHTML={{ __html: inlineScript }} />
    </section>
  );
}
