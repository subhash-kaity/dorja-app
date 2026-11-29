import { getSupabase } from '../lib/supabase';
import ProductCard from '../components/ProductCard';
import BottomNav from '../components/BottomNav';

export const dynamic = 'force-dynamic';

export default async function Home({ searchParams }) {
  const q = (searchParams?.q || '').toString().trim().slice(0, 60);
  const supabase = getSupabase();

  let categories = [];
  let products = [];
  let error = null;

  if (supabase) {
    const cats = await supabase
      .from('categories')
      .select('id,name,slug')
      .eq('is_food', false)
      .eq('is_active', true)
      .order('sort_order');
    if (cats.error) error = cats.error.message;
    else categories = cats.data;

    let query = supabase
      .from('products')
      .select('id,name,unit,mrp,sale_price,stock_qty,low_stock_alert,image_url')
      .eq('is_food', false)
      .eq('is_active', true)
      .order('sold_count', { ascending: false })
      .limit(40);
    if (q) query = query.ilike('name', '%' + q.replace(/[%_]/g, '') + '%');
    const res = await query;
    if (res.error) error = res.error.message;
    else products = res.data;
  }

  return (
    <div className="shell">
      <header className="top">
        <h1>Dorja</h1>
        <p>Groceries at your door in minutes</p>
        <form className="search" action="/" method="get">
          <input type="search" name="q" defaultValue={q} placeholder="Search atta, dahi, tomato" aria-label="Search products" />
          <button type="submit">Search</button>
        </form>
      </header>

      {!supabase ? (
        <div className="notice">
          Database is not connected yet. Add NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY in the Vercel project settings, then redeploy.
        </div>
      ) : null}
      {error ? <div className="notice">Could not load data: {error}</div> : null}

      {categories.length > 0 ? (
        <section className="section">
          <h2>Categories</h2>
          <div className="cats">
            {categories.map((c) => (
              <span className="cat" key={c.id}>{c.name}</span>
            ))}
          </div>
        </section>
      ) : null}

      <section className="section">
        <h2>{q ? 'Results for "' + q + '"' : 'Best selling'}</h2>
        {products.length === 0 ? (
          <p className="empty">No products yet. Products added from the admin panel will appear here.</p>
        ) : (
          <div className="grid">
            {products.map((p) => (
              <ProductCard key={p.id} product={p} />
            ))}
          </div>
        )}
      </section>

      <BottomNav active="home" />
    </div>
  );
}
