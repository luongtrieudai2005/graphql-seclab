import pg from 'pg';
import { hashPassword } from './auth.js';

const { Pool } = pg;

export const pool = new Pool({ connectionString: process.env.DATABASE_URL });

const ORGS = [
  { id: 1, name: 'Acme Corp', billingSecret: 'acme-billing-key-123', privateData: 'Acme internal data' },
  { id: 2, name: 'Globex Inc', billingSecret: 'FLAG{nested_field_authorization}', privateData: 'FLAG{mass_assignment_org_switch}' },
];

const USERS = [
  { id: 1, username: 'admin', email: 'admin@acme-saas.test', password: 'Adm1n!2026', role: 'platform_admin', orgId: 2, mfa: false, otp: null, inbox: 'FLAG{predictable_password_reset_token}' },
  { id: 2, username: 'alice', email: 'alice@acme-saas.test', password: 'alice123', role: 'member', orgId: 1, mfa: true, otp: '9137', inbox: 'FLAG{mfa_alias_batching}' },
  { id: 3, username: 'bob', email: 'bob@acme-saas.test', password: 'bob123', role: 'member', orgId: 1, mfa: false, otp: null, inbox: 'bob inbox' },
  { id: 4, username: 'dave', email: 'dave@globex.test', password: 'dave123', role: 'member', orgId: 2, mfa: false, otp: null, inbox: 'dave inbox' },
];

async function connectWithRetry() {
  for (let attempt = 1; attempt <= 30; attempt++) {
    try {
      await pool.query('SELECT 1');
      return;
    } catch (err) {
      if (attempt === 30) throw err;
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }
  }
}

export async function initDb() {
  await connectWithRetry();

  await pool.query(`
    CREATE TABLE IF NOT EXISTS organizations (
      id SERIAL PRIMARY KEY,
      name TEXT NOT NULL,
      billing_secret TEXT,
      private_data TEXT
    );
    CREATE TABLE IF NOT EXISTS users (
      id SERIAL PRIMARY KEY,
      username TEXT UNIQUE NOT NULL,
      email TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'member',
      org_id INTEGER NOT NULL REFERENCES organizations(id),
      mfa_enabled BOOLEAN NOT NULL DEFAULT false,
      otp TEXT,
      inbox_note TEXT,
      wallet_balance INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS projects (
      id SERIAL PRIMARY KEY,
      name TEXT NOT NULL,
      org_id INTEGER NOT NULL REFERENCES organizations(id),
      secret_notes TEXT
    );
    CREATE TABLE IF NOT EXISTS invoices (
      id SERIAL PRIMARY KEY,
      amount INTEGER NOT NULL,
      memo TEXT,
      org_id INTEGER NOT NULL REFERENCES organizations(id)
    );
    CREATE TABLE IF NOT EXISTS coupons (
      code TEXT PRIMARY KEY,
      value INTEGER NOT NULL,
      redeemed BOOLEAN NOT NULL DEFAULT false
    );
    CREATE TABLE IF NOT EXISTS feature_flags (
      name TEXT PRIMARY KEY,
      value BOOLEAN NOT NULL DEFAULT false
    );
  `);

  const { rows } = await pool.query('SELECT COUNT(*)::int AS count FROM users');
  if (rows[0].count > 0) return;

  for (const o of ORGS) {
    await pool.query('INSERT INTO organizations (id, name, billing_secret, private_data) VALUES ($1,$2,$3,$4)', [o.id, o.name, o.billingSecret, o.privateData]);
  }
  for (const u of USERS) {
    await pool.query(
      `INSERT INTO users (id, username, email, password_hash, role, org_id, mfa_enabled, otp, inbox_note)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
      [u.id, u.username, u.email, hashPassword(u.password), u.role, u.orgId, u.mfa, u.otp, u.inbox]
    );
  }
  await pool.query(`INSERT INTO projects (id, name, org_id, secret_notes) VALUES
    (1, 'Website revamp', 1, 'Nothing sensitive here'),
    (2, 'Project Nightfall', 2, 'FLAG{cross_tenant_bola}')`);
  await pool.query(`INSERT INTO invoices (id, amount, memo, org_id) VALUES
    (1, 1200, 'Q4 hosting', 1),
    (2, 9999, 'FLAG{relay_node_enumeration}', 2)`);
  await pool.query("INSERT INTO coupons (code, value, redeemed) VALUES ('WELCOME100', 100, false)");
  await pool.query("INSERT INTO feature_flags (name, value) VALUES ('beta_dashboard', false)");

  await pool.query("SELECT setval('organizations_id_seq', (SELECT MAX(id) FROM organizations))");
  await pool.query("SELECT setval('users_id_seq', (SELECT MAX(id) FROM users))");
  await pool.query("SELECT setval('projects_id_seq', (SELECT MAX(id) FROM projects))");
  await pool.query("SELECT setval('invoices_id_seq', (SELECT MAX(id) FROM invoices))");
}

export async function findUserById(id) {
  const { rows } = await pool.query('SELECT * FROM users WHERE id = $1', [Number(id)]);
  return rows[0] || null;
}

export async function findUserByEmail(email) {
  const { rows } = await pool.query('SELECT * FROM users WHERE email = $1', [String(email)]);
  return rows[0] || null;
}
