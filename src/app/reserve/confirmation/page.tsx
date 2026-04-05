export const runtime = 'nodejs';

type ConfirmationPageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function ConfirmationPage({ searchParams }: ConfirmationPageProps) {
  const resolvedParams = await searchParams;
  const reservationIdValue = resolvedParams.reservation_id;
  const reservationId = Array.isArray(reservationIdValue) ? reservationIdValue[0] : reservationIdValue;

  return (
    <section className="mx-auto flex min-h-screen w-full max-w-4xl items-center px-4 py-12 sm:px-8">
      <article className="card w-full p-7 text-center sm:p-10">
        <p className="mx-auto mb-3 inline-flex rounded-full bg-emerald-100 px-4 py-1 text-xs font-bold uppercase tracking-[0.2em] text-emerald-800">
          Payment Received
        </p>
        <h1 className="text-3xl font-extrabold text-slate-900 sm:text-4xl">Reservation Confirmed</h1>
        <p className="mt-3 text-sm text-slate-700 sm:text-base">
          Your reservation security charge has been verified successfully.
        </p>
        {reservationId ? (
          <p className="mt-2 text-sm font-semibold text-slate-800">Reservation ID: {reservationId}</p>
        ) : null}
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <a href="/" className="btn btn-primary">
            Back to Home
          </a>
          <a href="/reserve" className="btn btn-soft">
            Make Another Reservation
          </a>
        </div>
      </article>
    </section>
  );
}
