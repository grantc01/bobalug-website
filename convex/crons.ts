import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();

// Catches admin list changes made outside the website (for example editing
// DISCORD_WEB_ADMIN_ID in the Convex dashboard) and emails the admins.
crons.interval("check for admin changes", { hours: 1 }, internal.adminNotifications.checkAdminChanges);

export default crons;
