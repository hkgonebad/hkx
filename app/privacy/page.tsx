import type { Metadata } from "next";
import { SITE_CONFIG } from "@/lib/constants";
import { canServePrivateMedia } from "@/lib/r2";
import { GA_ID, IS_VERCEL_HOSTED } from "@/lib/site";

export const metadata: Metadata = {
  title: "Privacy",
  description: "How this portfolio uses chat, contact and site usage data.",
  alternates: { canonical: "/privacy" },
};

export default function PrivacyPage() {
  const staging = process.env.APP_ENV === "staging";
  const privateMedia = canServePrivateMedia();
  const host = IS_VERCEL_HOSTED
    ? "Vercel hosts this site."
    : process.env.HOSTING_PLATFORM === "coolify" || staging
      ? "This site runs on a server managed with Coolify."
      : "This site runs on a self-managed server.";
  return (
    <article className="mx-auto max-w-3xl space-y-6 px-4 py-8 text-sm">
      <h1 className="text-xl font-semibold">Privacy</h1>
      <p>This page explains how this portfolio uses data. Contact <a className="underline" href={`mailto:${SITE_CONFIG.author.email}`}>{SITE_CONFIG.author.email}</a> with a question or a request about stored data.</p>
      <section className="space-y-2">
        <h2 className="font-semibold">Chats on your device</h2>
        <p>Conversations stay in this browser and expire after 30 days of inactivity. Clearing conversations in Settings removes this device’s copy. It does not remove server records or email copies.</p>
      </section>
      <section className="space-y-2">
        <h2 className="font-semibold">Chat and safety records</h2>
        <p>Messages and public portfolio context go to OpenRouter for replies, safety checks and search embeddings. Requests require zero data retention and deny provider data collection. This request setting does not independently prove each provider’s account settings.</p>
        <p>The server keeps messages, conversation IDs, request outcomes, model usage and safety logs so the owner can review answers, handle abuse and investigate errors. Network and browser identifiers are hashed with a private key. Full messages can contain personal information; these records are not anonymous.</p>
        <p>The cleanup target is 30 days for chats, usage, safety logs and site events. Cleanup needs a working scheduled job. It is not yet verified on this deployment, so older records may remain longer. Admin access is restricted to the site owner. The owner can delete a transcript; separate usage and safety records can remain until cleanup.</p>
      </section>
      <section className="space-y-2">
        <h2 className="font-semibold">Contact messages</h2>
        <p>A contact message is submitted only after you review and confirm it. Drafts may be stored before confirmation and expire after 30 minutes. Confirmed names, email addresses and messages have a 12-month cleanup target. If email notices are enabled, confirmed contact details also go to the owner’s mailbox. Mailbox copies follow that mailbox’s rules. Starting a chat does not send an email.</p>
      </section>
      <section className="space-y-2">
        <h2 className="font-semibold">Robot and Easter eggs</h2>
        <p>Robot reacts to pointer movement, scrolling and the state of a chat reply on your device. Its settings stay in this browser. The game uses a separate 30-day cookie. The server keeps a hash of the game ID, section names, short-lived challenges and progress. The game does not send pointer positions, chat text or full page addresses.</p>
        <p>Clearing cookies starts a new game. You can choose to request a reward review. Your name, email and request details have a 12-month cleanup target.</p>
      </section>
      <section className="space-y-2">
        <h2 className="font-semibold">Optional site usage</h2>
        <p>Optional tracking is off until you turn on “Share site usage” in Settings. You can turn it off there at any time. Turning it off reloads the page so previously loaded tracking stops. Browser cookies from earlier tracking may remain until you clear them in your browser. Do Not Track and private admin or saved-chat routes also prevent these trackers from loading.</p>
        <p>When enabled, custom site events record actions, a browser session ID, limited event fields, page paths, referring origins and browser/device types. Network and browser identifiers are hashed.
          {!staging && IS_VERCEL_HOSTED && " Vercel Analytics and Speed Insights receive usage and performance information."}
          {!staging && GA_ID && " Google Analytics receives usage information."}
          {" "}Your choice is stored on this device. Essential chat, contact and security processing does not depend on this choice.</p>
      </section>
      <section className="space-y-2">
        <h2 className="font-semibold">Hosting and other services</h2>
        <p>{host} PostgreSQL stores portfolio content and server records. {privateMedia ? "Uploaded files are kept in private storage." : "Cloudflare R2 stores uploaded files."} If email notices are enabled, the email service handles them. These services may keep their own operational logs. External websites and embedded videos use their own privacy rules.</p>
      </section>
    </article>
  );
}
