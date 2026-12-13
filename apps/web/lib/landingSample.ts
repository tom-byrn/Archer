import type { SandboxTab } from "./sandboxTabs";

/**
 * The document the landing-page sandbox starts from: small enough to read at
 * a glance, with one view of each kind (spec §6) over the same components,
 * each sized to fit the sandbox without scrolling on a desktop. Every call in
 * the sequence and every lane change in the flow travels along a connection
 * (in its direction), so both light their path when played on the canvas.
 */
const BODY = `arch "Acme" v0.2

component web "Web app" @vercel.nextjs {
  shape browser
}
component auth "Auth" @clerk {
  shape shield
  color amber
}

plane backend "Backend" {
  component api "API" @vercel.functions {
    shape server
    color blue
  }
  component db "Postgres" @supabase.postgres {
    shape cylinder
    color cyan
  }
}

component billing "Billing" @stripe {
  shape cloud
  color rose
}

web -> api @http
web -> auth @http : "sign in"
api -> db @sql
api -> billing @http : "checkout"

sequence checkout "Check out" {
  web -> api : "POST /checkout"
  api -> billing : "create payment"
  alt "paid" {
    billing --> api : "succeeded"
    api -> db : "INSERT order"
    api --> web : "receipt"
  } else "declined" {
    billing --> api : "declined"
    api --> web : "try another card"
  }
}

flow plan "Choose a plan" {
  start begin "Sign up" in web
  decision paid "Paid plan?" in api
  step subscribe "Subscribe" in billing
  step free "Save free plan" in db
  end subscribed in billing
  end saved in db
  begin -> paid
  paid -> subscribe : "yes"
  paid -> free : "no"
  subscribe -> subscribed
  free -> saved
}

states payment "Payment" of billing {
  state pending "Pending" initial
  state processing "Processing"
  state succeeded "Succeeded" final
  state failed "Failed"
  pending -> processing : "confirm"
  processing -> succeeded : "paid"
  processing -> failed : "declined"
  failed -> processing : "retry"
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

/**
 * `sandboxTabs` of the sample, written out so the sandbox's placeholder
 * doesn't load the parser into the landing page's first load. A test keeps
 * it in step with the sample.
 */
export const LANDING_TABS: SandboxTab[] = [
  { id: null, kind: "architecture", label: "Architecture", title: "The components and their connections" },
  { id: "checkout", kind: "sequence", label: "Sequence", title: "Sequence: Check out" },
  { id: "plan", kind: "flow", label: "Flow", title: "Flow: Choose a plan" },
  { id: "payment", kind: "states", label: "State machine", title: "State machine: Payment" },
  { id: "schema", kind: "entities", label: "Data model", title: "Data model: Orders" },
];
