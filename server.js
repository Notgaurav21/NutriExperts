const path = require('path');
const fs = require('fs');
require('dotenv').config({
  path: fs.existsSync(path.join(__dirname, '.env.local'))
    ? path.join(__dirname, '.env.local')
    : path.join(__dirname, '.env')
});
const express = require('express');
const cors = require('cors');
const cookieParser = require('cookie-parser');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { pool, ensureSchema } = require('./db/pool');

const app = express();
const PORT = Number(process.env.PORT || 3000);
const JWT_SECRET = process.env.JWT_SECRET || 'dev-only-change-in-production';
const COOKIE_NAME = 'ne_token';

app.use(cors({ origin: true, credentials: true }));
app.use(express.json());
app.use(cookieParser());
app.use(express.static(path.join(__dirname)));

function requireDb(req, res, next) {
  if (!pool) {
    return res.status(503).json({
      error: 'Database not configured. Set DATABASE_URL in environment variables.'
    });
  }
  next();
}

function getAuthPayload(req) {
  const token = req.cookies[COOKIE_NAME];
  if (!token) return null;
  try {
    return jwt.verify(token, JWT_SECRET);
  } catch (err) {
    return null;
  }
}

function requireAuth(req, res, next) {
  const payload = getAuthPayload(req);
  if (!payload || !payload.userId) {
    return res.status(401).json({ error: 'Authentication required' });
  }
  req.user = payload;
  next();
}

function setAuthCookie(res, user) {
  const token = jwt.sign(
    { userId: user.id, email: user.email },
    JWT_SECRET,
    { expiresIn: '14d' }
  );
  res.cookie(COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    maxAge: 14 * 24 * 60 * 60 * 1000
  });
}

/* ---------- Health Check ---------- */
app.get('/api/health', async (req, res) => {
  if (!pool) {
    return res.status(503).json({ ok: false, db: 'missing DATABASE_URL' });
  }
  try {
    await pool.query('SELECT 1');
    res.json({ ok: true, db: 'connected' });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

/* ---------- Auth Endpoints ---------- */
app.post('/api/auth/signup', requireDb, async (req, res) => {
  const { name, email, phone, password, goal, startWeight, targetWeight } = req.body || {};
  if (!name || !email || !phone || !password || password.length < 6) {
    return res.status(400).json({ error: 'Name, email, phone, and password (6+ chars) are required.' });
  }

  const normalizedEmail = String(email).trim().toLowerCase();
  const client = await pool.connect();

  try {
    await client.query('BEGIN');
    const existing = await client.query('SELECT id FROM users WHERE email = $1', [normalizedEmail]);
    if (existing.rows.length > 0) {
      await client.query('ROLLBACK');
      return res.status(409).json({ error: 'An account with this email already exists.' });
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const userResult = await client.query(
      `INSERT INTO users (name, email, phone, password_hash, goal, start_weight, target_weight)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING id, name, email, phone, goal, start_weight, target_weight, created_at`,
      [
        name.trim(),
        normalizedEmail,
        phone.trim(),
        passwordHash,
        goal || 'Weight Management',
        startWeight ? Number(startWeight) : null,
        targetWeight ? Number(targetWeight) : null
      ]
    );

    const user = userResult.rows[0];
    if (user.start_weight) {
      await client.query(
        `INSERT INTO checkins (user_id, weight_kg, water_litres, adherence, note)
         VALUES ($1, $2, 2.5, 'Starting baseline', 'Account created')`,
        [user.id, user.start_weight]
      );
    }

    await client.query('COMMIT');
    setAuthCookie(res, user);
    res.status(201).json({ user });
  } catch (err) {
    await client.query('ROLLBACK');
    res.status(500).json({ error: 'Failed to create account.' });
  } finally {
    client.release();
  }
});

app.post('/api/auth/login', requireDb, async (req, res) => {
  const { email, password } = req.body || {};
  if (!email || !password) {
    return res.status(400).json({ error: 'Email and password are required.' });
  }

  const normalizedEmail = String(email).trim().toLowerCase();
  try {
    const result = await pool.query('SELECT * FROM users WHERE email = $1', [normalizedEmail]);
    const user = result.rows[0];
    if (!user) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    const valid = await bcrypt.compare(password, user.password_hash);
    if (!valid) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    setAuthCookie(res, user);
    delete user.password_hash;
    res.json({ user });
  } catch (err) {
    res.status(500).json({ error: 'Failed to sign in.' });
  }
});

app.post('/api/auth/logout', (req, res) => {
  res.clearCookie(COOKIE_NAME);
  res.json({ ok: true });
});

app.get('/api/auth/me', requireDb, async (req, res) => {
  const payload = getAuthPayload(req);
  if (!payload) {
    return res.json({ user: null });
  }
  try {
    const result = await pool.query(
      'SELECT id, name, email, phone, goal, start_weight, target_weight, created_at FROM users WHERE id = $1',
      [payload.userId]
    );
    res.json({ user: result.rows[0] || null });
  } catch (err) {
    res.status(500).json({ error: 'Failed to load profile.' });
  }
});

/* ---------- Orders & Cart Checkout Endpoints ---------- */
app.get('/api/orders', requireDb, requireAuth, async (req, res) => {
  try {
    const ordersRes = await pool.query(
      `SELECT * FROM orders
       WHERE user_id = $1 OR customer_email = $2
       ORDER BY created_at DESC`,
      [req.user.userId, req.user.email]
    );

    const orders = ordersRes.rows;
    if (orders.length > 0) {
      const orderIds = orders.map((o) => o.id);
      const itemsRes = await pool.query(
        'SELECT * FROM order_items WHERE order_id = ANY($1::int[])',
        [orderIds]
      );
      const byOrder = {};
      for (const item of itemsRes.rows) {
        if (!byOrder[item.order_id]) byOrder[item.order_id] = [];
        byOrder[item.order_id].push(item);
      }
      for (const o of orders) {
        o.items = byOrder[o.id] || [];
      }
    }

    res.json({ orders });
  } catch (err) {
    res.status(500).json({ error: 'Failed to load orders.' });
  }
});

app.post('/api/orders', requireDb, async (req, res) => {
  const { customerName, customerPhone, customerEmail, notes, items } = req.body || {};
  if (!customerName || !customerPhone || !Array.isArray(items) || items.length === 0) {
    return res.status(400).json({ error: 'Customer name, phone, and at least one item are required.' });
  }

  const payload = getAuthPayload(req);
  const totalInr = items.reduce((sum, it) => sum + (Number(it.price) * Number(it.qty || 1)), 0);
  const orderCode = 'NE-' + String(Date.now()).slice(-6);
  const client = await pool.connect();

  try {
    await client.query('BEGIN');
    const orderRes = await client.query(
      `INSERT INTO orders (order_code, user_id, customer_name, customer_phone, customer_email, notes, total_inr)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING *`,
      [
        orderCode,
        payload ? payload.userId : null,
        customerName.trim(),
        customerPhone.trim(),
        customerEmail ? customerEmail.trim().toLowerCase() : (payload ? payload.email : null),
        notes ? notes.trim() : null,
        Math.round(totalInr)
      ]
    );

    const order = orderRes.rows[0];
    for (const it of items) {
      await client.query(
        `INSERT INTO order_items (order_id, item_id, item_name, category, variant, unit_price_inr, quantity)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [
          order.id,
          String(it.id || 'item'),
          String(it.name || 'NutriExperts Item'),
          String(it.category || 'Product'),
          String(it.variant || 'Standard'),
          Math.round(Number(it.price || 0)),
          Math.max(1, parseInt(it.qty || 1, 10))
        ]
      );
    }

    await client.query('COMMIT');
    res.status(201).json({ order });
  } catch (err) {
    await client.query('ROLLBACK');
    res.status(500).json({ error: 'Failed to place order.' });
  } finally {
    client.release();
  }
});

/* ---------- Weight & Habit Check-Ins ---------- */
app.get('/api/checkins', requireDb, requireAuth, async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT id, TO_CHAR(checkin_date, 'YYYY-MM-DD') AS date, weight_kg, water_litres, adherence, note
       FROM checkins
       WHERE user_id = $1
       ORDER BY checkin_date DESC, id DESC`,
      [req.user.userId]
    );
    res.json({ checkins: result.rows });
  } catch (err) {
    res.status(500).json({ error: 'Failed to load check-ins.' });
  }
});

app.post('/api/checkins', requireDb, requireAuth, async (req, res) => {
  const { weight, water, adherence, note } = req.body || {};
  if (!weight || Number(weight) <= 0) {
    return res.status(400).json({ error: 'Valid weight in kg is required.' });
  }

  try {
    const result = await pool.query(
      `INSERT INTO checkins (user_id, weight_kg, water_litres, adherence, note)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, TO_CHAR(checkin_date, 'YYYY-MM-DD') AS date, weight_kg, water_litres, adherence, note`,
      [
        req.user.userId,
        Number(weight),
        Number(water || 2.5),
        adherence || 'Followed full plan',
        note ? note.trim() : null
      ]
    );
    res.status(201).json({ checkin: result.rows[0] });
  } catch (err) {
    res.status(500).json({ error: 'Failed to save check-in.' });
  }
});

app.delete('/api/checkins/:id', requireDb, requireAuth, async (req, res) => {
  try {
    await pool.query('DELETE FROM checkins WHERE id = $1 AND user_id = $2', [
      Number(req.params.id),
      req.user.userId
    ]);
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: 'Failed to delete check-in.' });
  }
});

/* ---------- Consultations ---------- */
app.post('/api/consultations', requireDb, async (req, res) => {
  const { name, phone, email, interest, date, time, message } = req.body || {};
  if (!name || !phone) {
    return res.status(400).json({ error: 'Name and phone are required.' });
  }

  try {
    const result = await pool.query(
      `INSERT INTO consultations (name, phone, email, interest, preferred_date, preferred_time, goal_notes)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING id, created_at`,
      [name.trim(), phone.trim(), email || null, interest || null, date || null, time || null, message || null]
    );
    res.status(201).json({ consultation: result.rows[0] });
  } catch (err) {
    res.status(500).json({ error: 'Failed to save consultation request.' });
  }
});

/* ---------- Item reviews ---------- */
const reviewItems = new Set(['prod-1', 'plan-weight', 'plan-clinical', 'plan-sports', 'plan-maternal']);

app.get('/api/reviews/:itemId', requireDb, async (req, res) => {
  if (!reviewItems.has(req.params.itemId)) return res.status(404).json({ error: 'Item not found.' });
  try {
    const result = await pool.query(
      `SELECT r.id, r.rating, r.body, r.created_at, split_part(u.name, ' ', 1) AS name
       FROM item_reviews r JOIN users u ON u.id = r.user_id
       WHERE r.item_id = $1 ORDER BY r.created_at DESC`, [req.params.itemId]);
    res.json({ reviews: result.rows });
  } catch (err) {
    res.status(500).json({ error: 'Could not load reviews.' });
  }
});

app.post('/api/reviews/:itemId', requireDb, requireAuth, async (req, res) => {
  const rating = Number(req.body?.rating);
  const body = typeof req.body?.body === 'string' ? req.body.body.trim() : '';
  if (!reviewItems.has(req.params.itemId)) return res.status(404).json({ error: 'Item not found.' });
  if (!Number.isInteger(rating) || rating < 1 || rating > 5 || !body || body.length > 1500) {
    return res.status(400).json({ error: 'Choose a rating and enter a review of up to 1500 characters.' });
  }
  try {
    await pool.query(
      `INSERT INTO item_reviews (item_id, user_id, rating, body) VALUES ($1, $2, $3, $4)
       ON CONFLICT (item_id, user_id) DO UPDATE SET rating = EXCLUDED.rating, body = EXCLUDED.body, created_at = NOW()`,
      [req.params.itemId, req.user.userId, rating, body]);
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: 'Could not save your review.' });
  }
});

/* ---------- Startup ---------- */
ensureSchema()
  .then(() => {
    app.listen(PORT, () => {
      console.log(`NutriExperts server running on port ${PORT}`);
    });
  })
  .catch((err) => {
    console.error('Database initialization warning:', err.message);
    app.listen(PORT, () => {
      console.log(`NutriExperts server running on port ${PORT} (DB check failed)`);
    });
  });
