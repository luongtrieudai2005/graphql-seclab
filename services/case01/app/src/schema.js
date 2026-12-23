export const typeDefs = /* GraphQL */ `
  type Query {
    me: User
    projects: [Project!]!
    project(id: ID!): Project
    ciConfig(projectId: ID!, content: String!, dryRun: Boolean): CiConfigResult
  }

  type Mutation {
    login(email: String!, password: String!): AuthPayload!
    updateProjectDescription(id: ID!, description: String!): Project
  }

  type AuthPayload {
    token: String!
    user: User!
  }

  type User {
    id: ID!
    email: String!
    name: String!
  }

  type Project {
    id: ID!
    name: String!
    description: String
    owner: User
    variables: [CiVariable!]!
  }

  type CiVariable {
    key: String!
    protected: Boolean!
  }

  type CiConfigResult {
    mergedYaml: String
    status: String!
    errors: [String!]!
  }
`;
