import type { Metadata } from 'next';
import './globals.css';
import { PwaRegister } from '../components/pwa-register';

export const metadata: Metadata = {
  title: 'Otwetiri Football Tournament',
  description: 'Official tournament information and management workspace.'
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body><PwaRegister />{children}</body>
    </html>
  );
}
