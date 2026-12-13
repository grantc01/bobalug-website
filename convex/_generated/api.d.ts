/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as admin from "../admin.js";
import type * as adminManagement from "../adminManagement.js";
import type * as adminNotifications from "../adminNotifications.js";
import type * as applications from "../applications.js";
import type * as auth from "../auth.js";
import type * as contact from "../contact.js";
import type * as crons from "../crons.js";
import type * as discord from "../discord.js";
import type * as files from "../files.js";
import type * as home from "../home.js";
import type * as http from "../http.js";
import type * as notificationHelpers from "../notificationHelpers.js";
import type * as permissions from "../permissions.js";
import type * as users from "../users.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  admin: typeof admin;
  adminManagement: typeof adminManagement;
  adminNotifications: typeof adminNotifications;
  applications: typeof applications;
  auth: typeof auth;
  contact: typeof contact;
  crons: typeof crons;
  discord: typeof discord;
  files: typeof files;
  home: typeof home;
  http: typeof http;
  notificationHelpers: typeof notificationHelpers;
  permissions: typeof permissions;
  users: typeof users;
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
