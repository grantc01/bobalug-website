import { query } from "./_generated/server";
import { auth } from "./auth";
import { Id } from "./_generated/dataModel";
import { QueryCtx, MutationCtx } from "./_generated/server";

// Environment variables for role/user IDs
const DISCORD_MEMBER_ROLE_ID = process.env.DISCORD_MEMBER_ROLE_ID;
const DISCORD_CHARTER_MEMBER_ROLE_ID = process.env.DISCORD_CHARTER_MEMBER_ROLE_ID;
const DISCORD_APPLICATION_JUDGE_ROLE_ID = process.env.DISCORD_APPLICATION_JUDGE_ROLE_ID;

// Maximum number of web admins in total (the primary admin plus extra admins)
export const MAX_WEB_ADMINS = 2;

// The primary admin's Discord user ID. Read at call time so that changes made
// in the Convex dashboard are always picked up.
export function getPrimaryAdminId(): string | undefined {
  return process.env.DISCORD_WEB_ADMIN_ID || undefined;
}

// Context type that works with both queries and mutations
type DbCtx = QueryCtx | MutationCtx;

// Helper to get user's Discord ID from their account
export async function getDiscordUserId(ctx: DbCtx, userId: Id<"users">): Promise<string | null> {
  const accounts = await ctx.db
    .query("authAccounts")
    .filter((q) => q.eq(q.field("userId"), userId))
    .collect();
  
  const discordAccount = accounts.find((a) => a.provider === "discord");
  return discordAccount?.providerAccountId ?? null;
}

// Helper to get user's Discord roles from their profile
async function getUserDiscordRoleIds(ctx: DbCtx, userId: Id<"users">): Promise<string[]> {
  const profile = await ctx.db
    .query("profiles")
    .withIndex("by_user", (q) => q.eq("userId", userId))
    .first();
  
  return profile?.discordRoles?.map((r) => r.id) ?? [];
}

// Discord IDs of every web admin: the primary admin (environment variable)
// followed by any extra admins added from the admin panel. No duplicates.
export async function listAdminDiscordIds(ctx: DbCtx): Promise<string[]> {
  const ids: string[] = [];
  const primary = getPrimaryAdminId();
  if (primary) ids.push(primary);
  const rows = await ctx.db.query("admins").collect();
  for (const row of rows) {
    if (!ids.includes(row.discordId)) ids.push(row.discordId);
  }
  return ids;
}

// Check if user is a web admin (the primary admin or an added admin)
export async function isWebAdmin(ctx: DbCtx, userId: Id<"users">): Promise<boolean> {
  const discordId = await getDiscordUserId(ctx, userId);
  if (!discordId) return false;
  if (discordId === getPrimaryAdminId()) return true;
  const row = await ctx.db
    .query("admins")
    .withIndex("by_discordId", (q) => q.eq("discordId", discordId))
    .first();
  return row !== null;
}

// Check if user has the application judge role
export async function isApplicationJudge(ctx: DbCtx, userId: Id<"users">): Promise<boolean> {
  if (!DISCORD_APPLICATION_JUDGE_ROLE_ID) return false;
  const roleIds = await getUserDiscordRoleIds(ctx, userId);
  return roleIds.includes(DISCORD_APPLICATION_JUDGE_ROLE_ID);
}

// Check if user is a member (has member or charter member role)
export async function isMember(ctx: DbCtx, userId: Id<"users">): Promise<boolean> {
  const roleIds = await getUserDiscordRoleIds(ctx, userId);
  
  const memberRoleId = DISCORD_MEMBER_ROLE_ID;
  const charterMemberRoleId = DISCORD_CHARTER_MEMBER_ROLE_ID;
  
  if (memberRoleId && roleIds.includes(memberRoleId)) return true;
  if (charterMemberRoleId && roleIds.includes(charterMemberRoleId)) return true;

  return false;
}

// Social media handles on applications are only visible to the web admin
// (owner). For everyone else (e.g. application judges) the fields are blanked
// on the server so they never reach the browser.
export function withSocialFields<
  T extends {
    instagramUsername?: string;
    flickrUsername?: string;
    youtubeChannel?: string;
    youtubeExperience?: string;
    otherSocialMedia?: string;
  },
>(application: T, canViewSocial: boolean): T {
  if (canViewSocial) return application;
  return {
    ...application,
    instagramUsername: undefined,
    flickrUsername: undefined,
    youtubeChannel: undefined,
    youtubeExperience: undefined,
    otherSocialMedia: undefined,
  };
}

// Debug query to help diagnose permission issues
export const debugMyPermissions = query({
  args: {},
  handler: async (ctx) => {
    const userId = await auth.getUserId(ctx);
    if (!userId) {
      return { error: "Not authenticated" };
    }

    const discordId = await getDiscordUserId(ctx, userId);
    const roleIds = await getUserDiscordRoleIds(ctx, userId);
    
    return {
      convexUserId: userId,
      discordUserId: discordId,
      discordRoleIds: roleIds,
      envVars: {
        DISCORD_WEB_ADMIN_ID_SET: !!getPrimaryAdminId(),
        DISCORD_WEB_ADMIN_ID_MATCHES: discordId === getPrimaryAdminId(),
        IS_WEB_ADMIN: await isWebAdmin(ctx, userId),
        DISCORD_APPLICATION_JUDGE_ROLE_ID_SET: !!DISCORD_APPLICATION_JUDGE_ROLE_ID,
        DISCORD_MEMBER_ROLE_ID_SET: !!DISCORD_MEMBER_ROLE_ID,
        DISCORD_CHARTER_MEMBER_ROLE_ID_SET: !!DISCORD_CHARTER_MEMBER_ROLE_ID,
      },
    };
  },
});

// Query to check if current user is already a member
export const getAmIMember = query({
  args: {},
  handler: async (ctx) => {
    const userId = await auth.getUserId(ctx);
    if (!userId) {
      return { isMember: false, isAuthenticated: false };
    }

    const member = await isMember(ctx, userId);
    return { isMember: member, isAuthenticated: true };
  },
});

// Query to get current user's admin permissions
export const getMyAdminPermissions = query({
  args: {},
  handler: async (ctx) => {
    const userId = await auth.getUserId(ctx);
    if (!userId) {
      return {
        canAccessAdmin: false,
        canViewApplications: false,
        canViewMessages: false,
        canViewUsers: false,
        canViewDashboard: false,
        isWebAdmin: false,
      };
    }

    const webAdmin = await isWebAdmin(ctx, userId);
    const judge = await isApplicationJudge(ctx, userId);

    // Web admin can do everything
    if (webAdmin) {
      return {
        canAccessAdmin: true,
        canViewApplications: true,
        canViewMessages: true,
        canViewUsers: true,
        canViewDashboard: true,
        isWebAdmin: true,
      };
    }

    // Application judges can only view applications
    if (judge) {
      return {
        canAccessAdmin: true,
        canViewApplications: true,
        canViewMessages: false,
        canViewUsers: false,
        canViewDashboard: false,
        isWebAdmin: false,
      };
    }

    // No admin access
    return {
      canAccessAdmin: false,
      canViewApplications: false,
      canViewMessages: false,
      canViewUsers: false,
      canViewDashboard: false,
      isWebAdmin: false,
    };
  },
});

