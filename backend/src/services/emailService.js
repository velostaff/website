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

const store = "https://keshavwithvelo.in/";
const font = "-apple-system,BlinkMacSystemFont,'Segoe UI',Arial,sans-serif";
const table = 'role="presentation" cellspacing="0" cellpadding="0" border="0"';
const linkStyle = "color:#bc1232;text-decoration:none;font-weight:600";

// Small store mark for messages that do not have a product cover.
export const mailBrand = `<table ${table} style="margin:0 0 22px"><tr>
  <td width="54"><img width="44" height="44" src="${store}favicon-96x96.png?v=kv1" alt="" style="display:block;border-radius:12px;border:0"></td>
  <td style="font:700 18px/24px ${font};color:#19191d;letter-spacing:-.5px">Keshav With Velo</td>
</tr></table>`;

function editionRow({ years, download, tutorial }, index) {
  const rule = index ? "border-top:1px solid #e6e6ec;" : "";
  return `<tr><td style="${rule}padding:19px 0">
    <table ${table} width="100%"><tr>
      <td class="ae" width="58" valign="middle">
        <table ${table} width="44"><tr>
          <td width="44" height="44" align="center" bgcolor="#171339" style="border-radius:11px;color:#b8adff;font:600 21px/44px ${font};letter-spacing:-1px">Ae</td>
        </tr></table>
      </td>
      <td valign="middle" style="font-family:${font};padding-right:6px">
        <h3 style="margin:0 0 4px;font-size:17px;line-height:22px;font-weight:650;color:#19191d;letter-spacing:-.4px"><span class="app-name">After Effects </span>${years}</h3>
        <a href="${escapeHtml(tutorial)}" aria-label="Watch the After Effects ${years} tutorial" style="${linkStyle};font-size:14px;line-height:21px">Watch tutorial&nbsp;&#8250;</a>
      </td>
      <td align="right" valign="middle">
        <table ${table} align="right"><tr>
          <td align="center" bgcolor="#df1036" style="border-radius:32px;mso-padding-alt:12px 20px">
            <a class="download" href="${escapeHtml(download)}" aria-label="Download Velo 400X for After Effects ${years}" style="display:block;white-space:nowrap;padding:12px 21px;color:#ffffff;text-decoration:none;font:600 15px/20px ${font}">Download&nbsp;&#8595;</a>
          </td>
        </tr></table>
      </td>
    </tr></table>
  </td></tr>`;
}

export function buildPurchaseEmail({ name, email, licenseKey, links, gift, replacement }) {
  const editions = [
    { years: "2019–2022", download: links.legacy, tutorial: "https://youtu.be/nGN_s6YI5pI?si=62gdWZ9ypomx_JeY" },
    { years: "2023–2027", download: links.current, tutorial: "https://www.youtube.com/watch?v=veyYMmHpWeM" },
  ];
  const subject = replacement
    ? "Your replacement Velo 400X license"
    : gift ? "A Velo 400X gift for you" : "Your Velo 400X license and downloads";
  const heading = replacement ? "Your new key is ready." : gift ? "You’ve got Velo 400X." : "Your license is ready.";
  const hello = name?.trim() ? "Hi " + name.trim() + ", " : "Hello, ";
  const greeting = hello + (replacement
    ? "use this new key to activate Velo 400X. Your previous key is disabled."
    : gift ? gift.from + " sent you Velo 400X as a gift." : "thanks for choosing Velo 400X.");
  const choose = "Choose the download that matches your version of After Effects.";
  const activate = "After installing, open Velo 400X in After Effects and enter the email and key above.";
  const terms = "Each license covers one computer. You’ll need a separate license to use a second computer at the same time.";
  const policy = "Sales are final once the license is delivered by email, subject to applicable law. Do not share, resell, modify or redistribute the extension or its assets.";
  const text = [
    heading, greeting, gift?.message,
    `Activation email: ${email}\nActivation key: ${licenseKey}`,
    choose,
    ...editions.map(e => `After Effects ${e.years}\nDownload: ${e.download}\nWatch tutorial: ${e.tutorial}`),
    activate,
    `For fresh download links, sign in with your email and full key at ${store}#account`,
    `Lost your key or switching devices? ${store}#missing-license\nContact support: ${store}contact.html`,
    terms, policy,
  ].filter(Boolean).join("\n\n");

  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <meta name="x-apple-disable-message-reformatting">
  <title>${escapeHtml(subject)}</title>
  <style>
    @media only screen and (max-width:540px) {
      .outer {padding:10px 8px!important}
      .content {padding:24px 20px 20px!important}
      .intro {font-size:27px!important;line-height:32px!important;letter-spacing:-.9px!important}
      .license {padding:16px!important}
      .key {font-size:20px!important;letter-spacing:0!important}
      .app-name {display:none!important}
      .ae {width:54px!important}
      .download {padding:12px 16px!important;font-size:14px!important}
      .legal {padding:18px 12px!important}
    }
    @media only screen and (max-width:385px) {
      .ae {display:none!important}
      .key {font-size:17px!important}
      .download {padding:12px!important}
    }
  </style>
</head>
<body style="margin:0;padding:0;background:#f5f5f7;color:#19191d;-webkit-text-size-adjust:100%">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all">Your activation details, downloads and setup videos for After Effects 2019–2027 are inside. Keep this email for future installs.</div>
  <table ${table} width="100%" bgcolor="#f5f5f7"><tr><td class="outer" align="center" style="padding:30px 12px 14px">
    <!--[if mso]><table role="presentation" width="640" align="center"><tr><td><![endif]-->
    <table ${table} width="100%" style="max-width:640px;table-layout:fixed">
      <tr><td bgcolor="#0b0b0c" style="border-radius:24px 24px 0 0">
        <img alt="Keshav With Velo — Velo 400X for Adobe After Effects" src="cid:${coverId}" width="640" style="width:100%;max-width:640px;display:block;height:auto;border:0;border-radius:24px 24px 0 0;color:#ffffff;font:600 18px/34px ${font}">
      </td></tr>
      <tr><td class="content" align="left" bgcolor="#ffffff" style="padding:32px 40px 26px;border-radius:0 0 24px 24px;font:16px/24px ${font};color:#1d1d1f;word-wrap:break-word">
        <h1 class="intro" style="margin:0;font:700 34px/40px ${font};letter-spacing:-1.25px">${heading}</h1>
        <p style="margin:7px 0 22px;color:#53535d">${escapeHtml(greeting).replace("Velo 400X", "Velo&nbsp;400X")}</p>
        ${gift?.message ? `<p style="margin:0 0 22px;border-left:3px solid #e7183d;padding-left:14px;word-break:break-word">${escapeHtml(gift.message).replace(/\r?\n/g, "<br>")}</p>` : ""}
        <table ${table} width="100%" style="table-layout:fixed"><tr>
          <td class="license" bgcolor="#f5f5f7" style="border-radius:16px;padding:19px 22px;font-family:${font}">
            <div style="font-size:13px;line-height:18px;font-weight:600;color:#595961">License key</div>
            <div class="key" dir="ltr" style="margin:4px 0 14px;color:#141417;font:700 25px/1.25 'SFMono-Regular',Consolas,'Liberation Mono',monospace;letter-spacing:.45px;-webkit-user-select:all;user-select:all;overflow-wrap:anywhere">${escapeHtml(licenseKey)}</div>
            <div style="border-top:1px solid #dfdfe5;padding-top:13px;font-size:13px;line-height:18px;font-weight:600;color:#595961">Activation email</div>
            <div style="margin-top:3px;font-size:16px;line-height:22px;color:#19191d;word-break:break-all"><a href="mailto:${escapeHtml(email)}" style="text-decoration:none;color:#19191d">${escapeHtml(email)}</a></div>
          </td>
        </tr></table>
        <h2 style="margin:28px 0 5px;font:700 24px/29px ${font};letter-spacing:-.7px">Download Velo 400X</h2>
        <p style="margin:0;color:#55555e;font-size:15px;line-height:22px">${choose}</p>
        <table ${table} width="100%">${editions.map(editionRow).join("")}</table>
        <p style="border-top:1px solid #e6e6ec;margin:0;padding-top:19px;color:#53535d;font:15px/22px ${font}">${activate}</p>
        <p style="margin:9px 0 0;font-size:14px;line-height:21px;color:#53535d">Link expired? Get a fresh link in <a href="${store}#account" style="${linkStyle}">My account&nbsp;&#8250;</a></p>
      </td></tr>
      <tr><td class="legal" align="center" style="padding:21px 28px;color:#686870;font:12px/18px ${font}">
        <p style="margin:0 0 12px;font-size:14px;line-height:22px">
          <a href="${store}#missing-license" style="color:#36363d;text-decoration:none;font-weight:600">License help</a>
          &nbsp;&nbsp;·&nbsp;&nbsp;
          <a href="${store}contact.html" style="color:#36363d;text-decoration:none;font-weight:600">Contact support</a>
        </p>
        <p style="margin:0 0 7px">${terms} <a href="${store}#missing-license" style="color:#53535d">Switch devices</a></p>
        <p style="margin:0">${policy}</p>
      </td></tr>
    </table>
    <!--[if mso]></td></tr></table><![endif]-->
  </td></tr></table>
</body></html>`;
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
