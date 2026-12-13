import { ConvexError, v } from "convex/values";
import { mutation, query, MutationCtx, QueryCtx } from "./_generated/server";
import { auth } from "./auth";
import {
  MAX_WEB_ADMINS,
  getDiscordUserId,
  getPrimaryAdminId,
  isWebAdmin,
  listAdminDiscordIds,
} from "./permissions";
import { lookupPeople, reconcileAdminSnapshot } from "./adminNotifications";

// Returns the signed-in admin, or null if the caller is not a web admin.
async function getAdminCaller(ctx: QueryCtx | MutationCtx) {
  const userId = await auth.getUserId(ctx);
  if (!userId) return null;
  if (!(await isWebAdmin(ctx, userId))) return null;
  const discordId = await getDiscordUserId(ctx, userId);
  if (!discordId) return null;
  return { userId, discordId };
}

async function requireAdminCaller(ctx: MutationCtx) {
  const caller = await getAdminCaller(ctx);
  if (!caller) throw new ConvexError("Only admins can manage admins.");
  return caller;
}

// The current admins, for the "Admins" section of the admin panel.
export const listAdmins = query({
  args: {},
  handler: async (ctx) => {
    const caller = await getAdminCaller(ctx);
    if (!caller) return null;

    const ids = await listAdminDiscordIds(ctx);
    const people = await lookupPeople(ctx, ids);
    const rows = await ctx.db.query("admins").collect();
    const addedAt = new Map(rows.map((row) => [row.discordId, row.addedAt]));
    const primary = getPrimaryAdminId();

    return {
      maxAdmins: MAX_WEB_ADMINS,
      canAddMore: ids.length < MAX_WEB_ADMINS,
      admins: people.map((person) => ({
        ...person,
        isPrimary: person.discordId === primary,
        isYou: person.discordId === caller.discordId,
        addedAt: addedAt.get(person.discordId) ?? null,
      })),
    };
  },
});

// People who have signed in with Discord and could be made an admin.
export const listAdminCandidates = query({
  args: {},
  handler: async (ctx) => {
    const caller = await getAdminCaller(ctx);
    if (!caller) return null;

    const adminIds = new Set(await listAdminDiscordIds(ctx));
    const accounts = await ctx.db.query("authAccounts").collect();
    const candidates: { userId: (typeof accounts)[number]["userId"]; name: string; email: string | null }[] = [];

    for (const account of accounts) {
      if (account.provider !== "discord") continue;
      if (adminIds.has(account.providerAccountId)) continue;
      const user = await ctx.db.get(account.userId);
      if (!user) continue;
      candidates.push({
        userId: account.userId,
        name: user.name ?? "Unknown",
        email: user.email ?? null,
      });
    }

    candidates.sort((a, b) => a.name.localeCompare(b.name));
    return candidates.slice(0, 1000);
  },
});

export const addAdmin = mutation({
  args: { userId: v.id("users") },
  handler: async (ctx, args) => {
    const caller = await requireAdminCaller(ctx);

    const discordId = await getDiscordUserId(ctx, args.userId);
    if (!discordId) {
      throw new ConvexError(
        "That person hasn't signed in with Discord yet, so they can't be made an admin."
      );
    }

    // Record the admin list as it is before this change, so the change is
    // detected (and emailed) correctly.
    await reconcileAdminSnapshot(ctx, null);

    const current = await listAdminDiscordIds(ctx);
    if (current.includes(discordId)) {
      throw new ConvexError("That person is already an admin.");
    }
    if (current.length >= MAX_WEB_ADMINS) {
      throw new ConvexError(
        `There can be at most ${MAX_WEB_ADMINS} admins. Remove one before adding someone else.`
      );
    }

    await ctx.db.insert("admins", {
      discordId,
      userId: args.userId,
      addedByDiscordId: caller.discordId,
      addedAt: Date.now(),
    });
    await reconcileAdminSnapshot(ctx, caller.discordId);
  },
});

export const removeAdmin = mutation({
  args: { discordId: v.string() },
  handler: async (ctx, args) => {
    const caller = await requireAdminCaller(ctx);

    if (args.discordId === getPrimaryAdminId()) {
      throw new ConvexError(
        "The primary admin is set in the site's server settings and can't be removed here."
      );
    }
    if (args.discordId === caller.discordId) {
      throw new ConvexError("You can't remove yourself. Ask the other admin to do it.");
    }

    const row = await ctx.db
      .query("admins")
      .withIndex("by_discordId", (q) => q.eq("discordId", args.discordId))
      .first();
    if (!row) throw new ConvexError("That person isn't one of the added admins.");

    await reconcileAdminSnapshot(ctx, null);
    await ctx.db.delete(row._id);
    await reconcileAdminSnapshot(ctx, caller.discordId);
  },
});
