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
        const defaultText = submitButton.textContent;
        submitButton.textContent = 'Signing In...';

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
          submitButton.removeAttribute('disabled');
          submitButton.textContent = defaultText || 'Sign In';
        }
      });
    }
  `;

  return (
    <section className="mx-auto flex min-h-screen w-full max-w-6xl items-center px-4 py-16 sm:px-8">
      <div className="grid w-full gap-8 lg:grid-cols-[1.1fr_0.9fr] lg:gap-10">
        <article className="space-y-6 rounded-3xl border border-amber-200/60 bg-white/75 p-8 shadow-2xl shadow-amber-900/10 backdrop-blur-sm sm:p-10">
          <p className="inline-flex items-center rounded-full bg-amber-100 px-4 py-1 text-xs font-bold uppercase tracking-[0.24em] text-amber-800">
            Staff Access
          </p>
          <h1 className="text-4xl font-extrabold leading-tight text-slate-900 sm:text-5xl">Admin Login</h1>
          <p className="max-w-xl text-base leading-relaxed text-slate-700 sm:text-lg">
            Sign in to manage sections, table layouts, and live reservation activity from one dashboard.
          </p>
          <ul className="space-y-3 text-sm font-medium text-slate-700">
            <li className="rounded-xl border border-amber-200/70 bg-amber-50 px-3 py-2">
              Review today and upcoming bookings quickly
            </li>
            <li className="rounded-xl border border-amber-200/70 bg-amber-50 px-3 py-2">
              Keep table availability and reservation status up to date
            </li>
          </ul>
          <a href="/" className="btn btn-secondary">
            Back to Home
          </a>
        </article>

        <article className="card p-7 sm:p-8">
          <h2 className="text-2xl font-extrabold text-slate-900">Welcome Back</h2>
          <p className="mt-2 text-sm text-slate-600">Use your admin credentials to continue.</p>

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
        </article>
      </div>

      <script dangerouslySetInnerHTML={{ __html: inlineScript }} />
    </section>
  );
}
