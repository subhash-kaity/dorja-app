-- =====================================================================
-- Quick Commerce Platform - PostgreSQL / Supabase schema  (v1)
-- Customer + Admin + Delivery Boy share this one database.
-- Run in order in the Supabase SQL editor (or psql).
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------
-- 1. ENUMS
-- ---------------------------------------------------------------------
create type user_role as enum ('customer','admin','manager','support','delivery_boy');

create type order_status as enum (
  'placed','confirmed','preparing','ready_for_pickup','delivery_assigned',
  'picked_up','out_for_delivery','delivered','cancelled'
);

create type food_prep_status as enum ('received','preparing','ready','picked_up','delivered');

create type payment_status as enum ('unpaid','paid','failed','refunded','partially_refunded');
create type payment_method as enum ('upi','gpay','phonepe','paytm','gateway','cod','wallet');
create type refund_status  as enum ('requested','approved','rejected','processed');

create type discount_type as enum ('percent','flat','bogo','free_delivery');
create type assignment_status as enum ('offered','accepted','rejected','cancelled','completed');
create type ticket_status as enum ('open','in_progress','resolved','closed');
create type wallet_txn_type as enum ('credit','debit');

-- ---------------------------------------------------------------------
-- 2. HELPERS
-- ---------------------------------------------------------------------
create or replace function set_updated_at() returns trigger
language plpgsql as $$
begin new.updated_at = now(); return new; end $$;

-- distance in km between two lat/lng points (haversine)
create or replace function haversine_km(lat1 float8, lng1 float8, lat2 float8, lng2 float8)
returns float8 language sql immutable as $$
  select 6371 * 2 * asin(sqrt(
    power(sin(radians(lat2-lat1)/2),2) +
    cos(radians(lat1))*cos(radians(lat2))*power(sin(radians(lng2-lng1)/2),2)));
$$;

-- ---------------------------------------------------------------------
-- 3. USERS / ROLES
-- ---------------------------------------------------------------------
create table profiles (
  id              uuid primary key references auth.users(id) on delete cascade,
  phone           text unique,
  full_name       text,
  email           text,
  avatar_url      text,
  role            user_role not null default 'customer',
  referral_code   text unique default upper(substr(encode(gen_random_bytes(6),'hex'),1,8)),
  referred_by     uuid references profiles(id),
  loyalty_points  integer not null default 0 check (loyalty_points >= 0),
  wallet_balance  numeric(12,2) not null default 0 check (wallet_balance >= 0),
  fcm_token       text,
  is_active       boolean not null default true,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create trigger trg_profiles_upd before update on profiles for each row execute function set_updated_at();
create index on profiles(role);

-- role check helpers (security definer => safe to use inside RLS policies)
create or replace function current_role_is(r user_role) returns boolean
language sql stable security definer set search_path = public as $$
  select exists(select 1 from profiles where id = auth.uid() and role = r and is_active);
$$;
create or replace function is_staff() returns boolean
language sql stable security definer set search_path = public as $$
  select exists(select 1 from profiles where id = auth.uid() and is_active
                and role in ('admin','manager','support'));
$$;
create or replace function is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists(select 1 from profiles where id = auth.uid() and is_active and role = 'admin');
$$;

-- Fine-grained permissions for multiple admin roles
create table role_permissions (
  role        user_role not null,
  permission  text not null,        -- e.g. 'products.write','orders.manage','refunds.approve'
  primary key (role, permission)
);

-- auto-create profile on signup (OTP login)
create or replace function handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into profiles(id, phone, email) values (new.id, new.phone, new.email)
  on conflict (id) do nothing;
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
for each row execute function handle_new_user();

-- ---------------------------------------------------------------------
-- 4. ADDRESSES
-- ---------------------------------------------------------------------
create table addresses (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references profiles(id) on delete cascade,
  label         text not null default 'Home',          -- Home / Work / Other
  recipient     text,
  phone         text,
  line1         text not null,
  line2         text,
  landmark      text,
  city          text,
  state         text,
  pincode       text,
  latitude      float8 not null,
  longitude     float8 not null,
  instructions  text,                                   -- delivery instructions
  is_default    boolean not null default false,
  created_at    timestamptz not null default now()
);
create index on addresses(user_id);

-- ---------------------------------------------------------------------
-- 5. SETTINGS (singleton rows)
-- ---------------------------------------------------------------------
create table store_settings (
  id                    boolean primary key default true check (id),  -- only one row
  store_name            text not null default 'My Store',
  store_latitude        float8 not null default 22.5726,
  store_longitude       float8 not null default 88.3639,
  store_address         text,
  delivery_radius_km    numeric(6,2) not null default 5,
  min_order_amount      numeric(10,2) not null default 99,
  delivery_charge       numeric(10,2) not null default 25,
  free_delivery_above   numeric(10,2) not null default 499,
  loyalty_earn_percent  numeric(5,2)  not null default 1,      -- % of order value as points
  loyalty_point_value   numeric(6,2)  not null default 1,      -- 1 point = Rs.1
  referral_reward       numeric(10,2) not null default 50,
  updated_at            timestamptz not null default now()
);
insert into store_settings default values on conflict do nothing;

create table food_settings (
  id           boolean primary key default true check (id),
  is_enabled   boolean not null default true,                   -- admin master switch
  opening_time time not null default '16:00',
  closing_time time not null default '22:00',
  timezone     text not null default 'Asia/Kolkata',
  updated_at   timestamptz not null default now()
);
insert into food_settings default values on conflict do nothing;

-- true only when switch is on AND current local time is inside the window
create or replace function is_food_open() returns boolean
language sql stable as $$
  select f.is_enabled and (
    case when f.opening_time <= f.closing_time
         then (now() at time zone f.timezone)::time between f.opening_time and f.closing_time
         else (now() at time zone f.timezone)::time >= f.opening_time
           or (now() at time zone f.timezone)::time <= f.closing_time end)
  from food_settings f limit 1;
$$;

-- ---------------------------------------------------------------------
-- 6. CATALOG
-- ---------------------------------------------------------------------
create table categories (
  id          uuid primary key default gen_random_uuid(),
  parent_id   uuid references categories(id) on delete set null,
  name        text not null,
  slug        text not null unique,
  image_url   text,
  is_food     boolean not null default false,
  sort_order  integer not null default 0,
  is_active   boolean not null default true,
  created_at  timestamptz not null default now()
);
create index on categories(parent_id);

create table products (
  id               uuid primary key default gen_random_uuid(),
  category_id      uuid not null references categories(id),
  name             text not null,
  slug             text not null unique,
  description      text,
  image_url        text,
  unit             text,                                        -- '500 g', '1 L', '6 pcs'
  mrp              numeric(10,2) not null check (mrp >= 0),
  sale_price       numeric(10,2) not null check (sale_price >= 0),
  stock_qty        integer not null default 0 check (stock_qty >= 0),
  low_stock_alert  integer not null default 5,
  is_food          boolean not null default false,
  is_veg           boolean,
  is_active        boolean not null default true,               -- availability toggle
  is_trending      boolean not null default false,
  sold_count       integer not null default 0,
  avg_rating       numeric(3,2) not null default 0,
  rating_count     integer not null default 0,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  check (sale_price <= mrp)
);
create trigger trg_products_upd before update on products for each row execute function set_updated_at();
create index on products(category_id);
create index on products(is_active, is_food);
create index products_name_search on products using gin (to_tsvector('simple', name || ' ' || coalesce(description,'')));

create table product_images (
  id          uuid primary key default gen_random_uuid(),
  product_id  uuid not null references products(id) on delete cascade,
  url         text not null,
  sort_order  integer not null default 0
);

create table banners (
  id         uuid primary key default gen_random_uuid(),
  title      text,
  image_url  text not null,
  link       text,
  starts_at  timestamptz,
  ends_at    timestamptz,
  is_active  boolean not null default true,
  sort_order integer not null default 0
);

-- ---------------------------------------------------------------------
-- 7. CART, WISHLIST, RECENTLY VIEWED
-- ---------------------------------------------------------------------
create table cart_items (
  user_id     uuid not null references profiles(id) on delete cascade,
  product_id  uuid not null references products(id) on delete cascade,
  quantity    integer not null check (quantity > 0),
  updated_at  timestamptz not null default now(),
  primary key (user_id, product_id)
);

create table wishlist (
  user_id     uuid not null references profiles(id) on delete cascade,
  product_id  uuid not null references products(id) on delete cascade,
  created_at  timestamptz not null default now(),
  primary key (user_id, product_id)
);

create table recently_viewed (
  user_id     uuid not null references profiles(id) on delete cascade,
  product_id  uuid not null references products(id) on delete cascade,
  viewed_at   timestamptz not null default now(),
  primary key (user_id, product_id)
);

-- ---------------------------------------------------------------------
-- 8. OFFERS & COUPONS
-- ---------------------------------------------------------------------
create table coupons (
  id                uuid primary key default gen_random_uuid(),
  code              text not null unique,                       -- WELCOME50, SAVE20 ...
  description       text,
  type              discount_type not null,
  value             numeric(10,2) not null default 0,           -- percent or flat amount
  min_order_value   numeric(10,2) not null default 0,
  max_discount      numeric(10,2),
  expires_at        timestamptz,
  max_usage_total   integer,
  max_usage_per_user integer not null default 1,
  used_count        integer not null default 0,
  first_order_only  boolean not null default false,
  product_id        uuid references products(id),                -- specific product offer
  category_id       uuid references categories(id),
  is_festival       boolean not null default false,
  is_active         boolean not null default true,
  created_at        timestamptz not null default now()
);

-- "selected customers only" coupons
create table coupon_customers (
  coupon_id  uuid not null references coupons(id) on delete cascade,
  user_id    uuid not null references profiles(id) on delete cascade,
  primary key (coupon_id, user_id)
);

-- ---------------------------------------------------------------------
-- 9. ORDERS
-- ---------------------------------------------------------------------
create sequence order_number_seq start 100001;

create table orders (
  id                 uuid primary key default gen_random_uuid(),
  order_number       text not null unique default ('QC' || nextval('order_number_seq')),
  user_id            uuid not null references profiles(id),
  address_id         uuid references addresses(id),
  -- snapshot of address so later edits never change history
  ship_name          text,
  ship_phone         text,
  ship_address       text not null,
  ship_latitude      float8 not null,
  ship_longitude     float8 not null,
  delivery_instructions text,
  is_food_order      boolean not null default false,
  status             order_status not null default 'placed',
  food_status        food_prep_status,
  subtotal           numeric(10,2) not null,
  discount_amount    numeric(10,2) not null default 0,
  delivery_fee       numeric(10,2) not null default 0,
  wallet_used        numeric(10,2) not null default 0,
  loyalty_used       integer not null default 0,
  total_amount       numeric(10,2) not null,
  coupon_id          uuid references coupons(id),
  coupon_code        text,
  payment_method     payment_method not null,
  payment_status     payment_status not null default 'unpaid',
  delivery_boy_id    uuid references profiles(id),
  eta_minutes        integer,
  cancel_reason      text,
  cancelled_by       uuid references profiles(id),
  placed_at          timestamptz not null default now(),
  delivered_at       timestamptz,
  updated_at         timestamptz not null default now()
);
create trigger trg_orders_upd before update on orders for each row execute function set_updated_at();
create index on orders(user_id, placed_at desc);
create index on orders(status);
create index on orders(delivery_boy_id, status);

create table order_items (
  id            uuid primary key default gen_random_uuid(),
  order_id      uuid not null references orders(id) on delete cascade,
  product_id    uuid not null references products(id),
  product_name  text not null,                                   -- snapshot
  image_url     text,
  unit_price    numeric(10,2) not null,
  mrp           numeric(10,2) not null,
  quantity      integer not null check (quantity > 0),
  line_total    numeric(10,2) not null
);
create index on order_items(order_id);

create table order_status_history (
  id         bigserial primary key,
  order_id   uuid not null references orders(id) on delete cascade,
  status     order_status not null,
  note       text,
  changed_by uuid references profiles(id),
  created_at timestamptz not null default now()
);
create index on order_status_history(order_id);

-- log every status change automatically (AFTER trigger so the order row exists)
create or replace function set_delivered_at() returns trigger
language plpgsql as $$
begin
  if new.status = 'delivered' and old.status <> 'delivered' then new.delivered_at = now(); end if;
  return new;
end $$;
create trigger trg_orders_delivered before update on orders for each row execute function set_delivered_at();
create or replace function log_order_status_after() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' or new.status is distinct from old.status then
    insert into order_status_history(order_id, status, changed_by) values (new.id, new.status, auth.uid());
  end if;
  return new;
end $$;
create trigger trg_orders_hist after insert or update on orders for each row execute function log_order_status_after();

-- ---------------------------------------------------------------------
-- 10. DELIVERY
-- ---------------------------------------------------------------------
create table delivery_boys (
  profile_id     uuid primary key references profiles(id) on delete cascade,
  vehicle_type   text,
  vehicle_number text,
  is_online      boolean not null default false,
  current_lat    float8,
  current_lng    float8,
  location_updated_at timestamptz,
  created_at     timestamptz not null default now()
);

create table delivery_assignments (
  id               uuid primary key default gen_random_uuid(),
  order_id         uuid not null references orders(id) on delete cascade,
  delivery_boy_id  uuid not null references profiles(id),
  assigned_by      uuid references profiles(id),               -- admin who assigned
  status           assignment_status not null default 'offered',
  reject_reason    text,
  created_at       timestamptz not null default now(),
  responded_at     timestamptz
);
create index on delivery_assignments(delivery_boy_id, status);
create unique index one_active_assignment_per_order
  on delivery_assignments(order_id) where status in ('offered','accepted');

-- live tracking breadcrumbs
create table delivery_location_pings (
  id               bigserial primary key,
  order_id         uuid not null references orders(id) on delete cascade,
  delivery_boy_id  uuid not null references profiles(id),
  latitude         float8 not null,
  longitude        float8 not null,
  created_at       timestamptz not null default now()
);
create index on delivery_location_pings(order_id, created_at desc);

-- daily earnings
create table delivery_earnings (
  id               uuid primary key default gen_random_uuid(),
  delivery_boy_id  uuid not null references profiles(id),
  order_id         uuid not null unique references orders(id),
  amount           numeric(10,2) not null,
  earned_on        date not null default current_date
);
create index on delivery_earnings(delivery_boy_id, earned_on);

-- ---------------------------------------------------------------------
-- 11. PAYMENTS & REFUNDS
-- ---------------------------------------------------------------------
create table payments (
  id                  uuid primary key default gen_random_uuid(),
  order_id            uuid not null references orders(id),
  user_id             uuid not null references profiles(id),
  method              payment_method not null,
  status              payment_status not null default 'unpaid',
  amount              numeric(10,2) not null,
  gateway_order_id    text,                                      -- e.g. Razorpay order_id
  gateway_payment_id  text,
  gateway_signature   text,
  raw_response        jsonb,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);
create trigger trg_payments_upd before update on payments for each row execute function set_updated_at();
create index on payments(order_id);
create unique index on payments(gateway_payment_id) where gateway_payment_id is not null;

create table refunds (
  id            uuid primary key default gen_random_uuid(),
  order_id      uuid not null references orders(id),
  payment_id    uuid references payments(id),
  user_id       uuid not null references profiles(id),
  amount        numeric(10,2) not null check (amount > 0),
  reason        text,
  status        refund_status not null default 'requested',
  to_wallet     boolean not null default false,
  gateway_refund_id text,
  handled_by    uuid references profiles(id),
  created_at    timestamptz not null default now(),
  processed_at  timestamptz
);

-- ---------------------------------------------------------------------
-- 12. COUPON USAGE / WALLET / LOYALTY / REFERRALS
-- ---------------------------------------------------------------------
create table coupon_usages (
  id         uuid primary key default gen_random_uuid(),
  coupon_id  uuid not null references coupons(id),
  user_id    uuid not null references profiles(id),
  order_id   uuid not null references orders(id),
  discount   numeric(10,2) not null,
  used_at    timestamptz not null default now()
);
create index on coupon_usages(coupon_id, user_id);

create table wallet_transactions (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references profiles(id),
  type        wallet_txn_type not null,
  amount      numeric(10,2) not null check (amount > 0),
  reason      text,                                              -- refund, referral, order, topup
  order_id    uuid references orders(id),
  created_at  timestamptz not null default now()
);
create index on wallet_transactions(user_id, created_at desc);

create table loyalty_transactions (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references profiles(id),
  points      integer not null,                                  -- + earn / - redeem
  reason      text,
  order_id    uuid references orders(id),
  created_at  timestamptz not null default now()
);

create table referrals (
  id            uuid primary key default gen_random_uuid(),
  referrer_id   uuid not null references profiles(id),
  referred_id   uuid not null unique references profiles(id),
  rewarded      boolean not null default false,
  created_at    timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- 13. REVIEWS
-- ---------------------------------------------------------------------
create table reviews (
  id          uuid primary key default gen_random_uuid(),
  product_id  uuid not null references products(id) on delete cascade,
  user_id     uuid not null references profiles(id) on delete cascade,
  order_id    uuid references orders(id),
  rating      smallint not null check (rating between 1 and 5),
  comment     text,
  created_at  timestamptz not null default now(),
  unique (product_id, user_id)
);

create or replace function refresh_product_rating() returns trigger
language plpgsql security definer set search_path = public as $$
declare pid uuid := coalesce(new.product_id, old.product_id);
begin
  update products set
    avg_rating   = coalesce((select round(avg(rating)::numeric,2) from reviews where product_id = pid),0),
    rating_count = (select count(*) from reviews where product_id = pid)
  where id = pid;
  return null;
end $$;
create trigger trg_reviews_rating after insert or update or delete on reviews
for each row execute function refresh_product_rating();

-- ---------------------------------------------------------------------
-- 14. NOTIFICATIONS, SUPPORT, AUDIT
-- ---------------------------------------------------------------------
create table notifications (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references profiles(id) on delete cascade,
  title       text not null,
  body        text,
  type        text,                                              -- order_update, offer, low_stock ...
  order_id    uuid references orders(id),
  is_read     boolean not null default false,
  push_sent   boolean not null default false,
  sms_sent    boolean not null default false,
  whatsapp_sent boolean not null default false,
  created_at  timestamptz not null default now()
);
create index on notifications(user_id, created_at desc);

create table support_tickets (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references profiles(id),
  order_id    uuid references orders(id),
  subject     text not null,
  status      ticket_status not null default 'open',
  assigned_to uuid references profiles(id),
  created_at  timestamptz not null default now()
);
create table ticket_messages (
  id         uuid primary key default gen_random_uuid(),
  ticket_id  uuid not null references support_tickets(id) on delete cascade,
  sender_id  uuid not null references profiles(id),
  message    text not null,
  created_at timestamptz not null default now()
);

create table audit_logs (
  id         bigserial primary key,
  actor_id   uuid references profiles(id),
  action     text not null,
  table_name text,
  record_id  text,
  details    jsonb,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- 15. BUSINESS RULES (DB-side, tamper-proof)
-- ---------------------------------------------------------------------

-- block food orders outside the food window
create or replace function enforce_food_window() returns trigger
language plpgsql as $$
begin
  if new.is_food_order and not is_food_open() then
    raise exception 'Food section is currently closed';
  end if;
  if new.is_food_order and new.food_status is null then new.food_status = 'received'; end if;
  return new;
end $$;
create trigger trg_orders_food_window before insert on orders
for each row execute function enforce_food_window();

-- reduce stock when an order item is inserted; reject if insufficient
create or replace function reduce_stock() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update products
     set stock_qty = stock_qty - new.quantity,
         sold_count = sold_count + new.quantity
   where id = new.product_id and stock_qty >= new.quantity;
  if not found then raise exception 'Insufficient stock for product %', new.product_name; end if;
  return new;
end $$;
create trigger trg_order_items_stock before insert on order_items
for each row execute function reduce_stock();

-- restore stock when an order is cancelled
create or replace function restore_stock_on_cancel() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'cancelled' and old.status <> 'cancelled' then
    update products p set stock_qty = p.stock_qty + oi.quantity, sold_count = greatest(0, p.sold_count - oi.quantity)
      from order_items oi where oi.order_id = new.id and oi.product_id = p.id;
  end if;
  return new;
end $$;
create trigger trg_orders_restore_stock after update on orders
for each row execute function restore_stock_on_cancel();

-- low-stock alert to all staff
create or replace function low_stock_notify() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.stock_qty <= new.low_stock_alert and old.stock_qty > old.low_stock_alert then
    insert into notifications(user_id, title, body, type)
    select id, 'Low stock alert', new.name || ' has only ' || new.stock_qty || ' left', 'low_stock'
      from profiles where role in ('admin','manager');
  end if;
  return new;
end $$;
create trigger trg_products_low_stock after update of stock_qty on products
for each row execute function low_stock_notify();

-- notify admins of a new order
create or replace function notify_admin_new_order() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into notifications(user_id, title, body, type, order_id)
  select id, 'New order ' || new.order_number, 'Total Rs.' || new.total_amount, 'new_order', new.id
    from profiles where role in ('admin','manager');
  return new;
end $$;
create trigger trg_orders_notify_admin after insert on orders
for each row execute function notify_admin_new_order();

-- notify customer on each status change
create or replace function notify_customer_status() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status is distinct from old.status then
    insert into notifications(user_id, title, body, type, order_id)
    values (new.user_id, 'Order ' || new.order_number,
            'Status: ' || replace(new.status::text,'_',' '), 'order_update', new.id);
  end if;
  return new;
end $$;
create trigger trg_orders_notify_customer after update on orders
for each row execute function notify_customer_status();

-- keep delivery boy denormalised on the order when admin assigns / boy accepts
create or replace function sync_assignment() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'accepted' then
    update orders set delivery_boy_id = new.delivery_boy_id, status = 'delivery_assigned'
     where id = new.order_id and status in ('ready_for_pickup','confirmed','preparing');
    new.responded_at = now();
  elsif new.status in ('rejected','cancelled') then
    new.responded_at = now();
  end if;
  return new;
end $$;
create trigger trg_assignment_sync before update on delivery_assignments
for each row execute function sync_assignment();

-- notify delivery boy when assigned
create or replace function notify_boy_assigned() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into notifications(user_id, title, body, type, order_id)
  values (new.delivery_boy_id, 'New delivery assigned', 'Open the app to accept', 'delivery_assigned', new.order_id);
  return new;
end $$;
create trigger trg_assignment_notify after insert on delivery_assignments
for each row execute function notify_boy_assigned();

-- ---------------------------------------------------------------------
-- 16. REALTIME
-- ---------------------------------------------------------------------
alter publication supabase_realtime add table
  orders, order_status_history, delivery_assignments, delivery_boys,
  delivery_location_pings, notifications, products, food_settings;

-- ---------------------------------------------------------------------
-- 17. ROW LEVEL SECURITY
-- ---------------------------------------------------------------------
alter table profiles              enable row level security;
alter table addresses             enable row level security;
alter table store_settings        enable row level security;
alter table food_settings         enable row level security;
alter table categories            enable row level security;
alter table products              enable row level security;
alter table product_images        enable row level security;
alter table banners               enable row level security;
alter table cart_items            enable row level security;
alter table wishlist              enable row level security;
alter table recently_viewed       enable row level security;
alter table coupons               enable row level security;
alter table coupon_customers      enable row level security;
alter table coupon_usages         enable row level security;
alter table orders                enable row level security;
alter table order_items           enable row level security;
alter table order_status_history  enable row level security;
alter table delivery_boys         enable row level security;
alter table delivery_assignments  enable row level security;
alter table delivery_location_pings enable row level security;
alter table delivery_earnings     enable row level security;
alter table payments              enable row level security;
alter table refunds               enable row level security;
alter table wallet_transactions   enable row level security;
alter table loyalty_transactions  enable row level security;
alter table referrals             enable row level security;
alter table reviews               enable row level security;
alter table notifications         enable row level security;
alter table support_tickets       enable row level security;
alter table ticket_messages       enable row level security;
alter table audit_logs            enable row level security;
alter table role_permissions      enable row level security;

-- profiles: own row (cannot change own role / balances), staff see all
create policy profiles_self_read   on profiles for select using (id = auth.uid() or is_staff());
create policy profiles_self_update on profiles for update using (id = auth.uid())
  with check (id = auth.uid()
    and role = (select role from profiles where id = auth.uid())
    and wallet_balance = (select wallet_balance from profiles where id = auth.uid())
    and loyalty_points = (select loyalty_points from profiles where id = auth.uid()));
create policy profiles_admin_all   on profiles for all using (is_admin()) with check (is_admin());
-- delivery boy may read the name/phone of customers on their orders
create policy profiles_boy_reads_customer on profiles for select using (
  exists(select 1 from orders o where o.user_id = profiles.id and o.delivery_boy_id = auth.uid()));

-- public catalog (read), staff write
create policy cat_read   on categories    for select using (is_active or is_staff());
create policy cat_write  on categories    for all using (is_staff()) with check (is_staff());
create policy prod_read  on products      for select using (is_active or is_staff());
create policy prod_write on products      for all using (is_staff()) with check (is_staff());
create policy pimg_read  on product_images for select using (true);
create policy pimg_write on product_images for all using (is_staff()) with check (is_staff());
create policy ban_read   on banners       for select using (is_active or is_staff());
create policy ban_write  on banners       for all using (is_staff()) with check (is_staff());
create policy set_read   on store_settings for select using (true);
create policy set_write  on store_settings for all using (is_admin()) with check (is_admin());
create policy food_read  on food_settings  for select using (true);
create policy food_write on food_settings  for all using (is_admin()) with check (is_admin());

-- own-data tables
create policy addr_own   on addresses       for all using (user_id = auth.uid() or is_staff()) with check (user_id = auth.uid());
create policy cart_own   on cart_items      for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy wish_own   on wishlist        for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy rv_own     on recently_viewed for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy notif_own  on notifications   for select using (user_id = auth.uid());
create policy notif_mark on notifications   for update using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy wallet_own on wallet_transactions  for select using (user_id = auth.uid() or is_staff());
create policy loyal_own  on loyalty_transactions for select using (user_id = auth.uid() or is_staff());
create policy ref_own    on referrals       for select using (referrer_id = auth.uid() or referred_id = auth.uid() or is_staff());

-- reviews
create policy rev_read   on reviews for select using (true);
create policy rev_write  on reviews for insert with check (user_id = auth.uid());
create policy rev_edit   on reviews for update using (user_id = auth.uid());
create policy rev_del    on reviews for delete using (user_id = auth.uid() or is_staff());

-- coupons: customers can read active coupons; only admin writes
create policy cpn_read   on coupons for select using (is_active or is_staff());
create policy cpn_write  on coupons for all using (is_admin()) with check (is_admin());
create policy cpnc_read  on coupon_customers for select using (user_id = auth.uid() or is_staff());
create policy cpnc_write on coupon_customers for all using (is_admin()) with check (is_admin());
create policy cpnu_read  on coupon_usages for select using (user_id = auth.uid() or is_staff());

-- orders: customer sees own, staff all, delivery boy only assigned
-- NOTE: inserts go through the place_order() server function / API (service role),
-- so that prices, stock, coupon and totals are computed on the server, not by the client.
create policy ord_customer on orders for select using (user_id = auth.uid());
create policy ord_staff    on orders for all    using (is_staff()) with check (is_staff());
create policy ord_boy_read on orders for select using (delivery_boy_id = auth.uid());
create policy ord_boy_upd  on orders for update using (delivery_boy_id = auth.uid())
  with check (delivery_boy_id = auth.uid() and status in ('picked_up','out_for_delivery','delivered'));

create policy oi_read on order_items for select using (
  exists(select 1 from orders o where o.id = order_id
         and (o.user_id = auth.uid() or o.delivery_boy_id = auth.uid() or is_staff())));
create policy osh_read on order_status_history for select using (
  exists(select 1 from orders o where o.id = order_id
         and (o.user_id = auth.uid() or o.delivery_boy_id = auth.uid() or is_staff())));

-- delivery
create policy db_self    on delivery_boys for select using (profile_id = auth.uid() or is_staff());
create policy db_self_up on delivery_boys for update using (profile_id = auth.uid()) with check (profile_id = auth.uid());
create policy db_admin   on delivery_boys for all using (is_admin()) with check (is_admin());
-- customer may see boy's live location only for their own active order
create policy db_customer_track on delivery_boys for select using (
  exists(select 1 from orders o where o.delivery_boy_id = delivery_boys.profile_id
         and o.user_id = auth.uid() and o.status in ('delivery_assigned','picked_up','out_for_delivery')));

create policy da_boy_read on delivery_assignments for select using (delivery_boy_id = auth.uid() or is_staff());
create policy da_boy_resp on delivery_assignments for update using (delivery_boy_id = auth.uid())
  with check (delivery_boy_id = auth.uid() and status in ('accepted','rejected','completed'));
create policy da_staff    on delivery_assignments for all using (is_staff()) with check (is_staff());

create policy ping_insert on delivery_location_pings for insert with check (delivery_boy_id = auth.uid());
create policy ping_read   on delivery_location_pings for select using (
  delivery_boy_id = auth.uid() or is_staff() or
  exists(select 1 from orders o where o.id = order_id and o.user_id = auth.uid()));

create policy earn_read on delivery_earnings for select using (delivery_boy_id = auth.uid() or is_staff());

-- payments / refunds (writes only via server with service role + gateway webhook)
create policy pay_read  on payments for select using (user_id = auth.uid() or is_staff());
create policy ref_read2 on refunds  for select using (user_id = auth.uid() or is_staff());
create policy ref_req   on refunds  for insert with check (user_id = auth.uid() and status = 'requested');
create policy ref_staff on refunds  for update using (is_staff());

-- support
create policy tk_own  on support_tickets for select using (user_id = auth.uid() or is_staff());
create policy tk_new  on support_tickets for insert with check (user_id = auth.uid());
create policy tk_staff on support_tickets for update using (is_staff());
create policy tm_read on ticket_messages for select using (
  exists(select 1 from support_tickets t where t.id = ticket_id and (t.user_id = auth.uid() or is_staff())));
create policy tm_write on ticket_messages for insert with check (
  sender_id = auth.uid() and exists(select 1 from support_tickets t where t.id = ticket_id and (t.user_id = auth.uid() or is_staff())));

create policy audit_read on audit_logs for select using (is_admin());
create policy perm_read  on role_permissions for select using (is_staff());
create policy perm_write on role_permissions for all using (is_admin()) with check (is_admin());

-- ---------------------------------------------------------------------
-- 18. SEED DATA
-- ---------------------------------------------------------------------
insert into categories(name, slug, is_food, sort_order) values
 ('Grocery & Daily Needs','grocery',false,1),
 ('Fruits & Vegetables','fruits-vegetables',false,2),
 ('Dairy Products','dairy',false,3),
 ('Snacks & Beverages','snacks-beverages',false,4),
 ('Personal Care','personal-care',false,5),
 ('Household Items','household',false,6),
 ('Bakery Products','bakery',false,7),
 ('Burger','burger',true,20),
 ('Pizza','pizza',true,21),
 ('Chowmein','chowmein',true,22),
 ('Rolls','rolls',true,23),
 ('Momo','momo',true,24),
 ('Biriyani','biriyani',true,25),
 ('Fast Food Snacks','food-snacks',true,26),
 ('Tea & Coffee','tea-coffee',true,27),
 ('Cold Drinks','cold-drinks',true,28)
on conflict do nothing;

insert into role_permissions(role, permission) values
 ('admin','*'),
 ('manager','products.write'),('manager','orders.manage'),('manager','delivery.assign'),
 ('support','orders.read'),('support','tickets.manage')
on conflict do nothing;

-- After your first login, promote yourself:
--   update profiles set role = 'admin' where phone = '<your phone>';
