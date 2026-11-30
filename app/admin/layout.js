import AdminShell from '../../components/admin/AdminShell';

export const metadata = { title: 'Dorja Admin', robots: { index: false, follow: false } };

export default function AdminLayout({ children }) {
  return <AdminShell>{children}</AdminShell>;
}
