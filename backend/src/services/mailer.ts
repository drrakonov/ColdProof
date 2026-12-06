import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import nodemailer from 'nodemailer';
import {
  SafeTestSendRequestSchema,
  type SafeTestSendRequest,
  type SafeTestSendResponse,
  type StartupFounder,
} from '@founder-outreach/shared';
import { env, isSmtpConfigured } from '../config/env.js';
import { getDb } from '../db/client.js';
import { HttpError } from '../errors.js';
import { getFounderById } from './foundersService.js';
import { upsertOutreachFromTestSend } from './outreachService.js';
import { assertSafeTestEmail, getProfile } from './profileService.js';

export interface MailPayload {
  from: string;
  to: string;
  subject: string;
  text: string;
}

export type MailDispatcher = (payload: MailPayload) => Promise<{ messageId: string }>;

export function formatSafeTestEmailPayload(params: {
  recipientTestEmail: string;
  founder: StartupFounder;
  subject: string;
  body: string;
}): MailPayload {
  const { recipientTestEmail, founder, subject, body } = params;

  const banner = [
    '============================================================',
    'COLDPROOF SAFE TEST SEND (NO REAL FOUNDER WAS EMAILED)',
    `Intended Founder     : ${founder.founder_name} (${founder.role}, ${founder.company_name})`,
    `Intended Address     : ${founder.predicted_email || 'N/A'} [BLOCKED BY SAFETY GUARD]`,
    `Delivered Strictly To: ${recipientTestEmail}`,
    '============================================================',
  ].join('\n');

  const senderEmail = env.GMAIL_USER && isSmtpConfigured()
    ? env.GMAIL_USER
    : recipientTestEmail;

  const cleanSubject = subject.replace(/[\r\n]+/g, ' ').trim();
  return {
    from: `"${env.MAIL_FROM_NAME}" <${senderEmail}>`,
    to: recipientTestEmail,
    subject: `[TEST SEND · ${founder.company_name}] ${cleanSubject}`,
    text: `${banner}\n\n${body.trim()}`,
  };
}

async function defaultGmailDispatch(payload: MailPayload): Promise<{ messageId: string }> {
  const transporter = nodemailer.createTransport({
    host: 'smtp.gmail.com',
    port: 465,
    secure: true,
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 15000,
    auth: {
      user: env.GMAIL_USER.trim(),
      pass: env.GMAIL_APP_PASSWORD.trim(),
    },
  });

  try {
    const info = await transporter.sendMail(payload);
    return { messageId: info.messageId };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    throw new HttpError(502, `Failed to deliver test email via Gmail SMTP: ${message}`);
  }
}

export async function sendSafeTestEmail(
  input: SafeTestSendRequest,
  options: {
    db?: DatabaseSync;
    dispatcher?: MailDispatcher;
    dryRunOverride?: boolean;
  } = {}
): Promise<SafeTestSendResponse> {
  const db = options.db ?? getDb();
  const validated = SafeTestSendRequestSchema.parse(input);

  const profile = getProfile(validated.profile_id, db);
  if (!profile) {
    throw new HttpError(
      400,
      'Please complete your profile and set your test_email before sending a test email.'
    );
  }

  const founder = getFounderById(validated.founder_id, db);
  if (!founder) {
    throw new HttpError(404, `Founder "${validated.founder_id}" not found.`);
  }

  // Re-check at send time so founder addresses/domains can never be targeted.
  assertSafeTestEmail(profile.test_email, db);
  const targetEmail = profile.test_email.trim();
  const normalizedTarget = targetEmail.toLowerCase();
  if (
    normalizedTarget === founder.predicted_email.toLowerCase() ||
    founder.candidate_emails.some((c) => c.toLowerCase() === normalizedTarget)
  ) {
    throw new HttpError(403, 'Safety guard blocked sending directly to founder email.');
  }

  const mailPayload = formatSafeTestEmailPayload({
    recipientTestEmail: targetEmail,
    founder,
    subject: validated.subject,
    body: validated.body,
  });

  if (mailPayload.to !== targetEmail || 'cc' in mailPayload || 'bcc' in mailPayload) {
    throw new HttpError(403, 'Safety guard blocked invalid outbound mail payload.');
  }

  const isDryRun = options.dryRunOverride ?? env.SMTP_DRY_RUN;
  let messageId: string;

  if (options.dispatcher) {
    const result = await options.dispatcher(mailPayload);
    messageId = result.messageId;
  } else if (isDryRun) {
    messageId = `dry-run-${crypto.randomUUID()}`;
    console.log(
      `[SafeTestSend DRY RUN] to=${mailPayload.to} intended=${founder.predicted_email} subject="${mailPayload.subject}"`
    );
  } else if (!isSmtpConfigured()) {
    throw new HttpError(
      503,
      'Gmail SMTP is not configured. Set GMAIL_USER and GMAIL_APP_PASSWORD in .env (or set SMTP_DRY_RUN=true for local dry-run testing).'
    );
  } else {
    const result = await defaultGmailDispatch(mailPayload);
    messageId = result.messageId;
  }

  const sentAt = new Date().toISOString();
  const outreach = upsertOutreachFromTestSend(
    {
      outreach_id: validated.outreach_id,
      profile_id: validated.profile_id,
      founder_id: founder.id,
      subject: validated.subject,
      body: validated.body,
      notes: validated.notes,
      grounded_facts: validated.grounded_facts,
      test_sent_to: targetEmail,
      sent_at: sentAt,
    },
    db
  );

  return {
    outreach,
    delivered_to: targetEmail,
    intended_founder: {
      name: founder.founder_name,
      company: founder.company_name,
      predicted_email: founder.predicted_email,
    },
    message_id: messageId,
    dry_run: Boolean(isDryRun && !options.dispatcher),
  };
}
