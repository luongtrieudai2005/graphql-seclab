export const USERS = [
  { id: 1, email: 'victim@buildgrid.test', password: 'victim123', name: 'Victim Admin' },
  { id: 2, email: 'bob@buildgrid.test', password: 'bob123', name: 'Bob Tester' },
];

export const PROJECTS = [
  { id: 1, name: 'payments-service', ownerId: 1, description: 'Production payments build' },
  { id: 2, name: 'sandbox', ownerId: 2, description: 'Bob sandbox project' },
];

export const CI_VARIABLES = [
  { projectId: 1, key: 'DEPLOY_TOKEN', value: 'FLAG{protected_ci_variable_exfiltrated}', protected: true },
  { projectId: 1, key: 'STAGING_HOST', value: 'staging.buildgrid.internal', protected: false },
  { projectId: 2, key: 'SANDBOX_KEY', value: 'sandbox-key-value', protected: false },
];
