import './globals.css';

export const metadata = {
  title: 'Dorja',
  description: 'Groceries and evening food delivered fast.',
};

export const viewport = { width: 'device-width', initialScale: 1 };

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
