'use client';

import { useCallback, useEffect, useState } from 'react';
import { useAdmin } from '../../../components/admin/AdminShell';
import { rupees } from '../../../lib/supabase';

const EMPTY = {
  code: '',
  description: '',
  type: 'percent',
  value: '',
  min_order_value: '0',
  max_discount: '',
  expires_at: '',
  max_usage_total: '',
  max_usage_per_user: '1',
  first_order_only: false,
  is_festival: false,
};

const TYPES = [
  { value: 'percent', label: 'Percent off (10% OFF, 20% OFF)' },
  { value: 'flat', label: 'Flat amount off (₹50 OFF)' },
  { value: 'free_delivery', label: 'Free delivery' },
  { value: 'bogo', label: 'Buy 1 Get 1' },
];

function summary(c) {
  if (c.type === 'percent') return c.value + '% off' + (c.max_discount ? ' up to ' + rupees(c.max_discount) : '');
  if (c.type === 'flat') return rupees(c.value) + ' off';
  if (c.type === 'free_delivery') return 'Free delivery';
  return 'Buy 1 Get 1';
}

export default function Coupons() {
  const { sb, isAdmin } = useAdmin();
  const [coupons, setCoupons] = useState([]);
  const [form, setForm] = useState(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const { data, error } = await sb.from('coupons').select('*').order('created_at', { ascending: false });
    if (error) setMessage(error.message);
    else setCoupons(data);
  }, [sb]);

  useEffect(() => {
    load();
  }, [load]);

  function set(key, value) {
    setForm((f) => ({ ...f, [key]: value }));
  }

  async function save(e) {
    e.preventDefault();
    setMessage('');
    const code = form.code.trim().toUpperCase().replace(/\s+/g, '');
    if (!code) return setMessage('Enter a coupon code.');
    const needsValue = form.type === 'percent' || form.type === 'flat';
    const value = Number(form.value || 0);
    if (needsValue && !(value > 0)) return setMessage('Enter the discount amount.');
    if (form.type === 'percent' && value > 100) return setMessage('Percent cannot be more than 100.');

    const payload = {
      code,
      description: form.description.trim() || null,
      type: form.type,
      value: needsValue ? value : 0,
      min_order_value: Number(form.min_order_value || 0),
      max_discount: form.max_discount ? Number(form.max_discount) : null,
      expires_at: form.expires_at ? new Date(form.expires_at).toISOString() : null,
      max_usage_total: form.max_usage_total ? parseInt(form.max_usage_total, 10) : null,
      max_usage_per_user: parseInt(form.max_usage_per_user, 10) || 1,
      first_order_only: form.first_order_only,
      is_festival: form.is_festival,
    };

    setBusy(true);
    const { error } = await sb.from('coupons').insert(payload);
    setBusy(false);
    if (error) {
      setMessage(error.code === '23505' ? 'That code already exists.' : error.message);
      return;
    }
    setForm(null);
    load();
  }

  async function toggle(c) {
    const { error } = await sb.from('coupons').update({ is_active: !c.is_active }).eq('id', c.id);
    if (error) setMessage(error.message);
    else load();
  }

  async function remove(c) {
    if (!window.confirm('Delete coupon ' + c.code + '? Coupons already used on orders cannot be deleted; turn them off instead.')) return;
    const { error } = await sb.from('coupons').delete().eq('id', c.id);
    if (error) setMessage('Could not delete: ' + error.message);
    else load();
  }

  return (
    <div>
      <div className="row">
        <h2>Offers and coupons</h2>
        {isAdmin ? <button className="btn primary" type="button" onClick={() => { setMessage(''); setForm({ ...EMPTY }); }}>New coupon</button> : null}
      </div>
      {!isAdmin ? <p className="muted">Only an admin can create or change coupons.</p> : null}
      {message && !form ? <p className="msg">{message}</p> : null}

      {form ? (
        <form className="panel form" onSubmit={save}>
          <h3>New coupon</h3>
          <div className="grid2">
            <div>
              <label htmlFor="c-code">Code</label>
              <input id="c-code" value={form.code} onChange={(e) => set('code', e.target.value)} placeholder="WELCOME50" required />
            </div>
            <div>
              <label htmlFor="c-type">Type</label>
              <select id="c-type" value={form.type} onChange={(e) => set('type', e.target.value)}>
                {TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
              </select>
            </div>
            {form.type === 'percent' || form.type === 'flat' ? (
              <div>
                <label htmlFor="c-value">{form.type === 'percent' ? 'Percent' : 'Amount (₹)'}</label>
                <input id="c-value" type="number" min="0" step="0.01" value={form.value} onChange={(e) => set('value', e.target.value)} required />
              </div>
            ) : null}
            <div>
              <label htmlFor="c-min">Minimum order (₹)</label>
              <input id="c-min" type="number" min="0" value={form.min_order_value} onChange={(e) => set('min_order_value', e.target.value)} />
            </div>
            <div>
              <label htmlFor="c-max">Maximum discount (₹)</label>
              <input id="c-max" type="number" min="0" value={form.max_discount} onChange={(e) => set('max_discount', e.target.value)} placeholder="No limit" />
            </div>
            <div>
              <label htmlFor="c-exp">Expires on</label>
              <input id="c-exp" type="date" value={form.expires_at} onChange={(e) => set('expires_at', e.target.value)} />
            </div>
            <div>
              <label htmlFor="c-total">Total uses allowed</label>
              <input id="c-total" type="number" min="1" value={form.max_usage_total} onChange={(e) => set('max_usage_total', e.target.value)} placeholder="Unlimited" />
            </div>
            <div>
              <label htmlFor="c-user">Uses per customer</label>
              <input id="c-user" type="number" min="1" value={form.max_usage_per_user} onChange={(e) => set('max_usage_per_user', e.target.value)} />
            </div>
          </div>
          <label htmlFor="c-desc">Description</label>
          <input id="c-desc" value={form.description} onChange={(e) => set('description', e.target.value)} placeholder="Shown to the customer" />
          <div className="checks">
            <label><input type="checkbox" checked={form.first_order_only} onChange={(e) => set('first_order_only', e.target.checked)} /> First order only</label>
            <label><input type="checkbox" checked={form.is_festival} onChange={(e) => set('is_festival', e.target.checked)} /> Festival offer</label>
          </div>
          {message ? <p className="msg">{message}</p> : null}
          <div className="row">
            <button className="btn primary" type="submit" disabled={busy}>{busy ? 'Saving…' : 'Create coupon'}</button>
            <button className="btn" type="button" onClick={() => setForm(null)}>Cancel</button>
          </div>
        </form>
      ) : null}

      <div className="table-wrap">
        <table>
          <thead>
            <tr><th>Code</th><th>Offer</th><th>Rules</th><th>Used</th><th>Status</th><th></th></tr>
          </thead>
          <tbody>
            {coupons.length === 0 ? (
              <tr><td colSpan="6" className="empty">No coupons yet.</td></tr>
            ) : coupons.map((c) => (
              <tr key={c.id}>
                <td><b>{c.code}</b>{c.first_order_only ? <span className="tag">First order</span> : null}{c.is_festival ? <span className="tag">Festival</span> : null}</td>
                <td>{summary(c)}</td>
                <td>
                  {Number(c.min_order_value) > 0 ? 'Min ' + rupees(c.min_order_value) : 'No minimum'}
                  {c.expires_at ? <small> · till {new Date(c.expires_at).toLocaleDateString('en-IN')}</small> : null}
                </td>
                <td>{c.used_count}{c.max_usage_total ? ' / ' + c.max_usage_total : ''}</td>
                <td>
                  <button className={'chip ' + (c.is_active ? 'on' : 'off')} type="button" disabled={!isAdmin} onClick={() => toggle(c)}>
                    {c.is_active ? 'Active' : 'Off'}
                  </button>
                </td>
                <td className="actions">
                  {isAdmin ? <button className="btn small danger" type="button" onClick={() => remove(c)}>Delete</button> : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
