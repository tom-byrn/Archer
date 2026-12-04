/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as access from "../access.js";
import type * as admin from "../admin.js";
import type * as adminDashboard from "../adminDashboard.js";
import type * as agentPrefs from "../agentPrefs.js";
import type * as documents from "../documents.js";
import type * as drift from "../drift.js";
import type * as feedback from "../feedback.js";
import type * as library from "../library.js";
import type * as limits from "../limits.js";
import type * as onboarding from "../onboarding.js";
import type * as repoSync from "../repoSync.js";
import type * as revisions from "../revisions.js";
import type * as usage from "../usage.js";
import type * as workspaces from "../workspaces.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  access: typeof access;
  admin: typeof admin;
  adminDashboard: typeof adminDashboard;
  agentPrefs: typeof agentPrefs;
  documents: typeof documents;
  drift: typeof drift;
  feedback: typeof feedback;
  library: typeof library;
  limits: typeof limits;
  onboarding: typeof onboarding;
  repoSync: typeof repoSync;
  revisions: typeof revisions;
  usage: typeof usage;
  workspaces: typeof workspaces;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {};
