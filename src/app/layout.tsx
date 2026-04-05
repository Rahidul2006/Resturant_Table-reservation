import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Restaurant Reservation System',
  description: 'Reserve tables and manage reservations in one place.'
};

export default function RootLayout({
  children
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body>
        <div className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
          <div className="absolute -left-16 top-28 h-52 w-52 rounded-full bg-amber-300/30 blur-3xl sm:h-72 sm:w-72" />
          <div className="absolute right-0 top-0 h-48 w-48 rounded-full bg-orange-300/30 blur-3xl sm:h-72 sm:w-72" />
        </div>
        <main className="relative">{children}</main>
      </body>
    </html>
  );
}
