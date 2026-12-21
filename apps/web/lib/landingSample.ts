/**
 * The document the landing-page sandbox starts from: small enough to read at
 * a glance, with one view of each kind (spec §6) over the same components:
 * a flow that uses every kind of node and arrow a checkout needs, and a data
 * model. Every hand-off in the flow travels along a connection, so it lights
 * its path when played on the architecture.
 */
const BODY = `arch "Acme Store" v0.2

component web "Web app" @vercel.nextjs {
  shape browser
  desc "Shows plans, starts checkout and displays a receipt."
}
component auth "Auth" @clerk {
  shape shield
  color amber
  desc "Signs customers in and issues a session for the web app."
}

plane backend "Backend" {
  desc "The API and its order database."
  component api "API" @vercel.functions {
    shape server
    color blue
    desc "Checks the cart, creates a payment and saves the order when payment succeeds."
    src "services/checkout"
  }
  component db "Postgres" @supabase.postgres {
    shape cylinder
    color cyan
    desc "Stores customer accounts, orders and payment timestamps."
  }
}

component billing "Billing" @stripe {
  shape cloud
  color rose
  desc "Processes card payments and sends the result back to the API."
}

web -> api @http
web -> auth @http : "sign in"
api -> db @sql
api -> billing @http : "checkout"

flow checkout "Check out" {
  start begin "Check out" in web
  step cart "Check the cart" in api
  step charge "Charge the card" in billing
  decision paid "Paid?" in api
  state placed "Order placed" in db
  end receipt "Show the receipt" in web
  end retry "Try another card" in web

  begin -> cart @http : "POST /checkout"
  cart -> charge @http : "create payment"
  charge --> paid : "result"
  paid -> placed @sql : "yes"
  paid --> retry : "no"
  placed -> receipt
}

entities schema "Orders" on db {
  entity user "User" {
    id uuid pk
    email text unique
  }
  entity order "Order" {
    id uuid pk
    user_id uuid -> user.id
    total int
    paid_at timestamp optional
  }
}
`;

// API and Postgres sit on the Backend plane, so their `at` is relative to it.
const WIDE = `layout {
  web: { at: [0, 3], size: [4, 3] }
  auth: { at: [0, 9], size: [4, 3] }
  backend: { at: [6, 1], size: [12, 6] }
  api: { at: [1, 2], size: [4, 3] }
  db: { at: [7, 2], size: [4, 3] }
  billing: { at: [7, 9], size: [4, 3] }
}
`;

// Two columns, so the boxes stay a readable size on a phone.
const NARROW = `layout {
  web: { at: [1, 0], size: [4, 3] }
  auth: { at: [8, 0], size: [4, 3] }
  backend: { at: [0, 5], size: [6, 11] }
  api: { at: [1, 2], size: [4, 3] }
  db: { at: [1, 7], size: [4, 3] }
  billing: { at: [8, 7], size: [4, 3] }
}
`;

export const LANDING_SAMPLE = `${BODY}\n${WIDE}`;
export const LANDING_SAMPLE_NARROW = `${BODY}\n${NARROW}`;
