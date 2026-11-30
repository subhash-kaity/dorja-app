'use client';

import { useEffect, useState } from 'react';
import { useAdmin } from '../../../components/admin/AdminShell';

const hhmm = (t) => String(t || '').slice(0, 5);

export default function Settings() {
  const { sb, isAdmin } = useAdmin();
  const [food, setFood] = useState(null);
  const [store, setStore] = useState(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState('');

  useEffect(() => {
    async function load() {
      const [f, s] = await Promise.all([
        sb.from('food_settings').select('*').maybeSingle(),
        sb.from('store_settings').select('*').maybeSingle(),
      ]);
      if (f.error || s.error) return setMessage((f.error || s.error).message);
      setFood({ ...f.data, opening_time: hhmm(f.data.opening_time), closing_time: hhmm(f.data.closing_time) });
      setStore(s.data);
    }
    load();
  }, [sb]);

  async function saveFood(e) {
    e.preventDefault();
    setBusy('food');
    setMessage('');
    const { error } = await sb
      .from('food_settings')
      .update({
        is_enabled: food.is_enabled,
        opening_time: food.opening_time,
        closing_time: food.closing_time,
        updated_at: new Date().toISOString(),
      })
      .eq('id', true);
    setBusy('');
    setMessage(error ? error.message : 'Food section settings saved.');
  }

  async function saveStore(e) {
    e.preventDefault();
    setBusy('store');
    setMessage('');
    const num = (v) => Number(v);
    const { error } = await sb
      .from('store_settings')
      .update({
        store_name: store.store_name,
        store_address: store.store_address,
        store_latitude: num(store.store_latitude),
        store_longitude: num(store.store_longitude),
        delivery_radius_km: num(store.delivery_radius_km),
        min_order_amount: num(store.min_order_amount),
        delivery_charge: num(store.delivery_charge),
        free_delivery_above: num(store.free_delivery_above),
        updated_at: new Date().toISOString(),
      })
      .eq('id', true);
    setBusy('');
    setMessage(error ? error.message : 'Store settings saved.');
  }

  if (!food || !store) return <p>{message || 'Loading…'}</p>;

  const setF = (k, v) => setFood((x) => ({ ...x, [k]: v }));
  const setS = (k, v) => setStore((x) => ({ ...x, [k]: v }));

  return (
    <div>
      <h2>Settings</h2>
      {!isAdmin ? <p className="muted">Only an admin can change settings.</p> : null}
      {message ? <p className="msg">{message}</p> : null}

      <form className="panel form" onSubmit={saveFood}>
        <h3>Food section</h3>
        <div className="checks">
          <label><input type="checkbox" checked={food.is_enabled} disabled={!isAdmin} onChange={(e) => setF('is_enabled', e.target.checked)} /> Food section is on</label>
        </div>
        <div className="grid2">
          <div>
            <label htmlFor="f-open">Opens at</label>
            <input id="f-open" type="time" value={food.opening_time} disabled={!isAdmin} onChange={(e) => setF('opening_time', e.target.value)} required />
          </div>
          <div>
            <label htmlFor="f-close">Closes at</label>
            <input id="f-close" type="time" value={food.closing_time} disabled={!isAdmin} onChange={(e) => setF('closing_time', e.target.value)} required />
          </div>
        </div>
        <p className="muted">Times are in {food.timezone}. Customers can see the menu any time, but can order only between these times.</p>
        {isAdmin ? <button className="btn primary" type="submit" disabled={busy === 'food'}>Save food settings</button> : null}
      </form>

      <form className="panel form" onSubmit={saveStore}>
        <h3>Store and delivery</h3>
        <label htmlFor="s-name">Store name</label>
        <input id="s-name" value={store.store_name || ''} disabled={!isAdmin} onChange={(e) => setS('store_name', e.target.value)} />
        <label htmlFor="s-addr">Store address</label>
        <input id="s-addr" value={store.store_address || ''} disabled={!isAdmin} onChange={(e) => setS('store_address', e.target.value)} />
        <div className="grid2">
          <div>
            <label htmlFor="s-lat">Store latitude</label>
            <input id="s-lat" type="number" step="any" value={store.store_latitude} disabled={!isAdmin} onChange={(e) => setS('store_latitude', e.target.value)} />
          </div>
          <div>
            <label htmlFor="s-lng">Store longitude</label>
            <input id="s-lng" type="number" step="any" value={store.store_longitude} disabled={!isAdmin} onChange={(e) => setS('store_longitude', e.target.value)} />
          </div>
          <div>
            <label htmlFor="s-rad">Delivery radius (km)</label>
            <input id="s-rad" type="number" min="0" step="0.1" value={store.delivery_radius_km} disabled={!isAdmin} onChange={(e) => setS('delivery_radius_km', e.target.value)} />
          </div>
          <div>
            <label htmlFor="s-min">Minimum order (₹)</label>
            <input id="s-min" type="number" min="0" value={store.min_order_amount} disabled={!isAdmin} onChange={(e) => setS('min_order_amount', e.target.value)} />
          </div>
          <div>
            <label htmlFor="s-fee">Delivery charge (₹)</label>
            <input id="s-fee" type="number" min="0" value={store.delivery_charge} disabled={!isAdmin} onChange={(e) => setS('delivery_charge', e.target.value)} />
          </div>
          <div>
            <label htmlFor="s-free">Free delivery above (₹)</label>
            <input id="s-free" type="number" min="0" value={store.free_delivery_above} disabled={!isAdmin} onChange={(e) => setS('free_delivery_above', e.target.value)} />
          </div>
        </div>
        {isAdmin ? <button className="btn primary" type="submit" disabled={busy === 'store'}>Save store settings</button> : null}
      </form>
    </div>
  );
}
