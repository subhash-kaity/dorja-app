'use client';

import { useCallback, useEffect, useState } from 'react';
import { useAdmin } from '../../../components/admin/AdminShell';

const ROLES = ['customer', 'delivery_boy', 'support', 'manager', 'admin'];
const label = (s) => String(s).replace(/_/g, ' ');

export default function Users() {
  const { sb, isAdmin, profile } = useAdmin();
  const [users, setUsers] = useState([]);
  const [search, setSearch] = useState('');
  const [message, setMessage] = useState('');

  const load = useCallback(async () => {
    const { data, error } = await sb
      .from('profiles')
      .select('id,full_name,email,phone,role,is_active,wallet_balance,loyalty_points,created_at')
      .order('created_at', { ascending: false })
      .limit(300);
    if (error) setMessage(error.message);
    else setUsers(data);
  }, [sb]);

  useEffect(() => {
    load();
  }, [load]);

  async function setRole(u, role) {
    setMessage('');
    if (u.id === profile.id && role !== 'admin') {
      if (!window.confirm('You are about to remove your own admin access. Continue?')) return;
    }
    const { error } = await sb.from('profiles').update({ role }).eq('id', u.id);
    if (error) return setMessage(error.message);
    if (role === 'delivery_boy') {
      const r = await sb.from('delivery_boys').upsert({ profile_id: u.id }, { onConflict: 'profile_id' });
      if (r.error) setMessage('Role saved, but the delivery profile failed: ' + r.error.message);
    }
    load();
  }

  async function setActive(u) {
    const { error } = await sb.from('profiles').update({ is_active: !u.is_active }).eq('id', u.id);
    if (error) setMessage(error.message);
    else load();
  }

  const q = search.toLowerCase();
  const shown = users.filter((u) => [u.full_name, u.email, u.phone].some((v) => (v || '').toLowerCase().includes(q)));

  return (
    <div>
      <h2>Users</h2>
      <p className="muted">
        To add a delivery boy, ask them to create an account, then set their role to "delivery boy" here.
        {!isAdmin ? ' Only an admin can change roles.' : ''}
      </p>
      {message ? <p className="msg">{message}</p> : null}
      <input className="search-box" type="search" placeholder="Search name, email or phone" aria-label="Search users" value={search} onChange={(e) => setSearch(e.target.value)} />
      <div className="table-wrap">
        <table>
          <thead>
            <tr><th>Name</th><th>Contact</th><th>Role</th><th>Wallet</th><th>Status</th></tr>
          </thead>
          <tbody>
            {shown.length === 0 ? (
              <tr><td colSpan="5" className="empty">No users found.</td></tr>
            ) : shown.map((u) => (
              <tr key={u.id}>
                <td>{u.full_name || '—'}</td>
                <td>{u.email || ''}{u.phone ? <small> {u.phone}</small> : null}</td>
                <td>
                  <select aria-label={'Role for ' + (u.email || u.phone || u.id)} value={u.role} disabled={!isAdmin} onChange={(e) => setRole(u, e.target.value)}>
                    {ROLES.map((r) => <option key={r} value={r}>{label(r)}</option>)}
                  </select>
                </td>
                <td>₹{Number(u.wallet_balance).toLocaleString('en-IN')}</td>
                <td>
                  <button className={'chip ' + (u.is_active ? 'on' : 'off')} type="button" disabled={!isAdmin} onClick={() => setActive(u)}>
                    {u.is_active ? 'Active' : 'Blocked'}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
