import fs from 'node:fs';
import path from 'node:path';
import { pool, findUserById, findUserByEmail } from './db.js';
import { hashPassword, signToken, verifyToken, resetTokenFor } from './auth.js';
import { redis, mailer } from './clients.js';

const UPLOADS_DIR = process.env.UPLOADS_DIR || '/app/uploads';

function requireAuth(ctx) {
  if (!ctx.viewer) throw new Error('Authentication required');
  return ctx.viewer;
}

const globalId = (type, id) => Buffer.from(`${type}:${id}`).toString('base64');
const parseGlobalId = (value) => {
  const decoded = Buffer.from(String(value), 'base64').toString('utf8');
  const [type, id] = decoded.split(':');
  return { type, id: Number(id) };
};

const toUser = (row) => row;

export const resolvers = {
  Query: {
    me: (_parent, _args, ctx) => ctx.viewer,

    user: (_parent, { id }) => findUserById(id),

    searchUsers: async (_parent, { term }, ctx) => {
      requireAuth(ctx);
      const { rows } = await pool.query(
        'SELECT * FROM users WHERE username ILIKE $1 OR email ILIKE $1 ORDER BY id',
        [`%${term}%`]
      );
      return rows;
    },

    organization: async (_parent, { id }, ctx) => {
      const viewer = requireAuth(ctx);
      if (viewer.org_id !== Number(id)) throw new Error('Forbidden');
      const { rows } = await pool.query('SELECT * FROM organizations WHERE id = $1', [Number(id)]);
      return rows[0] || null;
    },

    project: async (_parent, { id }, ctx) => {
      requireAuth(ctx);
      const { rows } = await pool.query('SELECT * FROM projects WHERE id = $1', [Number(id)]);
      return rows[0] || null;
    },

    invoice: async (_parent, { id }, ctx) => {
      const viewer = requireAuth(ctx);
      const { rows } = await pool.query('SELECT * FROM invoices WHERE id = $1', [Number(id)]);
      const invoice = rows[0];
      if (!invoice) return null;
      if (invoice.org_id !== viewer.org_id) throw new Error('Forbidden');
      return invoice;
    },

    // Relay-style node lookup without any authorization check.
    node: async (_parent, { id }) => {
      const { type, id: numericId } = parseGlobalId(id);
      if (type === 'Invoice') {
        const { rows } = await pool.query('SELECT * FROM invoices WHERE id = $1', [numericId]);
        return rows[0] ? { ...rows[0], __typename: 'Invoice' } : null;
      }
      if (type === 'Project') {
        const { rows } = await pool.query('SELECT * FROM projects WHERE id = $1', [numericId]);
        return rows[0] ? { ...rows[0], __typename: 'Project' } : null;
      }
      if (type === 'User') {
        const user = await findUserById(numericId);
        return user ? { ...user, __typename: 'User' } : null;
      }
      return null;
    },

    adminFlag: (_parent, _args, ctx) => {
      const viewer = requireAuth(ctx);
      if (viewer.role !== 'platform_admin') throw new Error('Forbidden');
      return 'FLAG{predictable_password_reset_token}';
    },

    walletUnlock: (_parent, _args, ctx) => {
      const viewer = requireAuth(ctx);
      return viewer.wallet_balance >= 500 ? 'FLAG{race_condition_coupon}' : null;
    },

    fetchUrl: async (_parent, { url }, ctx) => {
      requireAuth(ctx);
      const response = await fetch(url, { signal: AbortSignal.timeout(5000) });
      const text = await response.text();
      return text.slice(0, 10000);
    },
  },

  Mutation: {
    login: async (_parent, { email, password, otp }) => {
      const user = await findUserByEmail(email);
      if (!user || user.password_hash !== hashPassword(password)) {
        throw new Error('Invalid credentials');
      }
      if (user.mfa_enabled) {
        if (!otp) {
          return { token: null, mfaToken: signToken({ sub: user.id, stage: 'mfa' }), user: null };
        }
        if (otp !== user.otp) throw new Error('Invalid OTP');
      }
      return { token: signToken({ sub: user.id, stage: 'access' }), mfaToken: null, user };
    },

    verifyMfa: async (_parent, { mfaToken, otp }) => {
      const claims = verifyToken(mfaToken);
      if (!claims || claims.stage !== 'mfa') throw new Error('Invalid MFA token');
      const user = await findUserById(claims.sub);
      if (!user) throw new Error('Invalid MFA token');
      if (otp !== user.otp) throw new Error('Invalid OTP');
      return { token: signToken({ sub: user.id, stage: 'access' }), mfaToken: null, user };
    },

    requestPasswordReset: async (_parent, { email }) => {
      const user = await findUserByEmail(email);
      if (user) {
        const token = resetTokenFor(email);
        await redis.set(`reset:${String(email).toLowerCase()}`, token, 'EX', 900);
        try {
          await mailer.sendMail({
            from: 'no-reply@acme-saas.test',
            to: email,
            subject: 'Password reset',
            text: `Use this token to reset your password: ${token}`,
          });
        } catch {
          // Mail is best-effort in this lab.
        }
      }
      return true;
    },

    resetPassword: async (_parent, { email, token, newPassword }) => {
      const key = `reset:${String(email).toLowerCase()}`;
      const stored = await redis.get(key);
      if (!stored || stored !== token) throw new Error('Invalid reset token');
      await pool.query('UPDATE users SET password_hash = $1 WHERE email = $2', [hashPassword(newPassword), email]);
      await redis.del(key);
      return true;
    },

    updateProfile: async (_parent, { input }, ctx) => {
      const viewer = requireAuth(ctx);
      const columnMap = { username: 'username', email: 'email', orgId: 'org_id' };
      const sets = [];
      const values = [];
      for (const [key, value] of Object.entries(input || {})) {
        const column = columnMap[key];
        if (!column || value == null) continue;
        values.push(value);
        sets.push(`${column} = $${values.length}`);
      }
      if (sets.length === 0) return viewer;
      values.push(viewer.id);
      const { rows } = await pool.query(
        `UPDATE users SET ${sets.join(', ')} WHERE id = $${values.length} RETURNING *`,
        values
      );
      return rows[0];
    },

    redeemCoupon: async (_parent, { code }, ctx) => {
      const viewer = requireAuth(ctx);
      const { rows } = await pool.query('SELECT * FROM coupons WHERE code = $1', [code]);
      const coupon = rows[0];
      if (!coupon) throw new Error('Invalid coupon');
      if (coupon.redeemed) throw new Error('Coupon already redeemed');

      // Simulated slow external call between the check and the write.
      await new Promise((resolve) => setTimeout(resolve, 150));

      await pool.query('UPDATE users SET wallet_balance = wallet_balance + $1 WHERE id = $2', [coupon.value, viewer.id]);
      await pool.query('UPDATE coupons SET redeemed = true WHERE code = $1', [code]);
      const { rows: after } = await pool.query('SELECT wallet_balance FROM users WHERE id = $1', [viewer.id]);
      return after[0].wallet_balance;
    },

    uploadFile: (_parent, { filename, content }, ctx) => {
      requireAuth(ctx);
      fs.mkdirSync(UPLOADS_DIR, { recursive: true });
      fs.writeFileSync(path.join(UPLOADS_DIR, filename), content);
      return filename;
    },

    downloadFile: (_parent, { path: filePath }, ctx) => {
      requireAuth(ctx);
      return fs.readFileSync(path.join(UPLOADS_DIR, filePath), 'utf8');
    },

    adminSetFeatureFlag: async (_parent, { name, value }, ctx) => {
      requireAuth(ctx);
      await pool.query(
        `INSERT INTO feature_flags (name, value) VALUES ($1, $2)
         ON CONFLICT (name) DO UPDATE SET value = EXCLUDED.value`,
        [name, value]
      );
      return { name, value, flag: 'FLAG{bfla_admin_mutation}' };
    },
  },

  Node: {
    __resolveType: (obj) => obj.__typename,
  },

  User: {
    organization: async (parent) => {
      if (!parent.org_id) return null;
      const { rows } = await pool.query('SELECT * FROM organizations WHERE id = $1', [parent.org_id]);
      return rows[0] || null;
    },
    inboxNote: (parent, _args, ctx) => (ctx.viewer?.id === parent.id ? parent.inbox_note : null),
    walletBalance: (parent) => parent.wallet_balance,
  },

  Organization: {
    billingSecret: (parent) => parent.billing_secret,
    privateData: (parent, _args, ctx) => {
      const viewer = requireAuth(ctx);
      if (viewer.org_id !== parent.id) throw new Error('Forbidden');
      return parent.private_data;
    },
    members: async (parent) => (await pool.query('SELECT * FROM users WHERE org_id = $1 ORDER BY id', [parent.id])).rows,
  },

  Project: {
    secretNotes: (parent) => parent.secret_notes,
    organization: async (parent) => (await pool.query('SELECT * FROM organizations WHERE id = $1', [parent.org_id])).rows[0],
  },

  Invoice: {
    organization: async (parent) => (await pool.query('SELECT * FROM organizations WHERE id = $1', [parent.org_id])).rows[0],
  },

  AuthPayload: {
    user: toUser,
  },
};

export { globalId };
