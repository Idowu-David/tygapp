import nodemailer, { type Transporter } from "nodemailer";
import { env } from "../config/env";

// Gmail SMTP. Needs SMTP_USER (the Gmail address) and SMTP_PASS (a Google
// app password: Google Account -> Security -> 2-Step Verification -> App
// passwords). Gmail allows roughly 500 messages a day, plenty for a club.
//
// Without SMTP settings, outside production, emails are printed to the
// console instead so password reset can be tried locally.

let transporter: Transporter | null = null;

export const mailConfigured = () => Boolean(env.SMTP_USER && env.SMTP_PASS);

function getTransporter() {
  if (!transporter) {
    transporter = nodemailer.createTransport({
      host: "smtp.gmail.com",
      port: 465,
      secure: true,
      auth: { user: env.SMTP_USER, pass: env.SMTP_PASS },
    });
  }
  return transporter;
}

type Mail = { to: string; subject: string; text: string; html: string };

export async function sendMail(mail: Mail) {
  if (!mailConfigured()) {
    if (env.NODE_ENV === "production") {
      throw new Error("SMTP_USER and SMTP_PASS must be set in production");
    }
    console.log(
      `\n[mail: SMTP not configured, printing instead]\nTo: ${mail.to}\nSubject: ${mail.subject}\n\n${mail.text}\n`,
    );
    return;
  }

  await getTransporter().sendMail({
    from: env.MAIL_FROM ?? `TYG Reading Club <${env.SMTP_USER}>`,
    ...mail,
  });
}

function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!,
  );
}

export async function sendPasswordResetEmail(
  to: string,
  firstName: string,
  resetUrl: string,
  minutesValid: number,
) {
  const name = escapeHtml(firstName);
  const url = escapeHtml(resetUrl);

  await sendMail({
    to,
    subject: "Reset your TYG password",
    text: [
      `Hi ${firstName},`,
      "",
      "Someone asked to reset the password for your TYG Reading Club account.",
      `Open this link to choose a new one (it works for ${minutesValid} minutes, once):`,
      "",
      resetUrl,
      "",
      "If this wasn't you, ignore this email. Your password stays the same.",
    ].join("\n"),
    html: `<div style="font-family:Arial,sans-serif;max-width:480px;margin:auto;color:#1e1b4b">
  <h2 style="margin:0 0 16px">Reset your password</h2>
  <p>Hi ${name},</p>
  <p>Someone asked to reset the password for your TYG Reading Club account.</p>
  <p style="margin:24px 0">
    <a href="${url}" style="background:#1e1b4b;color:#fff;padding:12px 20px;border-radius:10px;text-decoration:none;font-weight:bold">Choose a new password</a>
  </p>
  <p style="font-size:13px;color:#64748b">This link works for ${minutesValid} minutes and can be used once.<br>
  If the button doesn't work, paste this into your browser:<br>
  <span style="word-break:break-all">${url}</span></p>
  <p style="font-size:13px;color:#64748b">If this wasn't you, ignore this email. Your password stays the same.</p>
</div>`,
  });
}
