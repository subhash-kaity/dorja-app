import { rupees } from '../lib/supabase';

export default function ProductCard({ product }) {
  const qty = product.stock_qty;
  const stock =
    qty <= 0
      ? { cls: 'out', text: 'Out of stock' }
      : qty <= product.low_stock_alert
        ? { cls: 'low', text: 'Only ' + qty + ' left' }
        : { cls: 'in', text: 'In stock' };
  const hasDiscount = Number(product.mrp) > Number(product.sale_price);

  return (
    <div className="card">
      <div className="img">
        {product.image_url ? <img src={product.image_url} alt={product.name} loading="lazy" /> : null}
      </div>
      <div className="name">{product.name}</div>
      {product.unit ? <div className="unit">{product.unit}</div> : null}
      <div className="price">
        <b>{rupees(product.sale_price)}</b>
        {hasDiscount ? <s>{rupees(product.mrp)}</s> : null}
      </div>
      <div className={'stock ' + stock.cls}>{stock.text}</div>
    </div>
  );
}
