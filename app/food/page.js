import { getSupabase } from '../../lib/supabase';
import ProductCard from '../../components/ProductCard';
import BottomNav from '../../components/BottomNav';

export const dynamic = 'force-dynamic';

function clock(t) {
  // '16:00:00' -> '4:00 PM'
  const [h, m] = String(t).split(':').map(Number);
  const suffix = h >= 12 ? 'PM' : 'AM';
  return ((h + 11) % 12 + 1) + ':' + String(m).padStart(2, '0') + ' ' + suffix;
}

export default async function Food() {
  const supabase = getSupabase();

  let settings = null;
  let isOpen = false;
  let products = [];
  let error = null;

  if (supabase) {
    const s = await supabase.from('food_settings').select('is_enabled,opening_time,closing_time').maybeSingle();
    if (s.error) error = s.error.message;
    else settings = s.data;

    const open = await supabase.rpc('is_food_open');
    if (!open.error) isOpen = open.data === true;

    const res = await supabase
      .from('products')
      .select('id,name,unit,mrp,sale_price,stock_qty,low_stock_alert,image_url')
      .eq('is_food', true)
      .eq('is_active', true)
      .order('name');
    if (res.error) error = res.error.message;
    else products = res.data;
  }

  return (
    <div className="shell">
      <header className="top food">
        <h1>Evening Food</h1>
        <p>
          {settings
            ? 'Orders open ' + clock(settings.opening_time) + ' to ' + clock(settings.closing_time)
            : 'Hot and fresh, delivered to you'}
        </p>
        <span className={'pill ' + (isOpen ? 'open' : 'closed')}>
          {isOpen ? 'Open now' : settings && !settings.is_enabled ? 'Closed today' : 'Closed right now'}
        </span>
      </header>

      {!supabase ? (
        <div className="notice">
          Database is not connected yet. Add the Supabase variables in the Vercel project settings, then redeploy.
        </div>
      ) : null}
      {error ? <div className="notice">Could not load data: {error}</div> : null}
      {supabase && !isOpen && settings ? (
        <div className="notice">You can browse the menu now. Ordering starts when the food section opens.</div>
      ) : null}

      <section className="section">
        <h2>Menu</h2>
        {products.length === 0 ? (
          <p className="empty">No food items yet. Items added from the admin panel will appear here.</p>
        ) : (
          <div className="grid">
            {products.map((p) => (
              <ProductCard key={p.id} product={p} />
            ))}
          </div>
        )}
      </section>

      <BottomNav active="food" />
    </div>
  );
}
