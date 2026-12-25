import { env } from "../env.js";

export type OutboundEmail = {
  to: string;
  subject: string;
  text: string;
  html?: string;
};

export const sentEmails: OutboundEmail[] = [];

export async function sendEmail(message: OutboundEmail) {
  sentEmails.push(message);
  if (env.emailProvider === "resend") {
    if (!env.resendApiKey) {
      console.error("RESEND_API_KEY is not configured; logging email instead of sending");
      console.log(`[email:console] to=${message.to} subject=${message.subject}\n${message.text}`);
      return;
    }
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${env.resendApiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: env.emailFrom,
        to: [message.to],
        subject: message.subject,
        text: message.text,
        html: message.html || `<p>${message.text.replaceAll("\n", "<br/>")}</p>`,
      }),
    });
    if (!response.ok) {
      const detail = await response.text();
      throw new Error(`Resend email failed: ${detail}`);
    }
    return;
  }

  console.log(`[email:console] to=${message.to} subject=${message.subject}\n${message.text}`);
}

export async function notifyUsers(emails: string[], subject: string, text: string) {
  const unique = [...new Set(emails.filter(Boolean))];
  for (const to of unique) {
    try {
      await sendEmail({ to, subject, text });
    } catch (error) {
      console.error("Notification email failed", error);
    }
  }
}
