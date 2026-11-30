import type { ReactNode } from 'react';
import './style.css';
export const metadata = { title: 'X-VTU | Vendor Platform', description: 'Your Business. Your Customers. Your Network.' };
export default function RootLayout({ children }: { children: ReactNode }) { return <html lang="en"><body>{children}</body></html>; }
