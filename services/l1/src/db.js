import pg from 'pg';
import { hashPassword } from './auth.js';

const { Pool } = pg;

export const pool = new Pool({ connectionString: process.env.DATABASE_URL });

const USERS = [
  {
    id: 1,
    username: 'admin',
    email: 'admin@acme.test',
    password: 'Sup3rS3cret!',
    role: 'admin',
    apiKey: 'FLAG{idor_admin_user_object}',
    mfa: false,
    otp: null,
    privateNote: 'Admin personal note: rotate the signing key every quarter.',
    vaultCode: 'FLAG{jwt_alg_none_forgery}',
  },
  {
    id: 2,
    username: 'alice',
    email: 'alice@acme.test',
    password: 'alice123',
    role: 'user',
    apiKey: 'alice-api-key-7f3c',
    mfa: true,
    otp: '4821',
    privateNote: 'FLAG{alias_batching_otp_bruteforce}',
    vaultCode: null,
  },
  {
    id: 3,
    username: 'bob',
    email: 'bob@acme.test',
    password: 'bob123',
    role: 'user',
    apiKey: 'bob-api-key-91ab',
    mfa: false,
    otp: null,
    privateNote: 'Bob private note.',
    vaultCode: null,
  },
];

const POSTS = [
  { id: 1, title: 'Welcome to Acme', body: 'Our brand new API is live. Feedback welcome!', authorId: 1 },
  { id: 2, title: 'Q4 roadmap', body: 'Reports, exports and a shiny admin dashboard are coming.', authorId: 1 },
  { id: 3, title: 'Alice notes', body: 'Testing the new GraphQL endpoint.', authorId: 2 },
  { id: 4, title: 'Bob notes', body: 'Remember to rotate API keys.', authorId: 3 },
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
    CREATE TABLE IF NOT EXISTS users (
      id SERIAL PRIMARY KEY,
      username TEXT UNIQUE NOT NULL,
      email TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'user',
      api_key TEXT,
      mfa_enabled BOOLEAN NOT NULL DEFAULT false,
      otp TEXT,
      private_note TEXT,
      vault_code TEXT
    );
    CREATE TABLE IF NOT EXISTS posts (
      id SERIAL PRIMARY KEY,
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      author_id INTEGER NOT NULL REFERENCES users(id)
    );
    CREATE TABLE IF NOT EXISTS secrets (
      id SERIAL PRIMARY KEY,
      name TEXT NOT NULL,
      value TEXT NOT NULL
    );
  `);

  const { rows } = await pool.query('SELECT COUNT(*)::int AS count FROM users');
  if (rows[0].count > 0) return;

  for (const u of USERS) {
    await pool.query(
      `INSERT INTO users (id, username, email, password_hash, role, api_key, mfa_enabled, otp, private_note, vault_code)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
      [u.id, u.username, u.email, hashPassword(u.password), u.role, u.apiKey, u.mfa, u.otp, u.privateNote, u.vaultCode]
    );
  }
  for (const p of POSTS) {
    await pool.query('INSERT INTO posts (id, title, body, author_id) VALUES ($1,$2,$3,$4)', [p.id, p.title, p.body, p.authorId]);
  }
  await pool.query(
    `INSERT INTO secrets (name, value) VALUES
      ('sqli_flag', 'FLAG{sqli_union_secrets}'),
      ('stripe_secret_key', 'sk_live_dummy_not_real')`
  );
  await pool.query("SELECT setval('users_id_seq', (SELECT MAX(id) FROM users))");
  await pool.query("SELECT setval('posts_id_seq', (SELECT MAX(id) FROM posts))");
}

export async function findUserById(id) {
  const { rows } = await pool.query('SELECT * FROM users WHERE id = $1', [Number(id)]);
  return rows[0] || null;
}

export async function findUserByUsername(username) {
  const { rows } = await pool.query('SELECT * FROM users WHERE username = $1', [username]);
  return rows[0] || null;
}

export async function postsByAuthor(authorId) {
  const { rows } = await pool.query('SELECT * FROM posts WHERE author_id = $1 ORDER BY id', [authorId]);
  return rows;
}
