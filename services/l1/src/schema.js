export const typeDefs = /* GraphQL */ `
  """
  Internal build metadata. Left here by the platform team.
  build token: FLAG{introspection_on_dev_endpoint}
  """
  type BuildInfo {
    version: String!
    builtAt: String
  }

  type Query {
    me: User
    user(id: ID!): User
    post(id: ID!): Post
    posts: [Post!]!
    searchPosts(term: String!): [Post!]!
    adminDashboard: AdminDashboard
    adminVault: String
    internalNote: String
    downloadReport(name: String!): String
  }

  type Mutation {
    login(username: String!, password: String!, otp: String): AuthPayload
    register(username: String!, email: String!, password: String!): AuthPayload
    updateUser(id: ID!, input: UpdateUserInput!): User
    createPost(title: String!, body: String!): Post
    deletePost(id: ID!): Boolean
  }

  input UpdateUserInput {
    email: String
    password: String
    role: String
  }

  type AuthPayload {
    token: String!
    user: User!
  }

  type AdminDashboard {
    totalUsers: Int!
    flag: String
  }

  type User {
    id: ID!
    username: String!
    email: String!
    role: String!
    apiKey: String
    passwordHash: String
    privateNote: String
    vaultCode: String
    posts: [Post!]!
  }

  type Post {
    id: ID!
    title: String!
    body: String!
    author: User
  }
`;
