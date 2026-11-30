'use client';

import { useCallback, useEffect, useState } from 'react';
import { useAdmin } from '../../../components/admin/AdminShell';
import { slugify } from '../../../lib/supabaseBrowser';
import { rupees } from '../../../lib/supabase';

const EMPTY = {
  id: null,
  name: '',
  category_id: '',
  unit: '',
  description: '',
  image_url: '',
  mrp: '',
  sale_price: '',
  stock_qty: '0',
  low_stock_alert: '5',
  is_food: false,
  is_veg: true,
  is_active: true,
  is_trending: false,
};

export default function Products() {
  const { sb } = useAdmin();
  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [form, setForm] = useState(null);
  const [search, setSearch] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const [p, c] = await Promise.all([
      sb.from('products').select('*').order('created_at', { ascending: false }).limit(500),
      sb.from('categories').select('id,name,is_food').order('sort_order'),
    ]);
    if (p.error) setMessage(p.error.message);
    else setProducts(p.data);
    if (!c.error) setCategories(c.data);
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
    const mrp = Number(form.mrp);
    const sale = Number(form.sale_price);
    if (!form.name.trim()) return setMessage('Enter a product name.');
    if (!form.category_id) return setMessage('Choose a category.');
    if (!(mrp >= 0) || !(sale >= 0)) return setMessage('Enter valid prices.');
    if (sale > mrp) return setMessage('Selling price cannot be higher than MRP.');

    const payload = {
      name: form.name.trim(),
      category_id: form.category_id,
      unit: form.unit.trim() || null,
      description: form.description.trim() || null,
      image_url: form.image_url.trim() || null,
      mrp,
      sale_price: sale,
      stock_qty: Math.max(0, parseInt(form.stock_qty, 10) || 0),
      low_stock_alert: Math.max(0, parseInt(form.low_stock_alert, 10) || 0),
      is_food: form.is_food,
      is_veg: form.is_veg,
      is_active: form.is_active,
      is_trending: form.is_trending,
    };

    setBusy(true);
    let result;
    if (form.id) {
      result = await sb.from('products').update(payload).eq('id', form.id);
    } else {
      payload.slug = slugify(payload.name) + '-' + Math.random().toString(36).slice(2, 7);
      result = await sb.from('products').insert(payload);
    }
    setBusy(false);
    if (result.error) return setMessage(result.error.message);
    setForm(null);
    load();
  }

  async function toggle(p, key) {
    const { error } = await sb.from('products').update({ [key]: !p[key] }).eq('id', p.id);
    if (error) setMessage(error.message);
    else load();
  }

  async function remove(p) {
    if (!window.confirm('Delete "' + p.name + '"? Products that already appear in orders cannot be deleted; turn them off instead.')) return;
    const { error } = await sb.from('products').delete().eq('id', p.id);
    if (error) setMessage('Could not delete: ' + error.message);
    else load();
  }

  function edit(p) {
    setMessage('');
    setForm({
      ...EMPTY,
      ...p,
      unit: p.unit || '',
      description: p.description || '',
      image_url: p.image_url || '',
      mrp: String(p.mrp),
      sale_price: String(p.sale_price),
      stock_qty: String(p.stock_qty),
      low_stock_alert: String(p.low_stock_alert),
      is_veg: p.is_veg !== false,
    });
  }

  const shown = products.filter((p) => p.name.toLowerCase().includes(search.toLowerCase()));
  const catName = (id) => (categories.find((c) => c.id === id) || {}).name || '';

  return (
    <div>
      <div className="row">
        <h2>Products</h2>
        <button className="btn primary" type="button" onClick={() => { setMessage(''); setForm({ ...EMPTY }); }}>
          Add product
        </button>
      </div>
      {message && !form ? <p className="msg">{message}</p> : null}

      {form ? (
        <form className="panel form" onSubmit={save}>
          <h3>{form.id ? 'Edit product' : 'New product'}</h3>
          <label htmlFor="p-name">Name</label>
          <input id="p-name" value={form.name} onChange={(e) => set('name', e.target.value)} required />

          <label htmlFor="p-cat">Category</label>
          <select id="p-cat" value={form.category_id} onChange={(e) => set('category_id', e.target.value)} required>
            <option value="">Choose…</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>{c.is_food ? 'Food · ' : ''}{c.name}</option>
            ))}
          </select>

          <div className="grid2">
            <div>
              <label htmlFor="p-unit">Pack size</label>
              <input id="p-unit" value={form.unit} onChange={(e) => set('unit', e.target.value)} placeholder="500 g, 1 L, 6 pcs" />
            </div>
            <div>
              <label htmlFor="p-img">Image link</label>
              <input id="p-img" type="url" value={form.image_url} onChange={(e) => set('image_url', e.target.value)} placeholder="https://…" />
            </div>
            <div>
              <label htmlFor="p-mrp">MRP (₹)</label>
              <input id="p-mrp" type="number" min="0" step="0.01" value={form.mrp} onChange={(e) => set('mrp', e.target.value)} required />
            </div>
            <div>
              <label htmlFor="p-sale">Selling price (₹)</label>
              <input id="p-sale" type="number" min="0" step="0.01" value={form.sale_price} onChange={(e) => set('sale_price', e.target.value)} required />
            </div>
            <div>
              <label htmlFor="p-stock">Stock</label>
              <input id="p-stock" type="number" min="0" value={form.stock_qty} onChange={(e) => set('stock_qty', e.target.value)} />
            </div>
            <div>
              <label htmlFor="p-low">Low stock alert at</label>
              <input id="p-low" type="number" min="0" value={form.low_stock_alert} onChange={(e) => set('low_stock_alert', e.target.value)} />
            </div>
          </div>

          <label htmlFor="p-desc">Description</label>
          <textarea id="p-desc" rows="3" value={form.description} onChange={(e) => set('description', e.target.value)} />

          <div className="checks">
            <label><input type="checkbox" checked={form.is_active} onChange={(e) => set('is_active', e.target.checked)} /> Available to customers</label>
            <label><input type="checkbox" checked={form.is_trending} onChange={(e) => set('is_trending', e.target.checked)} /> Trending</label>
            <label><input type="checkbox" checked={form.is_food} onChange={(e) => set('is_food', e.target.checked)} /> Food item</label>
            {form.is_food ? (
              <label><input type="checkbox" checked={form.is_veg} onChange={(e) => set('is_veg', e.target.checked)} /> Vegetarian</label>
            ) : null}
          </div>

          {message ? <p className="msg">{message}</p> : null}
          <div className="row">
            <button className="btn primary" type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
            <button className="btn" type="button" onClick={() => setForm(null)}>Cancel</button>
          </div>
        </form>
      ) : null}

      <input className="search-box" type="search" placeholder="Search products" aria-label="Search products" value={search} onChange={(e) => setSearch(e.target.value)} />

      <div className="table-wrap">
        <table>
          <thead>
            <tr><th>Name</th><th>Category</th><th>Price</th><th>Stock</th><th>Status</th><th></th></tr>
          </thead>
          <tbody>
            {shown.length === 0 ? (
              <tr><td colSpan="6" className="empty">No products yet. Use "Add product".</td></tr>
            ) : shown.map((p) => (
              <tr key={p.id}>
                <td>{p.name}{p.unit ? <small> · {p.unit}</small> : null}{p.is_food ? <span className="tag">Food</span> : null}</td>
                <td>{catName(p.category_id)}</td>
                <td>{rupees(p.sale_price)}{Number(p.mrp) > Number(p.sale_price) ? <small> <s>{rupees(p.mrp)}</s></small> : null}</td>
                <td className={p.stock_qty === 0 ? 'bad' : p.stock_qty <= p.low_stock_alert ? 'warn' : ''}>{p.stock_qty}</td>
                <td>
                  <button className={'chip ' + (p.is_active ? 'on' : 'off')} type="button" onClick={() => toggle(p, 'is_active')}>
                    {p.is_active ? 'Available' : 'Hidden'}
                  </button>
                </td>
                <td className="actions">
                  <button className="btn small" type="button" onClick={() => edit(p)}>Edit</button>
                  <button className="btn small danger" type="button" onClick={() => remove(p)}>Delete</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
