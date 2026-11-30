'use client';

import { useCallback, useEffect, useState } from 'react';
import { useAdmin } from '../../../components/admin/AdminShell';
import { rupees } from '../../../lib/supabase';

const STATUSES = [
  'placed',
  'confirmed',
  'preparing',
  'ready_for_pickup',
  'delivery_assigned',
  'picked_up',
  'out_for_delivery',
  'delivered',
  'cancelled',
];
const FOOD_STATUSES = ['received', 'preparing', 'ready', 'picked_up', 'delivered'];
const PAYMENT_STATUSES = ['unpaid', 'paid', 'failed', 'refunded', 'partially_refunded'];

const label = (s) => String(s).replace(/_/g, ' ');

export default function Orders() {
  const { sb, profile } = useAdmin();
  const [orders, setOrders] = useState([]);
  const [boys, setBoys] = useState([]);
  const [items, setItems] = useState({});
  const [open, setOpen] = useState(null);
  const [filter, setFilter] = useState('all');
  const [pick, setPick] = useState({});
  const [message, setMessage] = useState('');

  const load = useCallback(async () => {
    const [o, b] = await Promise.all([
      sb.from('orders').select('*').order('placed_at', { ascending: false }).limit(100),
      sb.from('profiles').select('id,full_name,phone,email').eq('role', 'delivery_boy').eq('is_active', true),
    ]);
    if (o.error) setMessage(o.error.message);
    else setOrders(o.data);
    if (!b.error) setBoys(b.data);
  }, [sb]);

  useEffect(() => {
    load();
    const channel = sb
      .channel('admin-orders')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'orders' }, () => load())
      .subscribe();
    return () => {
      sb.removeChannel(channel);
    };
  }, [sb, load]);

  async function update(order, patch) {
    setMessage('');
    const body = { ...patch };
    if (patch.status === 'cancelled') {
      const reason = window.prompt('Reason for cancelling (optional)') || null;
      body.cancel_reason = reason;
      body.cancelled_by = profile.id;
    }
    const { error } = await sb.from('orders').update(body).eq('id', order.id);
    if (error) setMessage(error.message);
    else load();
  }

  async function assign(order) {
    const boyId = pick[order.id];
    if (!boyId) return setMessage('Choose a delivery boy first.');
    setMessage('');
    // A new offer replaces any earlier unanswered one.
    await sb.from('delivery_assignments').update({ status: 'cancelled' }).eq('order_id', order.id).eq('status', 'offered');
    const { error } = await sb
      .from('delivery_assignments')
      .insert({ order_id: order.id, delivery_boy_id: boyId, assigned_by: profile.id });
    if (error) setMessage(error.message);
    else setMessage('Sent to the delivery boy. The order moves to "delivery assigned" when they accept.');
  }

  async function toggleOpen(order) {
    if (open === order.id) return setOpen(null);
    setOpen(order.id);
    if (!items[order.id]) {
      const { data } = await sb.from('order_items').select('*').eq('order_id', order.id);
      setItems((m) => ({ ...m, [order.id]: data || [] }));
    }
  }

  const shown = filter === 'all' ? orders : orders.filter((o) => o.status === filter);
  const boyName = (id) => {
    const b = boys.find((x) => x.id === id);
    return b ? b.full_name || b.phone || b.email || 'Delivery boy' : id ? 'Assigned' : 'Not assigned';
  };

  return (
    <div>
      <div className="row">
        <h2>Orders</h2>
        <select aria-label="Filter by status" value={filter} onChange={(e) => setFilter(e.target.value)}>
          <option value="all">All orders</option>
          {STATUSES.map((s) => <option key={s} value={s}>{label(s)}</option>)}
        </select>
      </div>
      {message ? <p className="msg">{message}</p> : null}

      {shown.length === 0 ? <p className="empty">No orders yet. New orders appear here instantly.</p> : null}

      {shown.map((o) => (
        <article key={o.id} className={'panel order ' + o.status}>
          <div className="row">
            <div>
              <b>{o.order_number}</b>{o.is_food_order ? <span className="tag">Food</span> : null}
              <div className="muted">{new Date(o.placed_at).toLocaleString('en-IN')} · {o.ship_name || 'Customer'} · {o.ship_phone || ''}</div>
            </div>
            <div className="right">
              <b>{rupees(o.total_amount)}</b>
              <div className="muted">{String(o.payment_method).toUpperCase()}</div>
            </div>
          </div>

          <div className="controls">
            <label>
              Order status
              <select value={o.status} onChange={(e) => update(o, { status: e.target.value })}>
                {STATUSES.map((s) => <option key={s} value={s}>{label(s)}</option>)}
              </select>
            </label>
            <label>
              Payment
              <select value={o.payment_status} onChange={(e) => update(o, { payment_status: e.target.value })}>
                {PAYMENT_STATUSES.map((s) => <option key={s} value={s}>{label(s)}</option>)}
              </select>
            </label>
            {o.is_food_order ? (
              <label>
                Kitchen
                <select value={o.food_status || 'received'} onChange={(e) => update(o, { food_status: e.target.value })}>
                  {FOOD_STATUSES.map((s) => <option key={s} value={s}>{label(s)}</option>)}
                </select>
              </label>
            ) : null}
          </div>

          <div className="controls">
            <span className="muted">Delivery: {boyName(o.delivery_boy_id)}</span>
            {o.status !== 'delivered' && o.status !== 'cancelled' ? (
              <>
                <select aria-label="Delivery boy" value={pick[o.id] || ''} onChange={(e) => setPick((m) => ({ ...m, [o.id]: e.target.value }))}>
                  <option value="">Choose delivery boy…</option>
                  {boys.map((b) => <option key={b.id} value={b.id}>{b.full_name || b.phone || b.email}</option>)}
                </select>
                <button className="btn small" type="button" onClick={() => assign(o)}>Assign</button>
              </>
            ) : null}
            <button className="btn small" type="button" onClick={() => toggleOpen(o)}>{open === o.id ? 'Hide details' : 'Details'}</button>
          </div>

          {open === o.id ? (
            <div className="details">
              <p><b>Address:</b> {o.ship_address}</p>
              {o.delivery_instructions ? <p><b>Instructions:</b> {o.delivery_instructions}</p> : null}
              <p>
                <a href={'https://www.google.com/maps?q=' + o.ship_latitude + ',' + o.ship_longitude} target="_blank" rel="noreferrer">
                  Open customer location in Google Maps
                </a>
              </p>
              <ul className="plain">
                {(items[o.id] || []).map((i) => (
                  <li key={i.id}><span>{i.product_name} × {i.quantity}</span><b>{rupees(i.line_total)}</b></li>
                ))}
                <li><span>Delivery fee</span><b>{rupees(o.delivery_fee)}</b></li>
                {Number(o.discount_amount) > 0 ? <li><span>Discount {o.coupon_code ? '(' + o.coupon_code + ')' : ''}</span><b>−{rupees(o.discount_amount)}</b></li> : null}
              </ul>
              {o.cancel_reason ? <p><b>Cancel reason:</b> {o.cancel_reason}</p> : null}
            </div>
          ) : null}
        </article>
      ))}
    </div>
  );
}
