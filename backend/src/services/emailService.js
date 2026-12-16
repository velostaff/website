import { readFileSync } from "node:fs";
import nodemailer from "nodemailer";
import { config } from "../config.js";

const coverFile = new URL("./400x-purchase-cover.jpg", import.meta.url);
const coverId = "400x-cover@keshavwithvelo.in";

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function createTransport() {
  if (!config.smtp.host || !config.smtp.user || !config.smtp.pass) return null;

  return nodemailer.createTransport({
    host: config.smtp.host,
    port: config.smtp.port,
    secure: config.smtp.port === 465,
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 15000,
    auth: {
      user: config.smtp.user,
      pass: config.smtp.pass
    }
  });
}

function actionButton(url, label, primary) {
  const fill = primary ? "#d51c26" : "#111111";
  const style = "display:block;white-space:nowrap;padding:12px 14px;font:700 14px/20px 'Segoe UI',Arial,sans-serif;text-decoration:none";
  const icon = primary ? "↓" : url ? "<span style='display:inline-block;vertical-align:middle;background:#fff;border-radius:2px;padding:3px 4px 3px 5px;font-size:0;line-height:0'><span style='display:inline-block;width:0;height:0;border-top:4px solid transparent;border-bottom:4px solid transparent;border-left:6px solid #000'></span></span>" : "·";
  const content = `<span aria-hidden="true" style="color:${primary ? "#ffffff" : url ? "#ff5255" : "#99949a"}">${icon}</span>&nbsp;&nbsp;${label}`;
  return `<table role="presentation" cellspacing="0" cellpadding="0" width="100%"><tr>
    <td bgcolor="${fill}" style="border:1px solid ${primary ? fill : url ? "#656569" : "#37373a"};border-radius:5px">
      ${url ? `<a href="${url}" style="${style};color:#fff">${content}</a>` : `<span style="${style};color:#b9b6bc">${content}</span>`}
    </td></tr></table>`;
}

export function buildPurchaseEmail({ name, email, licenseKey, links, gift, replacement }) {
  const editions = [
    { years: "2019–2022", download: links.legacy },
    { years: "2023–2027", download: links.current, tutorial: "https://www.youtube.com/watch?v=veyYMmHpWeM" }
  ];
  const greeting = replacement ? "Hi " + name + ", your replacement 400X license is ready. Your previous key is disabled. Activate this new key on one computer." : gift
    ? "Hi " + name + ", " + gift.from + " sent you Keshav With Velo 400X as a gift."
    : "Hi " + name + ", thank you for choosing 400X.";
  const renewal = "If a link expires, sign in at keshavwithvelo.in using your activation email and full license key.";
  const subject = replacement ? "Your replacement Velo 400X license" : gift ? "A Keshav With Velo 400X gift for you" : "Your Keshav With Velo 400X downloads and license";
  const activation = "After installation, open the extension in After Effects on your main editing device. Enter the email and key above to activate it.";
  const deviceTerms = "Each license covers one device. To move your license, choose Missing license at keshavwithvelo.in. To use two computers at the same time, buy a separate license for the second computer.";
  const terms = "This is a digital product. Sales are final once your license is delivered by email, subject to applicable law. Do not share, resell, leak, modify, or redistribute the extension or included assets.";
  const text = [
    subject, greeting, gift?.message || "", renewal,
    ...editions.map(e => `400X · After Effects ${e.years}\nDownload: ${e.download}\n` +
      (e.tutorial ? `Watch tutorial first: ${e.tutorial}` : "Tutorial coming soon.")),
    `Activation email: ${email}\nActivation key: ${licenseKey}`, activation, "Terms and conditions", deviceTerms, terms
  ].join("\n\n");

  const cards = editions.map(e => `
    <tr><td style="border-top:1px solid #303030;padding:18px 0">
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr>
        <td class="edition-info" valign="middle" style="padding:0 12px 0 0">
          <div style="color:#bfbfbf;font:600 12px/18px 'Segoe UI',Arial,sans-serif">400X for After Effects</div>
          <h2 style="color:#fafafa;margin:3px 0;font:normal 31px/1.12 Georgia,serif;letter-spacing:-.8px">${e.years}</h2>
        </td>
        <td class="edition-actions" width="228" valign="middle">
          ${actionButton(e.tutorial, e.tutorial ? "Watch tutorial first" : "Tutorial coming soon", false)}
          <div aria-hidden="true" style="height:8px;font-size:1px;line-height:8px">&nbsp;</div>
          ${actionButton(e.download, "Download 400X", true)}
        </td>
      </tr></table>
    </td></tr>`).join("");

  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><style>@media(max-width:520px){.edition-info,.edition-actions{display:block!important;width:auto!important}.edition-actions{padding-top:6px!important}.outer-pad{padding:0!important}.sheet{padding:16px!important}}</style></head><body style="margin:0;background:#000">
    <div style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all">Your 400X downloads, installation guide and activation details are inside.</div>
    <table role="presentation" width="100%" bgcolor="#000000" cellspacing="0" cellpadding="0" style="font:15px/1.55 'Segoe UI',Helvetica,Arial,sans-serif;color:#ddd">
      <tr><td class="outer-pad" align="center" style="padding:24px 8px">
      <table role="presentation" width="100%" bgcolor="#030303" cellspacing="0" cellpadding="0" style="max-width:640px;border:1px solid #303033">
        <tr><td style="font-size:0"><img src="cid:${coverId}" width="640" alt="Keshav With Velo 400X · After Effects extension" style="display:block;width:100%;height:auto;color:#fff;font:24px Arial,sans-serif"></td></tr>
        <tr><td class="sheet" style="padding:24px 24px 9px">
          <h1 style="margin:0 0 6px;color:#fff;font:700 27px/1.15 'SF Pro','SF Pro Display',-apple-system,BlinkMacSystemFont,'Segoe UI',Arial,sans-serif;letter-spacing:-.8px">Choose your edition</h1>
          <p style="margin:0;color:#c7c7ca">${escapeHtml(greeting)} Pick the years that match your After Effects installation.</p>
          ${gift?.message ? '<blockquote style="color:#fff;margin:14px 0">' + escapeHtml(gift.message) + "</blockquote>" : ""}
          <p style="color:#bbb;font-size:13px">${renewal}</p>
        </td></tr>
        <tr><td class="sheet" style="padding:10px 24px 2px"><table role="presentation" width="100%" cellspacing="0" cellpadding="0">${cards}</table></td></tr>
        <tr><td class="sheet" style="padding:12px 24px 24px">
          <h2 style="color:#fff;margin:4px 0 10px;font-size:20px">Your activation details</h2>
          <table role="presentation" width="100%" bgcolor="#0c0c0c" cellspacing="0" cellpadding="0" style="border:1px solid #343434;border-radius:6px"><tr><td style="padding:16px;word-break:break-word">
            <div style="font-size:12px;color:#c2c2c8">Activation email</div>
            <div style="color:#fff"><a href="mailto:${escapeHtml(email)}" style="color:#ffffff !important;text-decoration:underline"><span style="color:#ffffff">${escapeHtml(email)}</span></a></div>
            <div style="margin-top:12px;font-size:12px;color:#c2c2c8">Activation key</div>
            <strong style="font:700 19px/1.5 'SF Pro','SF Pro Display',-apple-system,BlinkMacSystemFont,'Segoe UI',Arial,sans-serif;letter-spacing:.6px;color:#fff">${escapeHtml(licenseKey)}</strong>
          </td></tr></table>
          <p style="margin:12px 0 0">${activation}</p>
        </td></tr>
        <tr><td bgcolor="#030303" style="border-top:1px solid #303033;padding:18px 22px;color:#b9b9bf;font-size:12px"><h2 style="margin:0 0 10px;color:#f6f4f0;font:700 17px/1.2 Helvetica,Arial,sans-serif">Terms and conditions</h2>
          <p style="margin:0 0 10px;border-left:2px solid #ff393e;padding-left:12px;font-size:14px;color:#ededee">${deviceTerms}</p>
          ${terms}</td></tr>
      </table></td></tr></table></body></html>`;
  return { subject, text, html };
}

export async function sendWithResend({ email, subject, text, html, cover = true }) {
  if (!config.resend.apiKey) return null;

  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    signal: AbortSignal.timeout(15000),
    headers: {
      Authorization: `Bearer ${config.resend.apiKey}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      from: config.resend.from,
      to: email,
      subject,
      text,
      html,
      attachments: !cover ? undefined : [{ filename: "400x-cover.jpg", content_id: coverId, content: readFileSync(coverFile).toString("base64") }]
    })
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data?.id) {
    const message = "Resend did not confirm acceptance.";
    const error = new Error(message);
    error.provider = "resend";
    error.status = response.status;
    throw error;
  }

  return { sent: true, provider: "resend", id: data.id };
}

export async function sendWithSmtp({ email, subject, text, html, cover = true }) {
  const transport = createTransport();
  if (!transport) return null;

  const info = await transport.sendMail({
    from: config.smtp.from,
    to: email,
    subject,
    text,
    html,
    attachments: !cover ? undefined : [{ filename: "400x-cover.jpg", cid: coverId, content: readFileSync(coverFile), contentType: "image/jpeg" }]
  });

  if (!info.accepted?.length) throw Error("Mail server did not accept the recipient");
  return { sent: true, provider: "smtp", id: info.messageId };
}

export async function sendPurchaseEmail(details) {
  const { email } = details;
  const { subject, text, html } = buildPurchaseEmail(details);
  const failures = [];

  try {
    const resendDelivery = await sendWithResend({ email, subject, text, html });
    if (resendDelivery) return resendDelivery;
  } catch (error) {
    failures.push({
      provider: "resend",
      status: error.status || null,
      message: "Resend delivery failed"
    });
    console.error("[resend email failed; trying smtp fallback]", {
      status: error.status || null,
      message: "Resend delivery failed"
    });
  }

  try {
    const smtpDelivery = await sendWithSmtp({ email, subject, text, html });
    if (smtpDelivery) {
      return failures.length
        ? { ...smtpDelivery, fallbackUsed: true, failedProviders: failures }
        : smtpDelivery;
    }
  } catch (error) {
    failures.push({
      provider: "smtp",
      status: error.responseCode || null,
      message: "SMTP delivery failed"
    });
    console.error("[smtp email failed]", {
      status: error.responseCode || null,
      message: "SMTP delivery failed"
    });
  }

  console.error("[purchase email not delivered]", {
    failedProviders: failures.map((failure) => failure.provider)
  });
  return {
    sent: false,
    error: failures.length ? "all_email_providers_failed" : "email_not_configured",
    failedProviders: failures
  };
}
