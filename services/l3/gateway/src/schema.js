export const typeDefs = /* GraphQL */ `
  scalar _Any

  union _Entity = User | Invoice | Project | AdminUser

  type _Service {
    sdl: String
  }

  type Query {
    me: User
    user(id: ID!): User
    adminFlag: String
    fetchUrl(url: String!): String
    _service: _Service!
    _entities(representations: [_Any!]!): [_Entity]!
  }

  type Mutation {
    login(email: String!, password: String!): AuthPayload
  }

  type Subscription {
    adminEvents: AdminEvent!
  }

  type AdminEvent {
    message: String!
    flag: String
  }

  type AuthPayload {
    token: String!
    user: User!
  }

  type User {
    id: ID!
    username: String!
    email: String!
    role: String!
    adminNotes: String
  }

  type Invoice {
    id: ID!
    amount: Int!
    memo: String
  }

  type Project {
    id: ID!
    name: String!
    secretNotes: String
  }

  type AdminUser {
    id: ID!
    username: String!
    internalFlag: String
  }
`;

export const federationSdl = `
# Federation SDL - internal use only.
# build: FLAG{federation_sdl_exposed}

type User @key(fields: "id") {
  id: ID!
  username: String!
  email: String!
  role: String!
  adminNotes: String
}

type AdminUser @key(fields: "id") {
  id: ID!
  username: String!
  "Internal only. FLAG is never meant to leave the subgraph."
  internalFlag: String
}

type Invoice @key(fields: "id") {
  id: ID!
  amount: Int!
  memo: String
}

type Query {
  adminFlag: String
  _service: _Service!
  _entities(representations: [_Any!]!): [_Entity]!
}
`;
