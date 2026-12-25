import nodemailer from "nodemailer";

let cachedSmtpTransporter = null;
let cachedSmtpKey = "";

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function getEmailProvider() {
  if (process.env.RESEND_API_KEY?.trim()) return "resend";
  if (process.env.SMTP_USER?.trim() && process.env.SMTP_PASS?.trim()) return "smtp";
  return "demo";
}

export function isRealEmailConfigured() {
  return getEmailProvider() !== "demo";
}

function getSmtpTransporter() {
  const host = process.env.SMTP_HOST?.trim() || "smtp.gmail.com";
  const port = Number(process.env.SMTP_PORT || 465);
  const secure = process.env.SMTP_SECURE
    ? process.env.SMTP_SECURE === "true"
    : port === 465;
  const user = process.env.SMTP_USER?.trim() || "";
  const pass = process.env.SMTP_PASS?.trim() || "";

  const key = `${host}:${port}:${secure}:${user}`;
  if (cachedSmtpTransporter && cachedSmtpKey === key) {
    return cachedSmtpTransporter;
  }

  cachedSmtpTransporter = nodemailer.createTransport({
    host,
    port,
    secure,
    pool: true,
    maxConnections: 3,
    connectionTimeout: 8000,
    greetingTimeout: 8000,
    socketTimeout: 10000,
    auth: { user, pass },
  });
  cachedSmtpKey = key;
  return cachedSmtpTransporter;
}

async function sendViaResend({ to, subject, text, html }) {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  const from = process.env.EMAIL_FROM?.trim() || "Mall <onboarding@resend.dev>";

  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from,
      to: [to],
      subject,
      text,
      html,
    }),
    signal: AbortSignal.timeout(8000),
  });

  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    const errMsg = body?.message || `Resend HTTP ${response.status}`;
    throw new Error(errMsg);
  }
  return { sent: true, provider: "resend" };
}

async function sendViaSmtp({ to, subject, text, html }) {
  const from =
    process.env.EMAIL_FROM?.trim() || `Mall <${process.env.SMTP_USER?.trim()}>`;
  const transporter = getSmtpTransporter();
  await transporter.sendMail({
    from,
    to,
    subject,
    text,
    html,
  });
  return { sent: true, provider: "smtp" };
}

export async function sendEmail({ to, subject, text, html }) {
  const hasResend = Boolean(process.env.RESEND_API_KEY?.trim());
  const hasSmtp = Boolean(
    process.env.SMTP_USER?.trim() && process.env.SMTP_PASS?.trim()
  );

  if (!hasResend && !hasSmtp) {
    return { sent: false, provider: "demo" };
  }

  let lastError = null;
  if (hasResend) {
    try {
      return await sendViaResend({ to, subject, text, html });
    } catch (err) {
      lastError = err;
      console.error("[Mall Email] Resend failed:", err.message);
    }
  }

  if (hasSmtp) {
    try {
      return await sendViaSmtp({ to, subject, text, html });
    } catch (err) {
      lastError = err;
      console.error("[Mall Email] SMTP failed:", err.message);
    }
  }

  throw lastError || new Error("Impossible d'envoyer l'e-mail.");
}

function buildCodeEmailHtml({ heading, greeting, intro, code, outro }) {
  return `
<!doctype html>
<html lang="fr">
  <body style="margin:0;padding:24px;background-color:#f8fafc;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#0f172a;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:520px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:16px;overflow:hidden;">
      <tr>
        <td style="padding:24px 28px;background:#4f46e5;color:#ffffff;">
          <div style="font-size:20px;font-weight:700;letter-spacing:-0.02em;">Mall</div>
        </td>
      </tr>
      <tr>
        <td style="padding:28px;">
          <h1 style="margin:0 0 12px;font-size:20px;font-weight:700;color:#0f172a;">${escapeHtml(heading)}</h1>
          <p style="margin:0 0 12px;font-size:15px;line-height:1.5;color:#334155;">${escapeHtml(greeting)}</p>
          <p style="margin:0 0 20px;font-size:15px;line-height:1.5;color:#334155;">${escapeHtml(intro)}</p>
          <div style="margin:0 0 20px;padding:16px;border-radius:12px;background:#eef2ff;border:1px solid #c7d2fe;text-align:center;">
            <span style="font-size:30px;font-weight:700;letter-spacing:6px;color:#3730a3;font-family:monospace;">${escapeHtml(code)}</span>
          </div>
          <p style="margin:0;font-size:13px;line-height:1.5;color:#64748b;">${escapeHtml(outro)}</p>
        </td>
      </tr>
    </table>
  </body>
</html>`.trim();
}

export async function sendVerificationCodeEmail({ to, firstName, code }) {
  const greeting = firstName ? `Bonjour ${firstName},` : "Bonjour,";
  const subject = `${code} — Vérifiez votre adresse e-mail sur Mall`;
  const text = `${greeting}\n\nVoici votre code de vérification Mall : ${code}\nCe code expire dans 30 minutes.\n\nSi vous n'êtes pas à l'origine de cette inscription, ignorez cet e-mail.`;
  const html = buildCodeEmailHtml({
    heading: "Vérifiez votre adresse e-mail",
    greeting,
    intro: "Saisissez le code à 6 chiffres ci-dessous pour activer votre compte Mall :",
    code,
    outro: "Ce code est valable 30 minutes. Si vous n'êtes pas à l'origine de cette demande, vous pouvez ignorer cet e-mail.",
  });

  const result = await sendEmail({ to, subject, text, html });
  if (result.provider === "demo") {
    console.info("[Mall] Verification code generated (demo provider — configure RESEND_API_KEY or SMTP_* for real delivery).");
    if (process.env.NODE_ENV !== "production" && process.env.ALLOW_DEV_OTP_CONSOLE === "true") {
      console.info(`[Mall][DEV_ONLY] Verification OTP: ${code}`);
    }
  }
  return result;
}

export async function sendPasswordResetCodeEmail({ to, firstName, code }) {
  const greeting = firstName ? `Bonjour ${firstName},` : "Bonjour,";
  const subject = `${code} — Réinitialisation de votre mot de passe Mall`;
  const text = `${greeting}\n\nVotre code de réinitialisation de mot de passe Mall est : ${code}\nCe code expire dans 30 minutes.\n\nSi vous n'avez pas demandé ce code, ignorez cet e-mail.`;
  const html = buildCodeEmailHtml({
    heading: "Réinitialisation du mot de passe",
    greeting,
    intro: "Utilisez ce code à 6 chiffres pour choisir un nouveau mot de passe sur Mall :",
    code,
    outro: "Ce code est valable 30 minutes. Si vous n'êtes pas à l'origine de cette demande, votre compte reste sécurisé.",
  });

  const result = await sendEmail({ to, subject, text, html });
  if (result.provider === "demo") {
    console.info("[Mall] Password reset code generated (demo provider — configure RESEND_API_KEY or SMTP_* for real delivery).");
    if (process.env.NODE_ENV !== "production" && process.env.ALLOW_DEV_OTP_CONSOLE === "true") {
      console.info(`[Mall][DEV_ONLY] Password reset OTP: ${code}`);
    }
  }
  return result;
}
