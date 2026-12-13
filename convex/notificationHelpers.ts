// Helpers for notification emails (admin changes and new applications).
//
// Nothing here imports Convex, so every function can be unit tested on its own.
// Anything an applicant typed is untrusted: it is HTML-escaped before it goes
// into an email, and subjects have control characters removed.

// ---------- Small utilities ----------

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

// Escapes text and keeps line breaks.
function htmlWithBreaks(value: string): string {
  return escapeHtml(value).replace(/\r?\n/g, "<br>");
}

// Makes text safe for an email subject: one line, no control characters.
export function cleanSubject(value: string, maxLength = 120): string {
  const oneLine = value.replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim();
  return oneLine.length > maxLength ? `${oneLine.slice(0, maxLength - 1)}…` : oneLine;
}

// Which Discord IDs were added to / removed from the admin list.
export function diffAdminIds(previous: string[], current: string[]) {
  const before = new Set(previous);
  const after = new Set(current);
  return {
    added: current.filter((id) => !before.has(id)),
    removed: previous.filter((id) => !after.has(id)),
  };
}

export interface Person {
  discordId: string;
  name: string | null;
  email: string | null;
}

export function describePerson(person: Person): string {
  const who = person.name?.trim() || "Unknown user";
  return `${who} (Discord ID ${person.discordId})`;
}

// Unique recipients that have an email address (case-insensitive).
export function pickRecipients(people: Person[]): { email: string; name: string | null }[] {
  const seen = new Set<string>();
  const result: { email: string; name: string | null }[] = [];
  for (const person of people) {
    const email = person.email?.trim();
    if (!email) continue;
    const key = email.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push({ email, name: person.name });
  }
  return result;
}

export interface BuiltEmail {
  subject: string;
  html: string;
  text: string;
}

const SIGN_OFF = "Sent automatically by the BobaLUG website.";

// ---------- Admin change email ----------

export function buildAdminChangeEmail(input: {
  added: Person[];
  removed: Person[];
  current: Person[];
  // The admin who made the change, or null when it was made outside the website
  // (for example by editing settings in the Convex dashboard).
  actor: Person | null;
  siteUrl: string;
}): BuiltEmail {
  const { added, removed, current, actor, siteUrl } = input;

  const changedBy = actor
    ? `Changed by: ${describePerson(actor)}`
    : "Changed outside the website (for example in the Convex dashboard).";
  const adminLink = siteUrl ? `${siteUrl}/admin?section=admins` : "";

  const textLines: string[] = ["The list of BobaLUG website admins has changed.", ""];
  if (added.length) {
    textLines.push("Added:", ...added.map((p) => `  - ${describePerson(p)}`), "");
  }
  if (removed.length) {
    textLines.push("Removed:", ...removed.map((p) => `  - ${describePerson(p)}`), "");
  }
  textLines.push(changedBy, "");
  textLines.push("Admins now:", ...current.map((p) => `  - ${describePerson(p)}`), "");
  textLines.push("If you did not expect this change, review it right away.");
  if (adminLink) textLines.push(`Admin list: ${adminLink}`);
  textLines.push("", SIGN_OFF);

  const list = (people: Person[]) =>
    `<ul>${people.map((p) => `<li>${escapeHtml(describePerson(p))}</li>`).join("")}</ul>`;
  const html = [
    "<p>The list of BobaLUG website admins has changed.</p>",
    added.length ? `<p><strong>Added</strong></p>${list(added)}` : "",
    removed.length ? `<p><strong>Removed</strong></p>${list(removed)}` : "",
    `<p>${escapeHtml(changedBy)}</p>`,
    `<p><strong>Admins now</strong></p>${list(current)}`,
    "<p>If you did not expect this change, review it right away.</p>",
    adminLink ? `<p><a href="${escapeHtml(adminLink)}">Open the admin list</a></p>` : "",
    `<p style="color:#666;font-size:12px">${SIGN_OFF}</p>`,
  ]
    .filter(Boolean)
    .join("\n");

  return { subject: "BobaLUG website: the admin list changed", html, text: textLines.join("\n") };
}

// ---------- New application email ----------

export interface ApplicationEmailData {
  _id: string;
  submittedAt: number;
  age: number;
  location: string;
  appliedBefore: boolean;
  previousApplications?: number;
  instagramUsername?: string;
  flickrUsername?: string;
  youtubeChannel?: string;
  youtubeExperience?: string;
  otherSocialMedia?: string;
  yearsBuilding: string;
  selfRating: number;
  mocsPerMonth: number;
  mocSize: string;
  activityLevel: number;
  aboutYourself: string;
  communityThrive: string;
  collaborationExample: string;
  handleDisagreements: string;
  buildStrengths: string;
  challengeOvercome: string;
  favoriteTheme: string;
  conventions?: string;
  communityMotivation: string;
  legoAmbitions: string;
  improvementArea: string;
  whyJoin: string;
  questionsForUs?: string;
}

type Row = [label: string, value: string | undefined];
interface Section {
  title: string;
  rows: Row[];
  // Long free-text answers are shown as question + answer blocks.
  longText?: boolean;
}

export function buildApplicationEmail(input: {
  application: ApplicationEmailData;
  applicantName: string | null;
  applicantEmail: string | null;
  applicantDiscordId: string | null;
  imageCount: number;
  siteUrl: string;
}): BuiltEmail {
  const { application: a, applicantName, applicantEmail, applicantDiscordId, imageCount, siteUrl } =
    input;

  const name = applicantName?.trim() || "Unknown applicant";
  const link = siteUrl
    ? `${siteUrl}/admin?section=applications&app=${encodeURIComponent(a._id)}`
    : "";
  const submitted = new Date(a.submittedAt).toUTCString();

  const sections: Section[] = [
    {
      title: "About the applicant",
      rows: [
        ["Name", name],
        ["Email", applicantEmail ?? undefined],
        ["Discord ID", applicantDiscordId ?? undefined],
        ["Age", String(a.age)],
        ["Location", a.location],
        [
          "Applied before",
          a.appliedBefore
            ? `Yes${a.previousApplications ? ` (${a.previousApplications} previous)` : ""}`
            : "No",
        ],
        ["Submitted", submitted],
      ],
    },
    {
      title: "Social media",
      rows: [
        ["Instagram", a.instagramUsername],
        ["Flickr", a.flickrUsername],
        ["YouTube channel", a.youtubeChannel],
        ["YouTube experience", a.youtubeExperience],
        ["Other", a.otherSocialMedia],
      ],
    },
    {
      title: "Building experience",
      rows: [
        ["Years building", a.yearsBuilding],
        ["Self rating", `${a.selfRating}/10`],
        ["MOCs per month", String(a.mocsPerMonth)],
        ["Typical MOC size", a.mocSize],
        ["Activity level", `${a.activityLevel}/5`],
        [
          "MOC images",
          imageCount > 0
            ? `${imageCount} uploaded (view them in the admin panel)`
            : "None uploaded",
        ],
      ],
    },
    {
      title: "Questions",
      longText: true,
      rows: [
        ["Tell us about yourself and how you got into the LEGO hobby", a.aboutYourself],
        ["What makes a LEGO community thrive, and how would you contribute?", a.communityThrive],
        [
          "How do you approach collaboration? Share an example of a team project.",
          a.collaborationExample,
        ],
        ["How do you handle disagreements with others?", a.handleDisagreements],
        ["What do you think you build better than others in your MOCs?", a.buildStrengths],
        [
          "Describe a challenge you faced while building and how you overcame it.",
          a.challengeOvercome,
        ],
        ["Favorite theme to build?", a.favoriteTheme],
        ["LEGO conventions? (Optional)", a.conventions],
        [
          "What motivates you to be involved in a community? How do you stay engaged?",
          a.communityMotivation,
        ],
        ["What are your ambitions within the LEGO community?", a.legoAmbitions],
        ["What's one thing you could improve on in MOC building?", a.improvementArea],
        ["Why do you want to join BobaLUG?", a.whyJoin],
        ["Any questions for us? (Optional)", a.questionsForUs],
      ],
    },
  ];

  const textLines: string[] = [`New membership application from ${name}`, ""];
  const htmlParts: string[] = [`<h2>New membership application from ${escapeHtml(name)}</h2>`];
  if (link) htmlParts.push(`<p><a href="${escapeHtml(link)}">Open this application in the admin panel</a></p>`);

  for (const section of sections) {
    const rows = section.rows.filter(([, value]) => value !== undefined && value.trim() !== "");
    if (rows.length === 0) continue;
    textLines.push(section.title.toUpperCase(), "");
    htmlParts.push(`<h3>${escapeHtml(section.title)}</h3>`);
    for (const [label, value] of rows) {
      const text = value as string;
      if (section.longText) {
        textLines.push(label, text, "");
        htmlParts.push(
          `<p><strong>${escapeHtml(label)}</strong><br>${htmlWithBreaks(text)}</p>`
        );
      } else {
        textLines.push(`${label}: ${text}`);
        htmlParts.push(`<div><strong>${escapeHtml(label)}:</strong> ${htmlWithBreaks(text)}</div>`);
      }
    }
    textLines.push("");
  }

  if (link) textLines.push(`Admin panel: ${link}`, "");
  textLines.push(SIGN_OFF);
  htmlParts.push(`<p style="color:#666;font-size:12px">${SIGN_OFF}</p>`);

  return {
    subject: cleanSubject(`New BobaLUG membership application: ${name}`),
    html: `<div style="font-family:Arial,Helvetica,sans-serif;line-height:1.5">${htmlParts.join("\n")}</div>`,
    text: textLines.join("\n"),
  };
}

// ---------- Sending (Resend) ----------

// Sends one email through Resend (https://resend.com). Never throws. Returns
// true when the email was accepted. If no API key / sender is configured it
// logs and returns false, so the rest of the site keeps working before email
// has been set up.
export async function sendEmail(message: {
  to: string;
  subject: string;
  html: string;
  text: string;
}): Promise<boolean> {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.EMAIL_FROM;
  if (!apiKey || !from) {
    console.warn(
      "Email not sent: RESEND_API_KEY and EMAIL_FROM must both be set in the Convex environment variables."
    );
    return false;
  }

  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from,
        to: [message.to],
        subject: message.subject,
        html: message.html,
        text: message.text,
      }),
    });
    if (!response.ok) {
      const body = await response.text().catch(() => "");
      console.error(`Email to ${message.to} failed: ${response.status} ${body.slice(0, 300)}`);
      return false;
    }
    return true;
  } catch (error) {
    console.error(`Email to ${message.to} failed:`, error);
    return false;
  }
}
