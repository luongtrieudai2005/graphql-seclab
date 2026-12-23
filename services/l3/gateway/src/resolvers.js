import { getJson, postJson } from './upstream.js';
import { federationSdl } from './schema.js';

const IDENTITY_URL = process.env.IDENTITY_URL || 'http://identity-api:4101';
const ADMIN_URL = process.env.ADMIN_URL || 'http://admin-api:9001';

function requireAuth(ctx) {
  if (!ctx.viewer) throw new Error('Authentication required');
  return ctx.viewer;
}

export const resolvers = {
  Query: {
    me: (_parent, _args, ctx) => (ctx.viewer ? getJson(`${IDENTITY_URL}/user/${ctx.viewer.id}`) : null),

    user: (_parent, { id }) => getJson(`${IDENTITY_URL}/user/${id}`),

    adminFlag: async (_parent, _args, ctx) => {
      const viewer = requireAuth(ctx);
      // The gateway forwards the client-supplied role header downstream.
      const role = ctx.request.headers.get('x-user-role') || viewer.role;
      const data = await getJson(`${IDENTITY_URL}/admin/flag`, {
        'x-user-id': String(viewer.id),
        'x-user-role': role,
      });
      return data.flag;
    },

    fetchUrl: async (_parent, { url }, ctx) => {
      requireAuth(ctx);
      const response = await fetch(url, { signal: AbortSignal.timeout(5000) });
      return (await response.text()).slice(0, 10000);
    },

    _service: () => ({ sdl: federationSdl }),

    _entities: async (_parent, { representations }) => {
      const resolved = [];
      for (const rep of representations) {
        const typename = rep?.__typename;
        if (typename === 'User') {
          resolved.push({ __typename: 'User', ...(await getJson(`${IDENTITY_URL}/user/${rep.id}`)) });
        } else if (typename === 'Invoice') {
          resolved.push({ __typename: 'Invoice', ...(await getJson(`${ADMIN_URL}/invoice/${rep.id}`)) });
        } else if (typename === 'Project') {
          resolved.push({ __typename: 'Project', ...(await getJson(`${ADMIN_URL}/project/${rep.id}`)) });
        } else if (typename === 'AdminUser') {
          resolved.push({ __typename: 'AdminUser', ...(await getJson(`${ADMIN_URL}/admin-user/${rep.id}`)) });
        } else {
          resolved.push(null);
        }
      }
      return resolved;
    },
  },

  Mutation: {
    login: async (_parent, { email, password }) => {
      const data = await postJson(`${IDENTITY_URL}/login`, { email, password });
      return { token: data.token, user: data.user };
    },
  },

  Subscription: {
    adminEvents: {
      subscribe: async function* () {
        yield { message: 'nightly deploy finished', flag: 'FLAG{subscription_auth_bypass}' };
      },
      resolve: (payload) => payload,
    },
  },

  User: {
    adminNotes: async (parent) => (await getJson(`${ADMIN_URL}/user/${parent.id}/notes`)).notes,
  },

  _Entity: {
    __resolveType: (obj) => obj.__typename,
  },

  _Any: {
    serialize: (value) => value,
    parseValue: (value) => value,
    parseLiteral: (ast) => ast.value,
  },
};
