import { v } from "convex/values";
import { internal } from "./_generated/api";
import {
  internalAction,
  internalMutation,
  internalQuery,
  MutationCtx,
  QueryCtx,
} from "./_generated/server";
import { listAdminDiscordIds } from "./permissions";
import {
  buildAdminChangeEmail,
  buildApplicationEmail,
  diffAdminIds,
  pickRecipients,
  Person,
  sendEmail,
} from "./notificationHelpers";

function siteUrl(): string {
  return (process.env.SITE_URL ?? "").replace(/\/+$/, "");
}

// Looks up name + email for people by Discord ID. People who have never signed
// in to the website are returned with no name or email.
export async function lookupPeople(ctx: QueryCtx, discordIds: string[]): Promise<Person[]> {
  const people: Person[] = [];
  for (const discordId of discordIds) {
    const account = await ctx.db
      .query("authAccounts")
      .withIndex("providerAndAccountId", (q) =>
        q.eq("provider", "discord").eq("providerAccountId", discordId)
      )
      .first();
    const user = account ? await ctx.db.get(account.userId) : null;
    people.push({
      discordId,
      name: user?.name ?? null,
      email: user?.email ?? null,
    });
  }
  return people;
}

export const getPeopleByDiscordIds = internalQuery({
  args: { discordIds: v.array(v.string()) },
  handler: async (ctx, args) => lookupPeople(ctx, args.discordIds),
});

// ==================== ADMIN LIST CHANGES ====================

// Compares the current admin list with the last one we saw. If it changed,
// remembers the new list and schedules a notification email. The first time it
// runs it only records the list (no email), so deploying this never sends a
// surprise message.
//
// actorDiscordId is the admin who made the change from the website, or null
// for a change made some other way (for example editing settings in the Convex
// dashboard).
export async function reconcileAdminSnapshot(
  ctx: MutationCtx,
  actorDiscordId: string | null
): Promise<void> {
  const current = await listAdminDiscordIds(ctx);
  const snapshot = await ctx.db.query("adminSnapshot").first();

  if (!snapshot) {
    await ctx.db.insert("adminSnapshot", { discordIds: current, updatedAt: Date.now() });
    return;
  }

  const { added, removed } = diffAdminIds(snapshot.discordIds, current);
  if (added.length === 0 && removed.length === 0) return;

  await ctx.db.patch(snapshot._id, { discordIds: current, updatedAt: Date.now() });
  await ctx.scheduler.runAfter(0, internal.adminNotifications.sendAdminChangeEmail, {
    previous: snapshot.discordIds,
    current,
    ...(actorDiscordId ? { actorDiscordId } : {}),
  });
}

// Runs every hour (see crons.ts) to catch changes made outside the website.
export const checkAdminChanges = internalMutation({
  args: {},
  handler: async (ctx) => {
    await reconcileAdminSnapshot(ctx, null);
  },
});

export const sendAdminChangeEmail = internalAction({
  args: {
    previous: v.array(v.string()),
    current: v.array(v.string()),
    actorDiscordId: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const { added, removed } = diffAdminIds(args.previous, args.current);
    const everyone = Array.from(
      new Set([
        ...args.current,
        ...args.previous,
        ...(args.actorDiscordId ? [args.actorDiscordId] : []),
      ])
    );
    const people: Person[] = await ctx.runQuery(internal.adminNotifications.getPeopleByDiscordIds, {
      discordIds: everyone,
    });
    const byId = new Map(people.map((p) => [p.discordId, p]));
    const pick = (ids: string[]) =>
      ids.map((id) => byId.get(id) ?? { discordId: id, name: null, email: null });

    const email = buildAdminChangeEmail({
      added: pick(added),
      removed: pick(removed),
      current: pick(args.current),
      actor: args.actorDiscordId ? pick([args.actorDiscordId])[0] : null,
      siteUrl: siteUrl(),
    });

    // Everyone who is an admin now, plus anyone who was just removed.
    const recipients = pickRecipients([...pick(args.current), ...pick(removed)]);
    if (recipients.length === 0) {
      console.warn("Admin list changed but no admin has an email address on file.");
      return;
    }
    for (const recipient of recipients) {
      await sendEmail({ to: recipient.email, ...email });
    }
  },
});

// ==================== NEW APPLICATIONS ====================

export const getApplicationEmailData = internalQuery({
  args: { applicationId: v.id("applications") },
  handler: async (ctx, args) => {
    const application = await ctx.db.get(args.applicationId);
    if (!application) return null;

    const user = await ctx.db.get(application.userId);
    const discordAccount = await ctx.db
      .query("authAccounts")
      .withIndex("userIdAndProvider", (q) =>
        q.eq("userId", application.userId).eq("provider", "discord")
      )
      .first();

    const adminIds = await listAdminDiscordIds(ctx);
    const admins = await lookupPeople(ctx, adminIds);

    return {
      application,
      applicantName: user?.name ?? null,
      applicantEmail: user?.email ?? null,
      applicantDiscordId: discordAccount?.providerAccountId ?? null,
      admins,
    };
  },
});

// Emails every admin the full text of a newly submitted application.
export const sendNewApplicationEmail = internalAction({
  args: { applicationId: v.id("applications") },
  handler: async (ctx, args) => {
    const data = await ctx.runQuery(internal.adminNotifications.getApplicationEmailData, {
      applicationId: args.applicationId,
    });
    if (!data) return;

    const recipients = pickRecipients(data.admins);
    if (recipients.length === 0) {
      console.warn("New application received but no admin has an email address on file.");
      return;
    }

    const email = buildApplicationEmail({
      application: data.application,
      applicantName: data.applicantName,
      applicantEmail: data.applicantEmail,
      applicantDiscordId: data.applicantDiscordId,
      imageCount: data.application.mocImageIds.length,
      siteUrl: siteUrl(),
    });
    for (const recipient of recipients) {
      await sendEmail({ to: recipient.email, ...email });
    }
  },
});
