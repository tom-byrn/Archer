const FENCE = "```";

export const ACME_SAAS = `arch "Acme SaaS" v0.2

component web "Next.js App" @vercel.nextjs {
  shape browser
  desc "App shell + marketing. RSC, deployed on Vercel."
}

plane backend "Backend" @vercel {
  desc "Everything server-side lives on Vercel."
  component api "API" @vercel.functions {
    desc "Route handlers. Auth via session cookie."
    endpoints table ${FENCE}
    | method | path            | purpose            |
    | ------ | --------------- | ------------------ |
    | POST   | /api/checkout   | create session     |
    | GET    | /api/projects   | list projects      |
    ${FENCE}
  }
  component db "Postgres" @supabase.postgres {
    shape cylinder
    desc "Primary datastore."
    schema json ${FENCE}
    {
      "users":    { "id": "uuid pk", "email": "text unique" },
      "projects": { "id": "uuid pk", "owner_id": "uuid fk users.id" }
    }
    ${FENCE}
  }
}

component auth "Auth Service" {
  icon lock_key
  color indigo
  desc "Our own thin wrapper over Cognito — issues sessions."
}

component cognito "Cognito" @aws.cognito {
  shape cloud
}

component stripe "Stripe" @stripe {
  shape cloud
}

api -> db @sql

api -> stripe @http : "checkout sessions" {
  request json ${FENCE}
  {
    "price_id": "string",
    "success_url": "url",
    "cancel_url": "url"
  }
  ${FENCE}
}

auth -> cognito @http
web -> api @http
web -> auth @http : "login"

flow sign_in "Sign in and see projects" {
  start open "Opens the app" in web
  step login "Start a login" in auth
  step verify "Check the password" in cognito
  decision ok "Signed in?" in auth
  step load "Load the dashboard" in web
  step list "List the projects" in api
  step read "Read the user's projects" in db
  step answer "Answer with the list" in api
  end shown "Projects on screen" in web {
    color green
  }
  end denied "Back to the login form" in web {
    color red
  }

  open -> login @http : "login"
  login -> verify @http : "credentials"
  verify --> ok : "tokens or an error"
  ok --> load : "yes, with a session"
  ok --> denied : "no"
  load -> list @http : "GET /api/projects"
  list -> read @sql : "SELECT projects"
  read --> answer : "rows"
  answer --> shown : "200 OK"
}

entities schema "Schema" on db {
  entity user "User" {
    id uuid pk
    email text unique
  }
  entity project "Project" {
    id uuid pk
    owner_id uuid -> user.id
  }
}

layout {
  api: { at: [1, 2], size: [4, 3] }
  auth: { at: [0, 8], size: [4, 3] }
  backend: { at: [6, 0], size: [13, 6] }
  cognito: { at: [0, 13], size: [4, 3] }
  db: { at: [8, 2], size: [4, 3] }
  stripe: { at: [7, 9], size: [4, 3] }
  web: { at: [0, 3], size: [4, 3] }
}
`;
