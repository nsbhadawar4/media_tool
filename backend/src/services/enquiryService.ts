import { env } from '../config/env';
import type { EnquiryInput } from '../validators/enquiryValidators';
import { AppError } from '../utils/AppError';
import { getEmailProvider, logEmailFailure } from './email';

/** Where enquiries go: the same address the Contact page shows (supportEmail in frontend/lib/site.ts). */
export function enquiryRecipient(): string | null {
  for (const raw of [env.SUPPORT_EMAIL, env.EMAIL_FROM]) {
    const value = raw?.trim();
    if (!value) continue;
    const address = (/<([^>]+)>/.exec(value)?.[1] ?? value).trim();
    if (/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(address)) return address;
  }
  return null;
}

function escapeHtml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/**
 * Emails an enquiry to support, with the sender as Reply-To. It is not stored, so the email is the
 * only copy: the send is awaited and a failure is reported, never answered as if it had arrived.
 */
export async function sendEnquiry({ name, email, topic, message }: EnquiryInput): Promise<void> {
  try {
    const provider = getEmailProvider();
    const to = enquiryRecipient();
    // The console provider delivers nothing; that is fine while developing, not on a live site.
    if (env.isProduction && provider.name === 'console') throw new Error('EMAIL_PROVIDER=console does not deliver email');
    if (!to && provider.name !== 'console') throw new Error('Set SUPPORT_EMAIL (or EMAIL_FROM) to receive enquiries');

    const row = (label: string, value: string) => `<p style="margin:0 0 8px"><strong>${label}:</strong> ${escapeHtml(value)}</p>`;
    await provider.send({
      to: to ?? 'support (not configured)',
      replyTo: email,
      subject: `Enquiry: ${topic} (${name})`,
      text: `Name: ${name}\nEmail: ${email}\nTopic: ${topic}\n\n${message}\n\nSent from the Contact page. Reply to this email to answer ${name}.`,
      html:
        `<div style="font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:1.5;color:#1f2937;max-width:560px;margin:0 auto;padding:16px">` +
        row('Name', name) +
        row('Email', email) +
        row('Topic', topic) +
        `<p style="margin:16px 0;padding:16px;background:#f3f4f6;border-radius:8px;white-space:pre-wrap">${escapeHtml(message).replace(/\n/g, '<br>')}</p>` +
        `<p style="margin:0;font-size:14px;color:#6b7280">Sent from the Contact page. Reply to this email to answer ${escapeHtml(name)}.</p>` +
        `</div>`,
    });
  } catch (err) {
    logEmailFailure('deliver an enquiry', err);
    throw AppError.unavailable('We couldn’t send your message right now. Please try again in a few minutes.', 'ENQUIRY_NOT_SENT');
  }
}
