import { USERS, PROJECTS, CI_VARIABLES } from './data.js';
import { signToken } from './auth.js';

const userById = (id) => USERS.find((u) => u.id === Number(id)) || null;
const projectById = (id) => PROJECTS.find((p) => p.id === Number(id)) || null;
const canAccess = (viewer, project) => Boolean(viewer && project && project.ownerId === viewer.id);

function requireAuth(ctx) {
  if (!ctx.viewer) throw new Error('Authentication required');
  return ctx.viewer;
}

// Expand $VAR references the same way a CI runner would.
function expandVariables(content, projectId) {
  let output = content;
  for (const variable of CI_VARIABLES.filter((v) => v.projectId === projectId)) {
    output = output.split('$' + variable.key).join(variable.value);
  }
  return output;
}

export const resolvers = {
  Query: {
    me: (_parent, _args, ctx) => ctx.viewer,

    projects: () => PROJECTS,

    project: (_parent, { id }, ctx) => {
      requireAuth(ctx);
      return projectById(id);
    },

    // Lints CI YAML. Supports remote includes, so it is not really read-only.
    ciConfig: async (_parent, { projectId, content }, ctx) => {
      const viewer = requireAuth(ctx);
      const project = projectById(projectId);
      if (!project) throw new Error('Project not found');
      if (!canAccess(viewer, project)) throw new Error('Forbidden');

      const expanded = expandVariables(content, project.id);
      const remoteUrls = [...expanded.matchAll(/remote:\s*(\S+)/g)].map((m) => m[1]);
      const fetched = [];
      const errors = [];
      for (const url of remoteUrls) {
        try {
          const response = await fetch(url, { signal: AbortSignal.timeout(3000) });
          fetched.push(await response.text());
        } catch {
          errors.push(`remote include failed: ${url}`);
        }
      }
      return {
        mergedYaml: expanded + (fetched.length ? '\n# fetched remote includes\n' + fetched.join('\n') : ''),
        status: errors.length ? 'PARTIAL' : 'SUCCESS',
        errors,
      };
    },
  },

  Mutation: {
    login: (_parent, { email, password }) => {
      const user = USERS.find((u) => u.email === email);
      if (!user || user.password !== password) throw new Error('Invalid credentials');
      return {
        token: signToken({ sub: user.id }),
        user,
      };
    },

    updateProjectDescription: (_parent, { id, description }, ctx) => {
      requireAuth(ctx);
      // Mutations authenticated by the browser cookie need a CSRF token.
      // Bearer-token API clients are not vulnerable to CSRF and are exempt.
      if (ctx.authSource === 'cookie' && ctx.csrfToken !== 'buildgrid-csrf-token') {
        throw new Error('CSRF token missing or invalid');
      }
      const project = projectById(id);
      if (!canAccess(ctx.viewer, project)) throw new Error('Forbidden');
      project.description = description;
      return project;
    },
  },

  Project: {
    owner: (parent) => userById(parent.ownerId),
    variables: (parent, _args, ctx) => {
      if (!canAccess(ctx.viewer, parent)) return [];
      return CI_VARIABLES.filter((v) => v.projectId === parent.id).map((v) => ({ key: v.key, protected: v.protected }));
    },
  },
};

export { expandVariables, canAccess, projectById, userById, requireAuth };
