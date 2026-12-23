export const typeDefs = /* GraphQL */ `
  interface Node {
    id: ID!
  }

  type Query {
    me: User
    user(id: ID!): User
    searchUsers(term: String!): [User!]!
    organization(id: ID!): Organization
    project(id: ID!): Project
    invoice(id: ID!): Invoice
    node(id: ID!): Node
    adminFlag: String
    walletUnlock: String
    fetchUrl(url: String!): String
  }

  type Mutation {
    login(email: String!, password: String!, otp: String): AuthPayload
    verifyMfa(mfaToken: String!, otp: String!): AuthPayload
    requestPasswordReset(email: String!): Boolean
    resetPassword(email: String!, token: String!, newPassword: String!): Boolean
    updateProfile(input: ProfileInput!): User
    redeemCoupon(code: String!): Int
    uploadFile(filename: String!, content: String!): String
    downloadFile(path: String!): String
    adminSetFeatureFlag(name: String!, value: Boolean!): FeatureFlag
  }

  input ProfileInput {
    username: String
    email: String
    orgId: ID
  }

  type AuthPayload {
    token: String
    mfaToken: String
    user: User
  }

  type User implements Node {
    id: ID!
    username: String!
    email: String!
    role: String!
    organization: Organization
    inboxNote: String
    walletBalance: Int!
  }

  type Organization implements Node {
    id: ID!
    name: String!
    billingSecret: String
    privateData: String
    members: [User!]!
  }

  type Project implements Node {
    id: ID!
    name: String!
    secretNotes: String
    organization: Organization!
  }

  type Invoice implements Node {
    id: ID!
    amount: Int!
    memo: String
    organization: Organization!
  }

  type FeatureFlag {
    name: String!
    value: Boolean!
    flag: String
  }
`;
