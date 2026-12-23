import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pool, findUserById, findUserByUsername, postsByAuthor } from './db.js';
import { hashPassword, signToken } from './auth.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPORTS_DIR = path.join(__dirname, '..', 'data', 'reports');

const toUser = (row) => row;

export const resolvers = {
  Query: {
    me: (_parent, _args, ctx) => ctx.viewer,

    // No ownership check here.
    user: (_parent, { id }) => findUserById(id),

    post: async (_parent, { id }) => {
      const { rows } = await pool.query('SELECT * FROM posts WHERE id = $1', [Number(id)]);
      return rows[0] || null;
    },

    posts: async () => (await pool.query('SELECT * FROM posts ORDER BY id')).rows,

    // Raw string interpolation.
    searchPosts: async (_parent, { term }) => {
      const { rows } = await pool.query(
        `SELECT id, title, body, author_id FROM posts WHERE title ILIKE '%${term}%'`
      );
      return rows;
    },

    // No authentication check at all.
    adminDashboard: async () => {
      const { rows } = await pool.query('SELECT COUNT(*)::int AS count FROM users');
      return { totalUsers: rows[0].count, flag: 'FLAG{missing_auth_on_admin_query}' };
    },

    adminVault: (_parent, _args, ctx) => {
      if (ctx.viewer?.role !== 'admin') throw new Error('Forbidden: admin only');
      return 'FLAG{mass_assignment_role_escalation}';
    },

    internalNote: () => 'FLAG{field_suggestion_reveals_hidden_field}',

    downloadReport: (_parent, { name }) => {
      const file = path.join(REPORTS_DIR, name);
      return fs.readFileSync(file, 'utf8');
    },
  },

  Mutation: {
    login: async (_parent, { username, password, otp }) => {
      const user = await findUserByUsername(username);
      if (!user || user.password_hash !== hashPassword(password)) {
        throw new Error('Invalid credentials');
      }
      if (user.mfa_enabled) {
        if (!otp) throw new Error('OTP required for this account');
        if (otp !== user.otp) throw new Error('Invalid OTP');
      }
      return {
        token: signToken({ sub: user.id, username: user.username, role: user.role }),
        user,
      };
    },

    register: async (_parent, { username, email, password }) => {
      const { rows } = await pool.query(
        'INSERT INTO users (username, email, password_hash) VALUES ($1,$2,$3) RETURNING *',
        [username, email, hashPassword(password)]
      );
      const user = rows[0];
      return { token: signToken({ sub: user.id, username: user.username, role: user.role }), user };
    },

    updateUser: async (_parent, { id, input }, ctx) => {
      if (!ctx.viewer) throw new Error('Authentication required');
      if (Number(id) !== ctx.viewer.id) throw new Error('You can only update your own profile');

      const columnMap = { email: 'email', password: 'password_hash', role: 'role' };
      const sets = [];
      const values = [];
      for (const [key, value] of Object.entries(input || {})) {
        const column = columnMap[key];
        if (!column || value == null) continue;
        values.push(key === 'password' ? hashPassword(value) : value);
        sets.push(`${column} = $${values.length}`);
      }
      if (sets.length === 0) return findUserById(id);
      values.push(Number(id));
      const { rows } = await pool.query(
        `UPDATE users SET ${sets.join(', ')} WHERE id = $${values.length} RETURNING *`,
        values
      );
      return rows[0];
    },

    createPost: async (_parent, { title, body }, ctx) => {
      if (!ctx.viewer) throw new Error('Authentication required');
      const { rows } = await pool.query(
        'INSERT INTO posts (title, body, author_id) VALUES ($1,$2,$3) RETURNING *',
        [title, body, ctx.viewer.id]
      );
      return rows[0];
    },

    deletePost: async (_parent, { id }, ctx) => {
      if (!ctx.viewer) throw new Error('Authentication required');
      // No ownership check.
      await pool.query('DELETE FROM posts WHERE id = $1', [Number(id)]);
      return true;
    },
  },

  User: {
    apiKey: (parent) => parent.api_key,
    passwordHash: (parent) => parent.password_hash,
    privateNote: (parent, _args, ctx) => (ctx.viewer?.id === parent.id ? parent.private_note : null),
    vaultCode: (parent, _args, ctx) =>
      parent.id === 1 && ctx.viewer?.role === 'admin' ? parent.vault_code : null,
    posts: (parent) => postsByAuthor(parent.id),
  },

  Post: {
    author: (parent) => findUserById(parent.author_id),
  },

  AuthPayload: {
    user: toUser,
  },
};
