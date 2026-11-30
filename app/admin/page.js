'use client';

import { useEffect, useState } from 'react';
import { useAdmin } from '../../components/admin/AdminShell';
import { rupees } from '../../lib/supabase';

function startOfDay(offsetDays) {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - offsetDays);
  return d.getTime();
}

export default function Dashboard() {
  const { sb } = useAdmin();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    async function load() {
      const [orders, customers, products] = await Promise.all([
        sb.from('orders').select('total_amount,status,placed_at').order('placed_at', { ascending: false }).limit(1000),
        sb.from('profiles').select('id', { count: 'exact', head: true }).eq('role', 'customer'),
        sb.from('products').select('name,stock_qty,low_stock_alert,sold_count,is_active').limit(500),
      ]);
      const failed = orders.error || customers.error || products.error;
      if (failed) {
        setError(failed.message);
        return;
      }

      const live = orders.data.filter((o) => o.status !== 'cancelled');
      const sum = (rows) => rows.reduce((t, o) => t + Number(o.total_amount), 0);
      const since = (days) => live.filter((o) => new Date(o.placed_at).getTime() >= startOfDay(days));
      const today = since(0);
      const week = since(6);
      const month = since(29);

      const byStatus = {};
      orders.data.forEach((o) => {
        byStatus[o.status] = (byStatus[o.status] || 0) + 1;
      });

      setData({
        totalOrders: orders.data.length,
        todayOrders: today.length,
        todayRevenue: sum(today),
        weekRevenue: sum(week),
        monthRevenue: sum(month),
        customers: customers.count || 0,
        byStatus,
        lowStock: products.data.filter((p) => p.is_active && p.stock_qty <= p.low_stock_alert),
        best: [...products.data].sort((a, b) => b.sold_count - a.sold_count).slice(0, 5),
      });
    }
    load();
  }, [sb]);

  if (error) return <p className="msg">Could not load: {error}</p>;
  if (!data) return <p>Loading…</p>;

  return (
    <div>
      <h2>Dashboard</h2>
      <div className="tiles">
        <div className="tile"><span>Today's orders</span><b>{data.todayOrders}</b></div>
        <div className="tile"><span>Today's revenue</span><b>{rupees(data.todayRevenue)}</b></div>
        <div className="tile"><span>Last 7 days</span><b>{rupees(data.weekRevenue)}</b></div>
        <div className="tile"><span>Last 30 days</span><b>{rupees(data.monthRevenue)}</b></div>
        <div className="tile"><span>Total orders</span><b>{data.totalOrders}</b></div>
        <div className="tile"><span>Customers</span><b>{data.customers}</b></div>
      </div>

      <div className="two">
        <section className="panel">
          <h3>Orders by status</h3>
          {Object.keys(data.byStatus).length === 0 ? <p className="empty">No orders yet.</p> : (
            <ul className="plain">
              {Object.entries(data.byStatus).map(([s, n]) => (
                <li key={s}><span>{s.replace(/_/g, ' ')}</span><b>{n}</b></li>
              ))}
            </ul>
          )}
        </section>
        <section className="panel">
          <h3>Low stock</h3>
          {data.lowStock.length === 0 ? <p className="empty">Nothing is running low.</p> : (
            <ul className="plain">
              {data.lowStock.map((p) => (
                <li key={p.name}><span>{p.name}</span><b className={p.stock_qty === 0 ? 'bad' : 'warn'}>{p.stock_qty} left</b></li>
              ))}
            </ul>
          )}
        </section>
        <section className="panel">
          <h3>Best selling</h3>
          {data.best.filter((p) => p.sold_count > 0).length === 0 ? <p className="empty">No sales yet.</p> : (
            <ul className="plain">
              {data.best.filter((p) => p.sold_count > 0).map((p) => (
                <li key={p.name}><span>{p.name}</span><b>{p.sold_count} sold</b></li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
