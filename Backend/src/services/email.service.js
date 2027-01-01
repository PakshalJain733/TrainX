import dotenv from 'dotenv';
import path from 'path';
import dns from 'dns';
import net from 'net';
import { query } from '../config/db.js';

let nodemailerModule = null;
const getNodemailer = async () => {
  if (nodemailerModule) return nodemailerModule;
  try {
    const mod = await import('nodemailer');
    nodemailerModule = mod.default || mod;
    return nodemailerModule;
  } catch (_) {
    return null;
  }
};

// Enforce IPv4 resolution order across Node.js to prevent ENETUNREACH on platforms without IPv6 routing
if (dns.setDefaultResultOrder) {
  dns.setDefaultResultOrder('ipv4first');
}

// Ensure environment variables are loaded regardless of current working directory
dotenv.config({ path: path.resolve(process.cwd(), 'Backend/.env') });
dotenv.config({ path: path.resolve(process.cwd(), '.env') });

let smtpTransporter = null;
let cachedIpv4Host = null;

// Concurrency limiter for outbound email dispatch (prevents socket exhaustion during 500+ bulk imports)
const MAX_CONCURRENT_EMAILS = Math.max(1, parseInt(process.env.EMAIL_MAX_CONCURRENT || '5', 10));
let activeEmailDispatches = 0;
const emailDispatchWaiters = [];

const acquireEmailSlot = () =>
  new Promise((resolve) => {
    if (activeEmailDispatches < MAX_CONCURRENT_EMAILS) {
      activeEmailDispatches += 1;
      resolve();
    } else {
      emailDispatchWaiters.push(resolve);
    }
  });

const releaseEmailSlot = () => {
  activeEmailDispatches = Math.max(0, activeEmailDispatches - 1);
  const next = emailDispatchWaiters.shift();
  if (next) {
    activeEmailDispatches += 1;
    next();
  }
};

export const getPrimaryFrontendUrl = () => {
  const raw = process.env.FRONTEND_URL || 'https://trainingportal.getflytechnologies.com';
  // If multiple URLs are provided (comma-separated, e.g. for CORS allowlists), take the primary URL
  const firstUrl = raw.split(',')[0].trim();
  return firstUrl.replace(/\/+$/, '');
};

const getResolvedIpv4Host = async (host) => {
  if (!host || net.isIP(host)) return host;
  if (cachedIpv4Host) return cachedIpv4Host;
  try {
    const ips = await dns.promises.resolve4(host);
    if (ips && ips.length > 0) {
      cachedIpv4Host = ips[0];
      return cachedIpv4Host;
    }
  } catch (_) { }
  return host;
};

const createTransporterInstance = async (port, isSecure) => {
  const nm = await getNodemailer();
  if (!nm) {
    throw new Error('Nodemailer package is not installed. Please install nodemailer to send SMTP emails.');
  }

  const host = process.env.SMTP_HOST || 'smtp.gmail.com';
  const user = (process.env.SMTP_USER || '').trim();
  const pass = (process.env.SMTP_PASS || '').trim();
  const resolvedHost = await getResolvedIpv4Host(host);

  return nm.createTransport({
    host: resolvedHost,
    port,
    secure: isSecure,
    auth: { user, pass },
    connectionTimeout: 4000, // Fast 4s timeout so blocked SMTP ports don't stall user requests
    greetingTimeout: 4000,
    socketTimeout: 8000,
    tls: {
      servername: host, // Ensures TLS certificate validates correctly against smtp.gmail.com
      rejectUnauthorized: true,
    },
  });
};

const getSmtpTransporter = async (alternatePort = false) => {
  const defaultPort = parseInt(process.env.SMTP_PORT || '465', 10);
  const defaultSecure = process.env.SMTP_SECURE === 'true' || defaultPort === 465;

  if (alternatePort) {
    const fallbackPort = defaultPort === 465 ? 587 : 465;
    return await createTransporterInstance(fallbackPort, fallbackPort === 465);
  }

  if (!smtpTransporter) {
    smtpTransporter = await createTransporterInstance(defaultPort, defaultSecure);
  }
  return smtpTransporter;
};

/**
 * Helper to check if email system or email OTP is disabled by Super Admin Feature Switches
 */
export const isEmailSystemDisabled = async () => {
  try {
    const emergencyRow = await query(`SELECT is_active FROM feature_switches WHERE feature_key = '__global_emergency_mode' LIMIT 1`);
    if (emergencyRow && emergencyRow.length > 0 && Boolean(emergencyRow[0].is_active)) {
      return true;
    }
    const emailRow = await query(`SELECT is_active FROM feature_switches WHERE feature_key = 'emailSystem' LIMIT 1`);
    if (emailRow && emailRow.length > 0) {
      return emailRow[0].is_active === 0 || emailRow[0].is_active === false;
    }
  } catch (e) { }
  return false;
};

/**
 * Send transactional email via Brevo HTTPS API (port 443, used on Render when configured)
 */
const sendViaBrevoHttps = async ({ to, toName = '', subject, htmlContent, textContent, templateId, params }) => {
  const apiKey = (process.env.BREVO_API_KEY || '').trim().replace(/^["']|["']$/g, '');
  if (!apiKey) {
    throw new Error('BREVO_API_KEY is not configured.');
  }

  const senderEmail = (process.env.BREVO_SENDER_EMAIL || process.env.SMTP_FROM_EMAIL || 'admin@trainingportal.com')
    .trim()
    .replace(/^["']|["']$/g, '');
  const senderName = (process.env.BREVO_SENDER_NAME || process.env.SMTP_FROM_NAME || 'TrainX')
    .trim()
    .replace(/^["']|["']$/g, '');

  const payload = {
    sender: { email: senderEmail, name: senderName },
    replyTo: { email: senderEmail, name: senderName },
    to: [{ email: to, ...(toName ? { name: toName } : {}) }],
    subject,
  };

  if (templateId) {
    payload.templateId = parseInt(templateId, 10);
    if (params && typeof params === 'object') payload.params = params;
  } else {
    if (htmlContent) payload.htmlContent = htmlContent;
    if (textContent) payload.textContent = textContent;
  }

  const res = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: {
      accept: 'application/json',
      'api-key': apiKey,
      'content-type': 'application/json',
    },
    body: JSON.stringify(payload),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const errMsg = data?.message || data?.code || `HTTP ${res.status}`;
    throw new Error(`Brevo API error (${res.status}): ${errMsg}`);
  }

  const messageId = data?.messageId || `brevo_${Date.now()}`;
  console.log(`[Brevo HTTPS API] Email successfully delivered to ${to} (Message ID: ${messageId})`);
  return data;
};

/**
 * Centralized function to send emails:
 * - Uses Brevo HTTPS API when EMAIL_PROVIDER=brevo (or on Render when BREVO_API_KEY is set)
 * - Uses strict SMTP (nodemailer) everywhere else (Getfly VPS / localhost)
 */
export const sendEmail = async ({ to, toName = '', subject, htmlContent, textContent, templateId, params }) => {
  if (await isEmailSystemDisabled()) {
    console.warn(`[Email Service Warning] Blocked attempt to send email to ${to}: Email system is currently toggled OFF in Feature Switches.`);
    throw new Error('Email delivery system is currently disabled by Super Admin maintenance policy.');
  }

  await acquireEmailSlot();
  try {
    return await executeEmailDispatch({ to, toName, subject, htmlContent, textContent, templateId, params });
  } finally {
    releaseEmailSlot();
  }
};

const executeEmailDispatch = async ({ to, toName = '', subject, htmlContent, textContent, templateId, params }) => {

  const provider = (process.env.EMAIL_PROVIDER || 'smtp').trim().toLowerCase();
  const hasBrevoKey = Boolean((process.env.BREVO_API_KEY || '').trim());
  const isRenderEnv = String(process.env.RENDER || '').toLowerCase() === 'true';

  if (hasBrevoKey && (provider === 'brevo' || isRenderEnv)) {
    return await sendViaBrevoHttps({ to, toName, subject, htmlContent, textContent, templateId, params });
  }

  const smtpUser = (process.env.SMTP_USER || '').trim();
  const smtpPass = (process.env.SMTP_PASS || '').trim();
  const hasSmtpConfig = Boolean(smtpUser && smtpPass);

  const nm = await getNodemailer();

  if (!hasSmtpConfig || !nm) {
    if (hasBrevoKey) {
      return await sendViaBrevoHttps({ to, toName, subject, htmlContent, textContent, templateId, params });
    }
    console.warn('[Email Warning] SMTP is not configured or nodemailer is unavailable. Email logged locally.');
    console.log(`📧 [Email Dispatch Fallback] To: ${to} | Subject: ${subject}`);
    return { messageId: `fallback_${Date.now()}`, fallback: true };
  }

  const senderEmail = (process.env.SMTP_FROM_EMAIL || smtpUser || 'admin@trainingportal.com').trim();
  const senderName = (process.env.SMTP_FROM_NAME || 'TrainX').trim();
  const mailPayload = {
    from: `"${senderName}" <${senderEmail}>`,
    to: toName ? `"${toName}" <${to}>` : to,
    subject,
    text: textContent || '',
    html: htmlContent || textContent || '',
  };

  // Attempt 1: Primary SMTP port (default 465 SSL, forced IPv4)
  try {
    const transporter = await getSmtpTransporter(false);
    const info = await transporter.sendMail(mailPayload);
    console.log(`[SMTP Primary] Email successfully delivered to ${to} (Message ID: ${info.messageId})`);
    return info;
  } catch (smtpErr1) {
    console.warn(`[SMTP Primary Warning] Delivery via primary port failed for ${to}: ${smtpErr1.message}. Trying alternate SMTP port...`);
    smtpTransporter = null;

    // Attempt 2: Alternate SMTP port (port 587 STARTTLS / 465 SSL)
    try {
      const altTransporter = await getSmtpTransporter(true);
      const info2 = await altTransporter.sendMail(mailPayload);
      console.log(`[SMTP Alternate] Email successfully delivered to ${to} via alternate port (Message ID: ${info2.messageId})`);
      return info2;
    } catch (smtpErr2) {
      if (hasBrevoKey) {
        console.warn(`[SMTP Fallback] Both SMTP ports failed (${smtpErr2.message}). Falling back to Brevo HTTPS API...`);
        return await sendViaBrevoHttps({ to, toName, subject, htmlContent, textContent, templateId, params });
      }
      console.error(`[SMTP Error] Both SMTP attempts failed for ${to}: ${smtpErr2.message}`);
      throw smtpErr2;
    }
  }
};

/**
 * Reusable HTML Email Base Template Generator
 */
const renderBaseTemplate = ({ title, subtitle, contentHtml, footerNote = '' }) => {
  const currentYear = new Date().getFullYear();
  return `
    <!DOCTYPE html>
    <html lang="en">
    <head>
      <meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1.0">
      <meta name="color-scheme" content="light dark">
      <meta name="supported-color-schemes" content="light dark">
      <title>${title}</title>
      <style>
        :root {
          color-scheme: light dark;
          supported-color-schemes: light dark;
        }
        body {
          margin: 0;
          padding: 0;
          background-color: #0f172a;
          font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif;
          color: #334155;
          -webkit-font-smoothing: antialiased;
        }
        .container {
          max-width: 680px;
          width: 100%;
          margin: 32px auto;
          background-color: #ffffff;
          border-radius: 16px;
          overflow: hidden;
          box-shadow: 0 20px 40px rgba(0, 0, 0, 0.2);
          border: 1px solid #e2e8f0;
        }
        .header {
          background: linear-gradient(135deg, #3b82f6 0%, #4f46e5 50%, #6366f1 100%);
          padding: 36px 32px;
          text-align: center;
          color: #ffffff;
        }
        .header-badge {
          display: inline-block;
          background: rgba(255, 255, 255, 0.22);
          backdrop-filter: blur(8px);
          padding: 5px 14px;
          border-radius: 50px;
          font-size: 11px;
          font-weight: 800;
          letter-spacing: 1.5px;
          text-transform: uppercase;
          margin-bottom: 12px;
          border: 1px solid rgba(255, 255, 255, 0.35);
        }
        .header h1 {
          margin: 0;
          font-size: 26px;
          font-weight: 800;
          letter-spacing: -0.5px;
          line-height: 1.25;
        }
        .header p {
          margin: 8px 0 0 0;
          font-size: 14px;
          opacity: 0.95;
          font-weight: 400;
        }
        .body-content {
          padding: 32px 32px;
          background-color: #ffffff;
        }
        .footer {
          background-color: #f8fafc;
          padding: 24px 32px;
          text-align: center;
          border-top: 1px solid #f1f5f9;
          font-size: 12px;
          color: #94a3b8;
          line-height: 1.5;
        }
        .footer-brand {
          font-weight: 700;
          color: #475569;
          margin-bottom: 4px;
        }

        /* Desktop: Horizontal layout for credentials & details */
        .cred-box {
          background-color: #f8fafc;
          border: 1.5px solid #cbd5e1;
          border-radius: 14px;
          padding: 22px 24px;
          margin: 24px 0;
          box-shadow: 0 4px 12px rgba(0,0,0,0.03);
        }
        .cred-table {
          width: 100%;
          border-collapse: separate;
          border-spacing: 0 10px;
        }
        .cred-row {
          width: 100%;
        }
        .cred-label {
          width: 190px;
          min-width: 170px;
          max-width: 210px;
          vertical-align: middle;
          padding: 6px 14px 6px 0;
          font-size: 13.5px;
          font-weight: 700;
          color: #475569;
          white-space: nowrap;
        }
        .cred-val {
          vertical-align: middle;
          padding: 0;
        }
        .cred-badge {
          display: block;
          width: 100%;
          box-sizing: border-box;
          padding: 10px 14px;
          border-radius: 8px;
          font-size: 14px;
          font-weight: 700;
          word-break: break-all;
          overflow-wrap: anywhere;
        }

        /* Mobile Responsive: Switch to Vertical Stacking (<= 600px) */
        @media only screen and (max-width: 600px) {
          body {
            background-color: #f1f5f9 !important;
          }
          .container {
            width: 100% !important;
            max-width: 100% !important;
            margin: 0 !important;
            border-radius: 0 !important;
            border: none !important;
            box-shadow: none !important;
          }
          .header {
            padding: 26px 18px !important;
          }
          .header h1 {
            font-size: 22px !important;
          }
          .body-content {
            padding: 22px 16px !important;
          }
          .footer {
            padding: 20px 16px !important;
          }
          .cred-box {
            padding: 16px 14px !important;
            margin: 18px 0 !important;
          }

          /* Flip horizontal table rows into vertical stacked blocks on mobile */
          .cred-table,
          .cred-table tbody,
          .cred-table tr,
          .cred-row {
            display: block !important;
            width: 100% !important;
            margin-bottom: 14px !important;
            border-spacing: 0 !important;
          }
          .cred-table td,
          .cred-label,
          .cred-val {
            display: block !important;
            width: 100% !important;
            box-sizing: border-box !important;
            padding: 0 !important;
            white-space: normal !important;
          }
          .cred-label {
            font-size: 11px !important;
            font-weight: 800 !important;
            text-transform: uppercase !important;
            letter-spacing: 0.8px !important;
            color: #64748b !important;
            margin-bottom: 5px !important;
          }
          .cred-val {
            margin-bottom: 8px !important;
          }
          .cred-badge {
            width: 100% !important;
            font-size: 13.5px !important;
            padding: 9px 12px !important;
          }
        }

        /* Dark mode enhancements */
        @media (prefers-color-scheme: dark) {
          .container {
            background-color: #1e293b !important;
            border-color: #334155 !important;
          }
          .body-content {
            background-color: #1e293b !important;
            color: #f1f5f9 !important;
          }
          .cred-box {
            background-color: #0f172a !important;
            border-color: #334155 !important;
          }
          .cred-label {
            color: #94a3b8 !important;
          }
          .footer {
            background-color: #0f172a !important;
            border-color: #334155 !important;
            color: #64748b !important;
          }
        }
      </style>
    </head>
    <body>
      <div class="container">
        <div class="header">
          <div class="header-badge">TRAINX &middot; PORTAL</div>
          <h1>${title}</h1>
          ${subtitle ? `<p>${subtitle}</p>` : ''}
        </div>
        <div class="body-content">
          ${contentHtml}
        </div>
        <div class="footer">
          <p class="footer-brand">TrainX &middot; AI Learning & Assessment Platform</p>
          ${footerNote ? `<p style="margin: 4px 0;">${footerNote}</p>` : ''}
          <p style="margin: 6px 0 0 0;">&copy; ${currentYear} TrainX. All rights reserved.</p>
        </div>
      </div>
    </body>
    </html>
  `;
};

/**
 * Send an OTP Verification Email via SMTP
 */
export const sendOtpEmail = async ({ to, otp, name = 'Student' }) => {
  try {
    const contentHtml = `
      <div style="font-size: 16px; color: #1e293b; margin-bottom: 20px; font-weight: 600;">
        Hello ${name},
      </div>
      <p style="margin: 0 0 24px 0; color: #475569; font-size: 15px; line-height: 1.6;">
        You requested a verification code to authenticate your account on the <strong>Campus Training Portal</strong>. Please use the code below to complete your login or registration.
      </p>

      <div style="background: linear-gradient(135deg, #f8fafc 0%, #f1f5f9 100%); border: 2px dashed #6366f1; border-radius: 16px; padding: 28px 20px; text-align: center; margin: 28px 0; box-shadow: inset 0 2px 4px rgba(0, 0, 0, 0.02);">
        <div style="font-size: 12px; font-weight: 700; text-transform: uppercase; letter-spacing: 2px; color: #6366f1; margin-bottom: 10px;">
          Verification Passcode (OTP)
        </div>
        <div style="font-family: 'Courier New', Consolas, monospace; font-size: 38px; font-weight: 900; color: #4338ca; letter-spacing: 10px; margin: 8px 0; text-shadow: 0 2px 4px rgba(99, 102, 241, 0.15);">
          ${otp}
        </div>
        <div style="font-size: 13px; color: #64748b; margin-top: 10px;">
          Valid for <strong style="color: #0f172a;">10 minutes</strong>
        </div>
      </div>

      <div style="background-color: #fef2f2; border-left: 4px solid #ef4444; border-radius: 8px; padding: 14px 16px; margin-top: 24px;">
        <div style="font-size: 13px; color: #991b1b; font-weight: 600; margin-bottom: 2px;">
          Security Notice
        </div>
        <div style="font-size: 12.5px; color: #7f1d1d; line-height: 1.5;">
          Never share this code with anyone, including training portal staff. If you did not request this OTP, your account remains secure and you may safely disregard this email.
        </div>
      </div>
    `;

    const htmlContent = renderBaseTemplate({
      title: 'Authentication Code',
      subtitle: 'One-Time Password for Verification',
      contentHtml,
      footerNote: 'This is an automated security email. Please do not reply directly.',
    });

    const subject = `[Training Portal] ${otp} is your Login Verification Code`;
    const textContent = `Hello ${name},\n\nYour Login Verification OTP is: ${otp}\n\nThis code is valid for 10 minutes.\n\nIf you did not request this, please ignore this email.`;

    return await sendEmail({
      to,
      toName: name,
      subject,
      htmlContent,
      textContent,
    });
  } catch (error) {
    console.error(`[Email Error] Failed to send OTP email to ${to}:`, error.message);
    throw error;
  }
};

/**
 * Send a Welcome Email upon account creation via SMTP
 */
export const sendWelcomeEmail = async ({
  to,
  name,
  role = 'student',
  secure_code = '',
  mobile_number = '',
  roll_number = '',
  department = '',
  year = '',
  division = '',
}) => {
  try {
    const roleUpper = role.toUpperCase();
    const isStudent = String(role || '').toLowerCase().trim() === 'student';
    const badgeBg = role.toLowerCase() === 'admin' ? '#ef4444' : role.toLowerCase() === 'coordinator' ? '#f59e0b' : role.toLowerCase() === 'trainer' ? '#3b82f6' : '#6366f1';

    const queryParamsObj = {
      email: to || '',
      name: name || '',
      role: role || 'student',
      mobile_number: mobile_number || '',
      roll_number: roll_number || '',
      department: department || '',
    };
    if (isStudent) {
      if (year) queryParamsObj.year = year;
      if (division) queryParamsObj.division = division;
    }
    if (secure_code) {
      queryParamsObj.secure_code = secure_code;
      queryParamsObj.code = secure_code;
    }

    const queryParams = new URLSearchParams(queryParamsObj).toString();
    const regUrl = `${getPrimaryFrontendUrl()}/register?${queryParams}`;

    const contentHtml = `
      <div style="font-size: 20px; color: #0f172a; font-weight: 700; margin-bottom: 12px;">
        Welcome ${name}!
      </div>
      <p style="margin: 0 0 20px 0; color: #475569; font-size: 15px; line-height: 1.6;">
        Your account on the <strong>Campus Training & Placement Portal</strong> has been created by your Administrator. Complete your registration below using your assigned Secure Access Code.
      </p>

      ${secure_code ? `
      <div style="background-color: #f1f5f9; border: 2px dashed #6366f1; border-radius: 12px; padding: 20px; text-align: center; margin: 24px 0;">
        <div style="font-size: 12px; font-weight: 700; color: #4338ca; text-transform: uppercase; letter-spacing: 1px; margin-bottom: 6px;">
          Your Secure Access Code
        </div>
        <div style="font-family: monospace; font-size: 28px; font-weight: 800; color: #1e1b4b; letter-spacing: 4px; margin: 8px 0;">
          ${secure_code}
        </div>
        <p style="margin: 0; color: #475569; font-size: 13px;">
          Keep this code ready or click the button below to have it filled in automatically.
        </p>
      </div>
      ` : ''}

      <div class="cred-box">
        <div style="font-size: 12px; font-weight: 800; color: #4338ca; text-transform: uppercase; letter-spacing: 1.5px; margin-bottom: 14px;">
          PRE-CONFIGURED ACCOUNT DETAILS
        </div>
        <table class="cred-table" width="100%" cellpadding="0" cellspacing="0" border="0">
          <tr class="cred-row">
            <td class="cred-label">Full Name</td>
            <td class="cred-val">
              <div class="cred-badge" style="background-color: #f1f5f9; border: 1px solid #e2e8f0; color: #1e293b;">
                ${name}
              </div>
            </td>
          </tr>
          <tr class="cred-row">
            <td class="cred-label">Registered Email</td>
            <td class="cred-val">
              <div class="cred-badge" style="background-color: #eef2ff; border: 1px solid #c7d2fe; color: #312e81;">
                ${to}
              </div>
            </td>
          </tr>
          ${mobile_number ? `
          <tr class="cred-row">
            <td class="cred-label">Mobile Number</td>
            <td class="cred-val">
              <div class="cred-badge" style="background-color: #f1f5f9; border: 1px solid #e2e8f0; color: #1e293b;">
                ${mobile_number}
              </div>
            </td>
          </tr>` : ''}
          ${roll_number ? `
          <tr class="cred-row">
            <td class="cred-label">College / Roll ID</td>
            <td class="cred-val">
              <div class="cred-badge" style="background-color: #f1f5f9; border: 1px solid #e2e8f0; color: #1e293b;">
                ${roll_number}
              </div>
            </td>
          </tr>` : ''}
          ${department ? `
          <tr class="cred-row">
            <td class="cred-label">Department</td>
            <td class="cred-val">
              <div class="cred-badge" style="background-color: #f1f5f9; border: 1px solid #e2e8f0; color: #1e293b;">
                ${department}
              </div>
            </td>
          </tr>` : ''}
          ${isStudent && year ? `
          <tr class="cred-row">
            <td class="cred-label">Academic Year</td>
            <td class="cred-val">
              <div class="cred-badge" style="background-color: #f1f5f9; border: 1px solid #e2e8f0; color: #1e293b;">
                ${year} ${division ? `(Division ${division})` : ''}
              </div>
            </td>
          </tr>` : ''}
          <tr class="cred-row">
            <td class="cred-label">Assigned Role</td>
            <td class="cred-val">
              <span style="background-color: ${badgeBg}; color: #ffffff; padding: 4px 14px; border-radius: 20px; font-size: 12px; font-weight: 700; display: inline-block;">
                ${roleUpper}
              </span>
            </td>
          </tr>
        </table>
      </div>

      <div style="background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px; padding: 16px 20px; margin: 20px 0;">
        <div style="font-size: 13px; font-weight: 700; color: #334155; margin-bottom: 8px;">Onboarding & Verification Steps:</div>
        <ol style="margin: 0; padding-left: 20px; color: #475569; font-size: 13px; line-height: 1.6;">
          <li>Click the <strong>Complete Your Registration</strong> button below.</li>
          <li>Enter your new account password and confirm it.</li>
          <li>Once submitted, your account will be reviewed and approved by your Administrator.</li>
          <li>Your Administrator will then perform a final review and <strong>manually approve</strong> your account.</li>
        </ol>
      </div>

      <div style="text-align: center; margin-top: 32px;">
        <a href="${regUrl}" style="background: linear-gradient(135deg, #4f46e5 0%, #06b6d4 100%); color: #ffffff; text-decoration: none; padding: 14px 32px; border-radius: 10px; font-weight: 700; font-size: 15px; display: inline-block; box-shadow: 0 4px 14px rgba(79, 70, 229, 0.35);">
          Complete Your Registration &rarr;
        </a>
      </div>
    `;

    const htmlContent = renderBaseTemplate({
      title: 'Welcome to Campus Training Portal',
      subtitle: secure_code ? 'Action Required: Complete Your Registration' : 'Complete Your Registration',
      contentHtml,
      footerNote: 'Need assistance? Reach out to your campus administrator or coordinator.',
    });

    const subject = secure_code
      ? `Action Required: Complete Your ${roleUpper} Registration (Secure Code: ${secure_code})`
      : `Welcome ${name}! Complete your registration`;
    const textContent = `Hello ${name},\n\nWelcome to Campus Training Portal!\n\nYour account with role ${roleUpper} has been created by your Administrator. ${secure_code ? `Your Secure Access Code is: ${secure_code}\n\n` : ''}Please complete your registration using your registered email: ${to}\n\nComplete Registration URL: ${regUrl}\n\nNote: Once registration is submitted, your account will be manually approved by your Administrator.\n\nBest regards,\nCampus Training Portal Team`;

    return await sendEmail({
      to,
      toName: name,
      subject,
      htmlContent,
      textContent,
    });
  } catch (error) {
    console.error(`[Email Error] Welcome email dispatch failed for ${to}:`, error.message);
    return null;
  }
};

export const sendAccountApprovedEmail = async ({ to, name, role = 'User' }) => {
  try {
    const loginUrl = `${getPrimaryFrontendUrl()}/`;
    const roleUpper = String(role).toUpperCase();

    const contentHtml = `
      <div style="font-size: 20px; color: #0f172a; font-weight: 700; margin-bottom: 12px;">
        Account Approved
      </div>
      <p style="margin: 0 0 20px 0; color: #475569; font-size: 15px; line-height: 1.6;">
        Hello <strong>${name}</strong>, your account registration for the role of <strong>${roleUpper}</strong> has been officially approved by the Administrator.
      </p>

      <div style="background-color: #ecfdf5; border-left: 4px solid #10b981; padding: 16px; border-radius: 8px; margin: 24px 0;">
        <div style="font-weight: 700; color: #065f46; font-size: 14px; margin-bottom: 4px;">
          Account Status: Active & Approved
        </div>
        <div style="color: #047857; font-size: 13.5px; line-height: 1.5;">
          You can now log in using your registered email and password.
        </div>
      </div>

      <div style="text-align: center; margin-top: 32px;">
        <a href="${loginUrl}" style="background: linear-gradient(135deg, #10b981 0%, #06b6d4 100%); color: #ffffff; text-decoration: none; padding: 14px 32px; border-radius: 10px; font-weight: 700; font-size: 15px; display: inline-block; box-shadow: 0 4px 14px rgba(16, 185, 129, 0.35);">
          Log In Now &rarr;
        </a>
      </div>
    `;

    const htmlContent = renderBaseTemplate({
      title: 'Campus Training Portal',
      subtitle: 'Account Approved',
      contentHtml,
      footerNote: 'Need assistance? Reach out to your campus administrator.',
    });

    return await sendEmail({
      to,
      toName: name,
      subject: `Account Approved: You can now log in to Campus Training Portal`,
      htmlContent,
      textContent: `Hello ${name},\n\nYour account with role ${roleUpper} has been officially approved by the Administrator!\n\nYou can now log in at: ${loginUrl}\n\nBest regards,\nCampus Training Portal Team`,
    });
  } catch (error) {
    console.error(`[Email Error] sendAccountApprovedEmail failed for ${to}:`, error.message);
    return null;
  }
};

/**
 * Send Login Credentials Email to a newly created Admin (College Admin / Institutional Admin)
 * Provisioned directly by Super Admin with pre-set password
 */
export const sendAdminCredentialsEmail = async ({
  to,
  name,
  password,
  collegeName = '',
  role = 'College Administrator',
}) => {
  try {
    const frontendBase = (process.env.FRONTEND_URL || 'https://trainingportal.getflytechnologies.com').replace(/\/+$/, '');
    const loginUrl = `${frontendBase}/`;
    const roleUpper = String(role).toUpperCase();

    const contentHtml = `
      <div style="font-size: 20px; color: #0f172a; font-weight: 700; margin-bottom: 12px;">
        Welcome ${name}!
      </div>
      <p style="margin: 0 0 20px 0; color: #475569; font-size: 15px; line-height: 1.6;">
        Your <strong>${role}</strong> account on the <strong>Campus Training Portal</strong> has been created and approved by the <strong>Super Administrator</strong>.
        You can now log in directly using the credentials provided below.
      </p>

      <!-- Credentials Box -->
      <div class="cred-box">
        <div style="font-size: 12px; font-weight: 800; color: #4338ca; text-transform: uppercase; letter-spacing: 1.5px; margin-bottom: 14px;">
          YOUR LOGIN CREDENTIALS
        </div>

        <table class="cred-table" width="100%" cellpadding="0" cellspacing="0" border="0">
          <tr class="cred-row">
            <td class="cred-label">Login Email Address</td>
            <td class="cred-val">
              <div class="cred-badge" style="background-color: #eef2ff; border: 1px solid #c7d2fe; color: #312e81; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, monospace;">
                ${to}
              </div>
            </td>
          </tr>
          <tr class="cred-row">
            <td class="cred-label">Account Password</td>
            <td class="cred-val">
              <div class="cred-badge" style="background-color: #ecfdf5; border: 1px solid #a7f3d0; color: #065f46; font-family: 'Courier New', Consolas, monospace; letter-spacing: 1.5px; font-size: 16px;">
                ${password}
              </div>
            </td>
          </tr>
          ${collegeName ? `
          <tr class="cred-row">
            <td class="cred-label">College / Institution</td>
            <td class="cred-val">
              <div class="cred-badge" style="background-color: #f1f5f9; border: 1px solid #e2e8f0; color: #1e293b;">
                ${collegeName}
              </div>
            </td>
          </tr>` : ''}
          <tr class="cred-row">
            <td class="cred-label">Assigned Role</td>
            <td class="cred-val">
              <div style="display: inline-block; background: #6366f1; color: #ffffff; padding: 4px 14px; border-radius: 20px; font-size: 11.5px; font-weight: 800; letter-spacing: 0.8px; text-transform: uppercase;">
                ${roleUpper}
              </div>
            </td>
          </tr>
        </table>
      </div>

      <!-- Quick Steps -->
      <div style="background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px; padding: 16px 20px; margin: 20px 0;">
        <div style="font-size: 13px; font-weight: 700; color: #334155; margin-bottom: 8px;">Getting Started:</div>
        <ol style="margin: 0; padding-left: 20px; color: #475569; font-size: 13.5px; line-height: 1.6;">
          <li>Click the <strong>Log In to Portal</strong> button below.</li>
          <li>Enter your <strong>Login Email</strong> and <strong>Password</strong> shown above.</li>
          <li>You will have direct access to your campus administrative dashboard, coordinators, and students.</li>
          <li>For security, you may change your password anytime from your profile settings.</li>
        </ol>
      </div>

      <!-- Login CTA Button -->
      <div style="text-align: center; margin-top: 32px;">
        <a href="${loginUrl}" style="background: linear-gradient(135deg, #4f46e5 0%, #06b6d4 100%); color: #ffffff; text-decoration: none; padding: 14px 36px; border-radius: 10px; font-weight: 700; font-size: 15px; display: inline-block; box-shadow: 0 4px 14px rgba(79, 70, 229, 0.35);">
          Log In to Portal &rarr;
        </a>
      </div>
    `;

    const htmlContent = renderBaseTemplate({
      title: 'Administrator Account Created',
      subtitle: 'Your Login Credentials & Portal Access',
      contentHtml,
      footerNote: 'This email contains sensitive login credentials. Please keep it confidential.',
    });

    const subject = `Your Admin Account Credentials - Campus Training Portal`;
    const textContent = `Hello ${name},\n\nYour Administrator account on Campus Training Portal has been successfully created by Super Admin.\n\nLogin URL: ${loginUrl}\nEmail: ${to}\nPassword: ${password}\n${collegeName ? `College: ${collegeName}\n` : ''}Role: ${roleUpper}\n\nYou can log in directly at ${loginUrl} using the credentials above.\n\nBest regards,\nCampus Training Portal Team`;

    return await sendEmail({
      to,
      toName: name,
      subject,
      htmlContent,
      textContent,
    });
  } catch (error) {
    console.error(`[Email Service Error] sendAdminCredentialsEmail failed for ${to}:`, error.message);
    return null;
  }
};

/**
 * Send Student Credentials Email on Bulk Upload
 * Requires an explicitly generated password (never a hardcoded default).
 */
export const sendStudentCredentialsEmail = async ({
  to,
  name,
  password,
  roll_number = '',
  department = '',
  collegeName = '',
}) => {
  try {
    if (!password || typeof password !== 'string' || password.trim().length === 0) {
      throw new Error('Refusing to send credentials email without a generated password.');
    }
    const safeName = String(name || 'Student')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
    const frontendBase = (process.env.FRONTEND_URL || 'https://trainingportal.getflytechnologies.com').replace(/\/+$/, '');
    const loginUrl = `${frontendBase}/`;

    const contentHtml = `
      <div style="font-size: 20px; color: #0f172a; font-weight: 700; margin-bottom: 12px;">
        Welcome to Campus Training Portal, ${safeName}!
      </div>
      <p style="margin: 0 0 20px 0; color: #475569; font-size: 15px; line-height: 1.6;">
        Your student training account has been registered and activated. You can now log in directly to access your courses, practice problems, mock assessments, and campus training sessions.
      </p>

      <!-- Credentials Box -->
      <div class="cred-box">
        <div style="font-size: 12px; font-weight: 800; color: #4338ca; text-transform: uppercase; letter-spacing: 1.5px; margin-bottom: 14px;">
          YOUR LOGIN CREDENTIALS
        </div>

        <table class="cred-table" width="100%" cellpadding="0" cellspacing="0" border="0">
          <tr class="cred-row">
            <td class="cred-label">Student Login Email</td>
            <td class="cred-val">
              <div class="cred-badge" style="background-color: #eef2ff; border: 1px solid #c7d2fe; color: #312e81; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, monospace;">
                ${to}
              </div>
            </td>
          </tr>
          <tr class="cred-row">
            <td class="cred-label">Default Password</td>
            <td class="cred-val">
              <div class="cred-badge" style="background-color: #ecfdf5; border: 1px solid #a7f3d0; color: #065f46; font-family: 'Courier New', Consolas, monospace; letter-spacing: 1.5px; font-size: 16px;">
                ${password}
              </div>
            </td>
          </tr>
          ${roll_number ? `
          <tr class="cred-row">
            <td class="cred-label">Roll No / Student ID</td>
            <td class="cred-val">
              <div class="cred-badge" style="background-color: #f1f5f9; border: 1px solid #e2e8f0; color: #1e293b;">
                ${roll_number}
              </div>
            </td>
          </tr>` : ''}
          ${department ? `
          <tr class="cred-row">
            <td class="cred-label">Department</td>
            <td class="cred-val">
              <div class="cred-badge" style="background-color: #f1f5f9; border: 1px solid #e2e8f0; color: #1e293b;">
                ${department}
              </div>
            </td>
          </tr>` : ''}
          ${collegeName ? `
          <tr class="cred-row">
            <td class="cred-label">College / Institution</td>
            <td class="cred-val">
              <div class="cred-badge" style="background-color: #f1f5f9; border: 1px solid #e2e8f0; color: #1e293b;">
                ${collegeName}
              </div>
            </td>
          </tr>` : ''}
          <tr class="cred-row">
            <td class="cred-label">Assigned Role</td>
            <td class="cred-val">
              <div style="display: inline-block; background: #3b82f6; color: #ffffff; padding: 4px 14px; border-radius: 20px; font-size: 11.5px; font-weight: 800; letter-spacing: 0.8px; text-transform: uppercase;">
                STUDENT
              </div>
            </td>
          </tr>
        </table>
      </div>

      <!-- Quick Steps -->
      <div style="background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px; padding: 16px 20px; margin: 20px 0;">
        <div style="font-size: 13px; font-weight: 700; color: #334155; margin-bottom: 8px;">Getting Started:</div>
        <ol style="margin: 0; padding-left: 20px; color: #475569; font-size: 13.5px; line-height: 1.6;">
          <li>Click the <strong>Log In to Portal</strong> button below.</li>
          <li>Enter your <strong>Login Email</strong> and default password: <strong>${password}</strong>.</li>
          <li>We recommend updating your password after logging in from your <strong>Profile Settings</strong>.</li>
        </ol>
      </div>

      <!-- Login CTA Button -->
      <div style="text-align: center; margin-top: 32px;">
        <a href="${loginUrl}" style="background: linear-gradient(135deg, #4f46e5 0%, #06b6d4 100%); color: #ffffff; text-decoration: none; padding: 14px 36px; border-radius: 10px; font-weight: 700; font-size: 15px; display: inline-block; box-shadow: 0 4px 14px rgba(79, 70, 229, 0.35);">
          Log In to Portal &rarr;
        </a>
      </div>
    `;

    const htmlContent = renderBaseTemplate({
      title: 'Welcome to Campus Training Portal',
      subtitle: 'Your Account Credentials & Portal Access',
      contentHtml,
      footerNote: 'This email contains your login credentials. Keep them safe and change your password after initial login.',
    });

    const subject = `Welcome to Campus Training Portal - Your Login Credentials`;
    const textContent = `Hello ${name},\n\nWelcome to Campus Training Portal!\n\nYour student account has been created. You can log in directly using the credentials below:\n\nPortal URL: ${loginUrl}\nEmail: ${to}\nDefault Password: ${password}\n${roll_number ? `Roll No: ${roll_number}\n` : ''}${department ? `Department: ${department}\n` : ''}\n\nLog in now at ${loginUrl}\n\nBest regards,\nCampus Training Portal Team`;

    return await sendEmail({
      to,
      toName: name,
      subject,
      htmlContent,
      textContent,
    });
  } catch (error) {
    console.error(`[Email Service Error] sendStudentCredentialsEmail failed for ${to}:`, error.message);
    return null;
  }
};


/**
 * Send Secure Access Code & Registration Invitation Email to College Admin
 * When Super Admin generates a code for that college.
 */
export const sendAdminRegistrationCodeEmail = async ({
  to,
  name = 'Administrator',
  secure_code,
  college_name = '',
}) => {
  try {
    const frontendBase = (process.env.FRONTEND_URL || 'https://trainingportal.getflytechnologies.com').replace(/\/+$/, '');
    const regUrl = `${frontendBase}/setup-institution?token=${encodeURIComponent(secure_code)}&email=${encodeURIComponent(to)}`;

    const contentHtml = `
      <div style="font-size: 20px; color: #0f172a; font-weight: 700; margin-bottom: 12px;">
        Complete Your Registration
      </div>
      <p style="margin: 0 0 20px 0; color: #475569; font-size: 15px; line-height: 1.6;">
        Hello <strong>${name}</strong>, your Super Administrator has generated a Secure Authorization Code for <strong>${college_name || 'your institution'}</strong> on the <strong>Campus Training Portal</strong>.
      </p>

      <div style="background-color: #f0fdf4; border: 1.5px solid #86efac; border-radius: 12px; padding: 18px; margin: 20px 0; color: #166534; font-size: 14.5px; line-height: 1.5;">
        <strong>Notice:</strong> Please complete your registration with this secure code and email.
      </div>

      <!-- Secure Code Hero Box -->
      <div style="background-color: #f1f5f9; border: 2px dashed #4f46e5; border-radius: 14px; padding: 22px; text-align: center; margin: 24px 0;">
        <div style="font-size: 12px; font-weight: 700; color: #4338ca; text-transform: uppercase; letter-spacing: 1.5px; margin-bottom: 8px;">
          Your Secure Access Code
        </div>
        <div style="font-family: monospace; font-size: 30px; font-weight: 800; color: #1e1b4b; letter-spacing: 4px; margin: 10px 0;">
          ${secure_code}
        </div>
        <div style="font-size: 13.5px; color: #64748b; margin-top: 6px;">
          Registered Email ID: <strong style="color: #1e293b;">${to}</strong>
        </div>
      </div>

      <!-- Details Summary -->
      <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 12px; padding: 18px 20px; margin: 22px 0;">
        <div style="font-size: 12px; font-weight: 700; color: #64748b; text-transform: uppercase; letter-spacing: 1px; margin-bottom: 10px;">
          Registration Credentials
        </div>
        <div style="font-size: 14px; color: #334155; margin-bottom: 6px;">
          <strong>Registered Email:</strong> <span style="font-family: monospace; color: #4f46e5; font-weight: 700;">${to}</span>
        </div>
        <div style="font-size: 14px; color: #334155; margin-bottom: 6px;">
          <strong>Secure Code:</strong> <span style="font-family: monospace; color: #0f172a; font-weight: 700;">${secure_code}</span>
        </div>
        ${college_name ? `
        <div style="font-size: 14px; color: #334155; margin-bottom: 6px;">
          <strong>Institution / College:</strong> ${college_name}
        </div>` : ''}
        <div style="font-size: 14px; color: #334155;">
          <strong>Assigned Role:</strong> <span style="background: #4f46e5; color: #fff; padding: 2px 10px; border-radius: 10px; font-size: 12px; font-weight: 700;">COLLEGE ADMINISTRATOR</span>
        </div>
      </div>

      <div style="background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px; padding: 16px 20px; margin: 20px 0;">
        <div style="font-size: 13px; font-weight: 700; color: #334155; margin-bottom: 8px;">Registration Instructions:</div>
        <ol style="margin: 0; padding-left: 20px; color: #475569; font-size: 13.5px; line-height: 1.6;">
          <li>Click the <strong>Complete Your Registration</strong> button below.</li>
          <li>Your registered email and secure code will be pre-filled automatically.</li>
          <li>Create and confirm your secure password.</li>
          <li>Once submitted, your account will be active on the portal.</li>
        </ol>
      </div>

      <div style="text-align: center; margin-top: 32px;">
        <a href="${regUrl}" style="background: linear-gradient(135deg, #4f46e5 0%, #06b6d4 100%); color: #ffffff; text-decoration: none; padding: 14px 36px; border-radius: 10px; font-weight: 700; font-size: 15px; display: inline-block; box-shadow: 0 4px 14px rgba(79, 70, 229, 0.35);">
          Complete Your Registration &rarr;
        </a>
      </div>
    `;

    const htmlContent = renderBaseTemplate({
      title: 'Complete Your Registration',
      subtitle: `Secure Code for ${college_name || 'Institutional Administrator'}`,
      contentHtml,
      footerNote: 'Please keep this secure code confidential. Only use it with your registered email.',
    });

    const subject = `Action Required: Complete your registration with this secure code and email (${secure_code})`;
    const textContent = `Hello ${name},\n\nYour Super Administrator has generated a Secure Authorization Code for ${college_name || 'your college'} on the Campus Training Portal.\n\nPlease complete your registration with this secure code and email:\n\nEmail ID: ${to}\nSecure Access Code: ${secure_code}\n${college_name ? `College: ${college_name}\n` : ''}Role: College Administrator\n\nComplete Registration URL:\n${regUrl}\n\nBest regards,\nCampus Training Portal Team`;

    return await sendEmail({
      to,
      toName: name,
      subject,
      htmlContent,
      textContent,
    });
  } catch (error) {
    console.error(`[Email Service Error] sendAdminRegistrationCodeEmail failed for ${to}:`, error.message);
    return null;
  }
};

/**
 * Send Generic Email wrapped in standard Portal Template via SMTP
 */
export const sendGenericEmail = async ({ to, subject, html, text }) => {
  try {
    const htmlContent = html
      ? renderBaseTemplate({
        title: subject || 'Training Portal Notification',
        subtitle: '',
        contentHtml: html,
      })
      : null;

    return await sendEmail({
      to,
      subject,
      htmlContent,
      textContent: text,
    });
  } catch (error) {
    console.error(`[Email Error] Failed to send generic email to ${to}:`, error.message);
    throw error;
  }
};

/**
 * Send email to User confirming their registration is pending admin approval
 */
export const sendRegistrationPendingEmail = async ({ to, name, role = 'student', collegeName = '' }) => {
  try {
    const roleUpper = String(role).toUpperCase();
    const contentHtml = `
      <div style="font-size: 20px; color: #0f172a; font-weight: 700; margin-bottom: 12px;">
        Registration Submitted
      </div>
      <p style="margin: 0 0 16px 0; color: #475569; font-size: 15px; line-height: 1.6;">
        Hello <strong>${name}</strong>, thank you for registering for the role of <strong>${roleUpper}</strong>${collegeName ? ` at <strong>${collegeName}</strong>` : ''}.
      </p>

      <div style="background-color: #fffbeb; border-left: 4px solid #f59e0b; padding: 16px; border-radius: 8px; margin: 20px 0;">
        <div style="font-weight: 700; color: #92400e; font-size: 14px; margin-bottom: 4px;">
          Account Status: Pending Administrator Approval
        </div>
        <div style="color: #78350f; font-size: 13.5px; line-height: 1.5;">
          Your registration has been forwarded to the College Administrator for verification. You will receive an official approval confirmation email once your account has been reviewed and activated.
        </div>
      </div>

      <p style="margin: 16px 0 0 0; color: #64748b; font-size: 13.5px; line-height: 1.5;">
        No further action is required from you at this time. Once approved, you will be able to log in with your registered email and password.
      </p>
    `;

    const htmlContent = renderBaseTemplate({
      title: 'Campus Training Portal',
      subtitle: 'Registration Under Review',
      contentHtml,
      footerNote: 'Need urgent access? Reach out directly to your campus administrator.',
    });

    return await sendEmail({
      to,
      toName: name,
      subject: `Registration Received: Pending Administrator Approval`,
      htmlContent,
      textContent: `Hello ${name},\n\nYour registration as ${roleUpper} has been received and is pending approval from your College Administrator.\n\nYou will receive an email as soon as your account is approved and activated.\n\nBest regards,\nCampus Training Portal Team`,
    });
  } catch (error) {
    console.error(`[Email Error] sendRegistrationPendingEmail failed for ${to}:`, error.message);
    return null;
  }
};

/**
 * Send email to Admin notifying that a new user registration requires approval
 */
export const sendAdminNewPendingUserEmail = async ({ adminEmail, adminName = 'Administrator', userName, userEmail, userRole, collegeName = '' }) => {
  try {
    const roleUpper = String(userRole).toUpperCase();
    const reviewUrl = `${getPrimaryFrontendUrl()}/admin/approve-users`;

    const contentHtml = `
      <div style="font-size: 20px; color: #0f172a; font-weight: 700; margin-bottom: 12px;">
        New Registration Awaiting Your Approval
      </div>
      <p style="margin: 0 0 16px 0; color: #475569; font-size: 15px; line-height: 1.6;">
        Hello <strong>${adminName}</strong>, a new applicant has registered and is waiting for your review on the portal.
      </p>

      <div style="background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px; padding: 18px; margin: 20px 0;">
        <div style="font-size: 14px; color: #334155; margin-bottom: 8px;">
          <strong>Applicant Name:</strong> ${userName}
        </div>
        <div style="font-size: 14px; color: #334155; margin-bottom: 8px;">
          <strong>Email:</strong> <span style="color:#2563eb; font-weight:600;">${userEmail}</span>
        </div>
        <div style="font-size: 14px; color: #334155;">
          <strong>Requested Role:</strong> <span style="background:#ede9fe; color:#6d28d9; padding:2px 8px; border-radius:6px; font-weight:700; font-size:12px;">${roleUpper}</span>
        </div>
      </div>

      <div style="text-align: center; margin-top: 28px;">
        <a href="${reviewUrl}" style="background: linear-gradient(135deg, #2563eb 0%, #4f46e5 100%); color: #ffffff; text-decoration: none; padding: 12px 28px; border-radius: 8px; font-weight: 700; font-size: 14px; display: inline-block;">
          Review in Approve Users &rarr;
        </a>
      </div>
    `;

    const htmlContent = renderBaseTemplate({
      title: 'Campus Training Portal',
      subtitle: 'New User Registration Alert',
      contentHtml,
      footerNote: 'You received this notification because you are a registered administrator.',
    });

    return await sendEmail({
      to: adminEmail,
      toName: adminName,
      subject: `Action Required: New ${roleUpper} Registration (${userName}) Pending Approval`,
      htmlContent,
      textContent: `Hello ${adminName},\n\nA new user (${userName}, ${userEmail}) has registered as ${roleUpper} and is awaiting your approval.\n\nReview them at: ${reviewUrl}\n\nBest regards,\nCampus Training Portal`,
    });
  } catch (error) {
    console.error(`[Email Error] sendAdminNewPendingUserEmail failed for ${adminEmail}:`, error.message);
    return null;
  }
};

/**
 * Send Account Activation Email for newly provisioned Admin, Mentor, Coordinator, Trainer
 * Dispatches activation token link to allow the user to set their password.
 */
export const sendStaffActivationEmail = async ({ to, name, role = 'Staff', rawToken }) => {
  try {
    const frontendUrl = getPrimaryFrontendUrl();
    const activationLink = `${frontendUrl}/activate-account?token=${rawToken}&email=${encodeURIComponent(to)}`;
    const subject = 'Welcome to TrainX – Activate Your Account';

    const contentHtml = `
      <div style="font-size: 20px; color: #0f172a; font-weight: 700; margin-bottom: 12px;">
        Welcome to TrainX!
      </div>
      <p style="margin: 0 0 16px 0; color: #475569; font-size: 15px; line-height: 1.6;">
        Hello <strong>${name}</strong>,
      </p>
      <p style="margin: 0 0 16px 0; color: #475569; font-size: 15px; line-height: 1.6;">
        Welcome to TrainX!
      </p>
      <p style="margin: 0 0 20px 0; color: #475569; font-size: 15px; line-height: 1.6;">
        Your account has been successfully created by the administrator.
      </p>

      <!-- Account Details Box -->
      <div class="cred-box">
        <div style="font-size: 12px; font-weight: 800; color: #4338ca; text-transform: uppercase; letter-spacing: 1.5px; margin-bottom: 14px;">
          ACCOUNT DETAILS
        </div>
        <table class="cred-table" width="100%" cellpadding="0" cellspacing="0" border="0">
          <tr class="cred-row">
            <td class="cred-label">Registered Email</td>
            <td class="cred-val">
              <div class="cred-badge" style="background-color: #eef2ff; border: 1px solid #c7d2fe; color: #312e81; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, monospace;">
                ${to}
              </div>
            </td>
          </tr>
          <tr class="cred-row">
            <td class="cred-label">Assigned Role</td>
            <td class="cred-val">
              <div style="display: inline-block; background: #6366f1; color: #ffffff; padding: 4px 14px; border-radius: 20px; font-size: 11.5px; font-weight: 800; letter-spacing: 0.8px; text-transform: uppercase;">
                ${String(role).toUpperCase()}
              </div>
            </td>
          </tr>
        </table>
      </div>

      <p style="margin: 0 0 24px 0; color: #475569; font-size: 15px; line-height: 1.6;">
        To get started, please activate your account and set your password by clicking the button below.
      </p>

      <div style="text-align: center; margin: 32px 0;">
        <a href="${activationLink}" style="background: linear-gradient(135deg, #4f46e5 0%, #06b6d4 100%); color: #ffffff; padding: 14px 32px; font-size: 16px; font-weight: 600; text-decoration: none; border-radius: 8px; display: inline-block; box-shadow: 0 4px 12px rgba(79, 70, 229, 0.3);">
          Activate My Account
        </a>
      </div>

      <p style="margin: 24px 0 16px 0; color: #475569; font-size: 14px; line-height: 1.6;">
        After successfully setting your password, you can log in to TrainX using your registered email address and newly created password.
      </p>

      <div style="background-color: #f8fafc; border-radius: 8px; padding: 16px; margin: 24px 0; border: 1px solid #e2e8f0;">
        <p style="margin: 0 0 8px 0; color: #64748b; font-size: 12px; font-weight: 600;">DIRECT ACTIVATION LINK:</p>
        <p style="margin: 0; word-break: break-all; font-size: 12px; color: #4f46e5;">
          <a href="${activationLink}" style="color: #4f46e5; text-decoration: underline;">${activationLink}</a>
        </p>
      </div>

      <p style="margin: 24px 0 0 0; color: #64748b; font-size: 13px; line-height: 1.6;">
        Best Regards,<br/>
        <strong>TrainX Team</strong>
      </p>
    `;

    const htmlContent = renderBaseTemplate({
      title: 'Activate Your Account',
      subtitle: 'TrainX Staff & Administrator Onboarding',
      contentHtml,
      footerNote: 'This activation link is valid for 72 hours and can only be used once. For security reasons, do not share this link.',
    });

    const textContent = `Hello ${name},\n\nWelcome to TrainX!\n\nYour account has been successfully created by the administrator.\n\nTo get started, please activate your account and set your password by visiting:\n${activationLink}\n\nAfter successfully setting your password, you can log in to TrainX using your registered email address and newly created password.\n\nBest Regards,\nTrainX Team`;

    return await sendEmail({
      to,
      toName: name,
      subject,
      htmlContent,
      textContent,
    });
  } catch (error) {
    console.error(`[Email Service Error] sendStaffActivationEmail failed for ${to}:`, error.message);
    return null;
  }
};

/**
 * Part 1: Send Admin Invitation with Secure Code (Super Admin -> Admin)
 * Subject: Welcome to TrainX – Admin Account Activation
 */
export const sendAdminInvitationCodeEmail = async ({
  to,
  name = 'Admin',
  code,
  college_name = '',
  collegeName = '',
}) => {
  try {
    const finalCollegeName = college_name || collegeName || '';
    const frontendBase = getPrimaryFrontendUrl();
    const activationLink = `${frontendBase}/activate-account?role=college_admin&email=${encodeURIComponent(to)}&code=${encodeURIComponent(code)}`;
    const subject = 'Welcome to TrainX – Admin Account Activation';

    const contentHtml = `
      <div style="font-size: 20px; color: #0f172a; font-weight: 700; margin-bottom: 12px;">
        Welcome to TrainX!
      </div>
      <p style="margin: 0 0 16px 0; color: #475569; font-size: 15px; line-height: 1.6;">
        Hello <strong>${name}</strong>,
      </p>
      <p style="margin: 0 0 16px 0; color: #475569; font-size: 15px; line-height: 1.6;">
        Welcome to TrainX!
      </p>
      <p style="margin: 0 0 20px 0; color: #475569; font-size: 15px; line-height: 1.6;">
        You have been invited to join TrainX as an Admin${finalCollegeName ? ` for <strong>${finalCollegeName}</strong>` : ''}.
      </p>
      <p style="margin: 0 0 24px 0; color: #475569; font-size: 15px; line-height: 1.6;">
        To activate your account, please click the button below.
      </p>

      <div style="text-align: center; margin: 28px 0;">
        <a href="${activationLink}" style="background: linear-gradient(135deg, #4f46e5 0%, #06b6d4 100%); color: #ffffff; padding: 14px 32px; font-size: 16px; font-weight: 600; text-decoration: none; border-radius: 8px; display: inline-block; box-shadow: 0 4px 12px rgba(79, 70, 229, 0.3);">
          Activate Your Account
        </a>
      </div>

      <!-- Secure Activation Code Box -->
      <div style="background-color: #f1f5f9; border: 2px dashed #4f46e5; border-radius: 12px; padding: 20px; text-align: center; margin: 24px 0;">
        <div style="font-size: 12px; font-weight: 700; color: #4338ca; text-transform: uppercase; letter-spacing: 1.5px; margin-bottom: 6px;">
          Your Secure Activation Code
        </div>
        <div style="font-family: monospace; font-size: 28px; font-weight: 800; color: #1e1b4b; letter-spacing: 3px; margin: 8px 0;">
          ${code}
        </div>
        <div style="font-size: 13px; color: #64748b;">
          Registered Email: <strong style="color: #1e293b;">${to}</strong>
        </div>
      </div>

      <p style="margin: 20px 0 16px 0; color: #475569; font-size: 14px; line-height: 1.6;">
        After clicking the button, you will be redirected to the TrainX activation page, where you can enter your activation code and create your password.
      </p>

      <p style="margin: 20px 0 16px 0; color: #475569; font-size: 14px; line-height: 1.6;">
        We look forward to having you on board!
      </p>

      <div style="background-color: #f8fafc; border-radius: 8px; padding: 14px; margin: 20px 0; border: 1px solid #e2e8f0;">
        <p style="margin: 0 0 6px 0; color: #64748b; font-size: 12px; font-weight: 600;">DIRECT ACTIVATION LINK:</p>
        <p style="margin: 0; word-break: break-all; font-size: 12px; color: #4f46e5;">
          <a href="${activationLink}" style="color: #4f46e5; text-decoration: underline;">${activationLink}</a>
        </p>
      </div>

      <p style="margin: 24px 0 0 0; color: #64748b; font-size: 13px; line-height: 1.6;">
        Regards,<br/>
        <strong>TrainX Team</strong>
      </p>
    `;

    const htmlContent = renderBaseTemplate({
      title: 'Welcome to TrainX',
      subtitle: 'Admin Account Activation',
      contentHtml,
      footerNote: 'This secure code can only be used once to activate your administrator account.',
    });

    const textContent = `Hello ${name},\n\nWelcome to TrainX!\n\nYou have been invited to join TrainX as an Admin.\n\nTo activate your account, please click the link below:\n${activationLink}\n\nYour Secure Activation Code: ${code}\n\nAfter clicking the link, you will be redirected to the TrainX activation page, where you can enter your activation code and create your password.\n\nWe look forward to having you on board!\n\nRegards,\nTrainX Team`;

    return await sendEmail({
      to,
      toName: name,
      subject,
      htmlContent,
      textContent,
    });
  } catch (error) {
    console.error(`[Email Service Error] sendAdminInvitationCodeEmail failed for ${to}:`, error.message);
    throw error;
  }
};

/**
 * Part 3: Send Staff Invitation with Secure Code (Admin -> Mentor, Coordinator, Trainer)
 * Subject: Welcome to TrainX – Activate Your Account
 */
export const sendStaffInvitationCodeEmail = async ({
  to,
  name = 'User',
  role = 'Staff',
  code,
  college_name = '',
  collegeName = '',
}) => {
  try {
    const finalCollegeName = college_name || collegeName || '';
    const frontendBase = getPrimaryFrontendUrl();
    const roleCapitalized = String(role).charAt(0).toUpperCase() + String(role).slice(1).replace(/_/g, ' ');
    const activationLink = `${frontendBase}/activate-account?role=${encodeURIComponent(role)}&email=${encodeURIComponent(to)}&code=${encodeURIComponent(code)}`;
    const subject = 'Welcome to TrainX – Activate Your Account';

    const contentHtml = `
      <div style="font-size: 20px; color: #0f172a; font-weight: 700; margin-bottom: 12px;">
        Welcome to TrainX!
      </div>
      <p style="margin: 0 0 16px 0; color: #475569; font-size: 15px; line-height: 1.6;">
        Hello <strong>${name}</strong>,
      </p>
      <p style="margin: 0 0 16px 0; color: #475569; font-size: 15px; line-height: 1.6;">
        Welcome to TrainX!
      </p>
      <p style="margin: 0 0 20px 0; color: #475569; font-size: 15px; line-height: 1.6;">
        You have been invited to join TrainX as a <strong>${roleCapitalized}</strong>${finalCollegeName ? ` for <strong>${finalCollegeName}</strong>` : ''}.
      </p>
      <p style="margin: 0 0 24px 0; color: #475569; font-size: 15px; line-height: 1.6;">
        To activate your account, please click the button below.
      </p>

      <div style="text-align: center; margin: 28px 0;">
        <a href="${activationLink}" style="background: linear-gradient(135deg, #4f46e5 0%, #06b6d4 100%); color: #ffffff; padding: 14px 32px; font-size: 16px; font-weight: 600; text-decoration: none; border-radius: 8px; display: inline-block; box-shadow: 0 4px 12px rgba(79, 70, 229, 0.3);">
          Activate Your Account
        </a>
      </div>

      <!-- Secure Activation Code Box -->
      <div style="background-color: #f1f5f9; border: 2px dashed #4f46e5; border-radius: 12px; padding: 20px; text-align: center; margin: 24px 0;">
        <div style="font-size: 12px; font-weight: 700; color: #4338ca; text-transform: uppercase; letter-spacing: 1.5px; margin-bottom: 6px;">
          Your Secure Activation Code
        </div>
        <div style="font-family: monospace; font-size: 28px; font-weight: 800; color: #1e1b4b; letter-spacing: 3px; margin: 8px 0;">
          ${code}
        </div>
        <div style="font-size: 13px; color: #64748b;">
          Assigned Role: <strong style="color: #4f46e5;">${roleCapitalized}</strong> &bull; Registered Email: <strong style="color: #1e293b;">${to}</strong>
        </div>
      </div>

      <p style="margin: 20px 0 16px 0; color: #475569; font-size: 14px; line-height: 1.6;">
        After clicking the button, you will be redirected to the TrainX activation page, where you can enter your activation code and create your password.
      </p>

      <p style="margin: 20px 0 16px 0; color: #475569; font-size: 14px; line-height: 1.6;">
        We look forward to having you on board!
      </p>

      <div style="background-color: #f8fafc; border-radius: 8px; padding: 14px; margin: 20px 0; border: 1px solid #e2e8f0;">
        <p style="margin: 0 0 6px 0; color: #64748b; font-size: 12px; font-weight: 600;">DIRECT ACTIVATION LINK:</p>
        <p style="margin: 0; word-break: break-all; font-size: 12px; color: #4f46e5;">
          <a href="${activationLink}" style="color: #4f46e5; text-decoration: underline;">${activationLink}</a>
        </p>
      </div>

      <p style="margin: 24px 0 0 0; color: #64748b; font-size: 13px; line-height: 1.6;">
        Regards,<br/>
        <strong>TrainX Team</strong>
      </p>
    `;

    const htmlContent = renderBaseTemplate({
      title: 'Welcome to TrainX',
      subtitle: `${roleCapitalized} Account Activation`,
      contentHtml,
      footerNote: 'This secure code can only be used once to activate your account.',
    });

    const textContent = `Hello ${name},\n\nWelcome to TrainX!\n\nYou have been invited to join TrainX as a ${roleCapitalized}.\n\nTo activate your account, please click the link below:\n${activationLink}\n\nYour Secure Activation Code: ${code}\n\nAfter clicking the link, you will be redirected to the TrainX activation page, where you can enter your activation code and create your password.\n\nWe look forward to having you on board!\n\nRegards,\nTrainX Team`;

    return await sendEmail({
      to,
      toName: name,
      subject,
      htmlContent,
      textContent,
    });
  } catch (error) {
    console.error(`[Email Service Error] sendStaffInvitationCodeEmail failed for ${to}:`, error.message);
    throw error;
  }
};

/**
 * Part 5: Send Direct Admin Creation Welcome Email (Super Admin -> Add User)
 * Subject: Welcome to TrainX – Your Admin Account Has Been Created
 */
export const sendAdminDirectCreatedEmail = async ({
  to,
  name = 'Admin',
  temporaryPassword,
  collegeName = '',
}) => {
  try {
    const frontendBase = getPrimaryFrontendUrl();
    const loginUrl = `${frontendBase}/`;
    const subject = 'Welcome to TrainX – Your Admin Account Has Been Created';

    const contentHtml = `
      <div style="font-size: 20px; color: #0f172a; font-weight: 700; margin-bottom: 12px;">
        Welcome ${name}!
      </div>
      <p style="margin: 0 0 16px 0; color: #475569; font-size: 15px; line-height: 1.6;">
        Hello <strong>${name}</strong>,
      </p>
      <p style="margin: 0 0 16px 0; color: #475569; font-size: 15px; line-height: 1.6;">
        Welcome to TrainX!
      </p>
      <p style="margin: 0 0 20px 0; color: #475569; font-size: 15px; line-height: 1.6;">
        Your Admin account has been created by the Super Admin${collegeName ? ` for <strong>${collegeName}</strong>` : ''}.
      </p>
      <p style="margin: 0 0 20px 0; color: #475569; font-size: 15px; line-height: 1.6;">
        You can log in to your account using the credentials below:
      </p>

      <!-- Credentials Box -->
      <div class="cred-box">
        <div style="font-size: 12px; font-weight: 800; color: #4338ca; text-transform: uppercase; letter-spacing: 1.5px; margin-bottom: 14px;">
          YOUR LOGIN CREDENTIALS
        </div>

        <table class="cred-table" width="100%" cellpadding="0" cellspacing="0" border="0">
          <tr class="cred-row">
            <td class="cred-label">Email Address (Login ID)</td>
            <td class="cred-val">
              <div class="cred-badge" style="background-color: #eef2ff; border: 1px solid #c7d2fe; color: #312e81; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, monospace;">
                ${to}
              </div>
            </td>
          </tr>
          <tr class="cred-row">
            <td class="cred-label">Temporary Password</td>
            <td class="cred-val">
              <div class="cred-badge" style="background-color: #ecfdf5; border: 1px solid #a7f3d0; color: #065f46; font-family: 'Courier New', Consolas, monospace; letter-spacing: 1.5px; font-size: 16px;">
                ${temporaryPassword}
              </div>
            </td>
          </tr>
          ${collegeName ? `
          <tr class="cred-row">
            <td class="cred-label">College / Institution</td>
            <td class="cred-val">
              <div class="cred-badge" style="background-color: #f1f5f9; border: 1px solid #e2e8f0; color: #1e293b;">
                ${collegeName}
              </div>
            </td>
          </tr>` : ''}
          <tr class="cred-row">
            <td class="cred-label">Assigned Role</td>
            <td class="cred-val">
              <div style="display: inline-block; background: #6366f1; color: #ffffff; padding: 4px 14px; border-radius: 20px; font-size: 11.5px; font-weight: 800; letter-spacing: 0.8px; text-transform: uppercase;">
                College Administrator
              </div>
            </td>
          </tr>
        </table>
      </div>

      <div style="background-color: #fffbeb; border: 1px solid #fde68a; border-left: 4px solid #f59e0b; padding: 14px 18px; border-radius: 8px; margin: 20px 0;">
        <p style="margin: 0; color: #92400e; font-size: 13.5px; line-height: 1.5; font-weight: 600;">
          For security reasons, you will be prompted to change your password immediately after your first login.
        </p>
      </div>

      <div style="text-align: center; margin: 28px 0;">
        <a href="${loginUrl}" style="background: linear-gradient(135deg, #2563eb 0%, #4f46e5 100%); color: #ffffff; padding: 14px 34px; font-size: 15px; font-weight: 700; text-decoration: none; border-radius: 8px; display: inline-block; box-shadow: 0 4px 12px rgba(37, 99, 235, 0.3);">
          Login to TrainX &rarr;
        </a>
      </div>

      <p style="margin: 24px 0 0 0; color: #64748b; font-size: 13px; line-height: 1.6;">
        Regards,<br/>
        <strong>TrainX Team</strong>
      </p>
    `;

    const htmlContent = renderBaseTemplate({
      title: 'Welcome to TrainX',
      subtitle: 'Your Admin Account Has Been Created',
      contentHtml,
      footerNote: 'Please keep your credentials confidential. You will be prompted to set a permanent password upon login.',
    });

    const textContent = `Hello ${name},\n\nWelcome to TrainX!\n\nYour Admin account has been created by the Super Admin.\n\nYou can log in to your account using the credentials below:\nEmail: ${to}\nTemporary Password: ${temporaryPassword}\n\nFor security reasons, you will be prompted to change your password immediately after your first login.\n\nLogin to TrainX at: ${loginUrl}\n\nRegards,\nTrainX Team`;

    return await sendEmail({
      to,
      toName: name,
      subject,
      htmlContent,
      textContent,
    });
  } catch (error) {
    console.error(`[Email Service Error] sendAdminDirectCreatedEmail failed for ${to}:`, error.message);
    throw error;
  }
};

/**
 * Send Account Rejection Email
 * Subject: TrainX Account Registration Update
 */
export const sendAccountRejectionEmail = async ({
  to,
  name = 'User',
  role = 'User',
  reason = '',
}) => {
  try {
    const roleCapitalized = String(role).charAt(0).toUpperCase() + String(role).slice(1).replace(/_/g, ' ');
    const subject = 'TrainX Account Registration Update';

    const contentHtml = `
      <div style="font-size: 20px; color: #0f172a; font-weight: 700; margin-bottom: 12px;">
        TrainX Registration Update
      </div>
      <p style="margin: 0 0 16px 0; color: #475569; font-size: 15px; line-height: 1.6;">
        Hello <strong>${name}</strong>,
      </p>
      <p style="margin: 0 0 16px 0; color: #475569; font-size: 15px; line-height: 1.6;">
        Thank you for your interest in TrainX. Your registration request for the role of <strong>${roleCapitalized}</strong> was not approved at this time.
      </p>

      ${reason ? `
      <div style="background-color: #fef2f2; border-left: 4px solid #ef4444; padding: 14px 18px; border-radius: 8px; margin: 20px 0;">
        <div style="font-weight: 700; color: #991b1b; font-size: 13.5px; margin-bottom: 4px;">Reason:</div>
        <div style="color: #b91c1c; font-size: 13.5px; line-height: 1.5;">${reason}</div>
      </div>` : ''}

      <p style="margin: 20px 0 0 0; color: #64748b; font-size: 13.5px; line-height: 1.6;">
        If you believe this was an error or require further assistance, please contact your institution's placement coordinator or administrator.
      </p>

      <p style="margin: 24px 0 0 0; color: #64748b; font-size: 13px; line-height: 1.6;">
        Regards,<br/>
        <strong>TrainX Team</strong>
      </p>
    `;

    const htmlContent = renderBaseTemplate({
      title: 'TrainX',
      subtitle: 'Registration Status Update',
      contentHtml,
      footerNote: 'Need assistance? Reach out to your institution administrator.',
    });

    const textContent = `Hello ${name},\n\nYour ${roleCapitalized} account request was not approved at this time.${reason ? `\n\nReason: ${reason}` : ''}\n\nIf you have questions, please reach out to your institution administrator.\n\nRegards,\nTrainX Team`;

    return await sendEmail({
      to,
      toName: name,
      subject,
      htmlContent,
      textContent,
    });
  } catch (error) {
    console.error(`[Email Service Error] sendAccountRejectionEmail failed for ${to}:`, error.message);
    return null;
  }
};

/**
 * D4: Escape HTML special characters before interpolating user-controlled text into email HTML.
 */
export const escapeEmailHtml = (value) =>
  String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const sanitizeMeetingUrl = (url) => {
  const trimmed = String(url ?? '').trim();
  return /^https?:\/\//i.test(trimmed) ? trimmed : '';
};

/**
 * Pure builder for session invite/reschedule/cancel email content (easy to unit-test).
 */
export const buildSessionInviteEmailContent = ({
  toName = 'Student',
  title = 'Online Training Session',
  subject: topicSubject = 'Online Session',
  department = '',
  batch = '',
  mentorName = '',
  trainerName = '',
  date = '',
  time = '',
  endTime = '',
  duration = '60 mins',
  meetingLink = '',
  meetingCode = '',
  notes = '',
  organizerName = 'TrainX Admin',
  notificationType = 'invite', // 'invite' | 'reschedule' | 'cancel'
  isCancellation = false,
}) => {
  const mode = isCancellation ? 'cancel' : notificationType;
  const rawName = String(toName || 'Student').trim();
  const rawTitle = String(title || 'Online Training Session').trim();
  const rawTopic = String(topicSubject || 'Online Session').trim();
  const rawDept = String(department || '').trim();
  const rawBatch = String(batch || '').trim();
  const rawMentor = String(mentorName || '').trim();
  const rawTrainer = String(trainerName || '').trim();
  const rawDate = String(date || '').trim();
  const rawTime = String(time || '').trim();
  const rawEndTime = String(endTime || '').trim();
  const rawDuration = String(duration || '60 mins').trim();
  const rawMeetCode = String(meetingCode || '').trim();
  const rawNotes = String(notes || '').trim();
  const rawOrganizer = String(organizerName || 'TrainX Admin').trim();
  const safeUrl = sanitizeMeetingUrl(meetingLink);

  const safeName = escapeEmailHtml(rawName);
  const safeTitle = escapeEmailHtml(rawTitle);
  const safeTopic = escapeEmailHtml(rawTopic);
  const safeDept = escapeEmailHtml(rawDept);
  const safeBatch = escapeEmailHtml(rawBatch);
  const safeDate = escapeEmailHtml(rawDate || 'TBD');
  const safeDuration = escapeEmailHtml(rawDuration);
  const safeMeetCode = escapeEmailHtml(rawMeetCode);
  const safeNotes = escapeEmailHtml(rawNotes);
  const safeOrganizer = escapeEmailHtml(rawOrganizer);
  const safeHref = escapeEmailHtml(safeUrl);

  const timeRangeRaw = rawEndTime ? `${rawTime} – ${rawEndTime} (IST)` : `${rawTime || 'TBD'} (IST)`;
  const safeTimeRange = escapeEmailHtml(timeRangeRaw);
  const hostLineRaw = [rawMentor ? `Mentor: ${rawMentor}` : '', rawTrainer ? `Trainer: ${rawTrainer}` : '']
    .filter(Boolean)
    .join(' | ');
  const safeHostLine = escapeEmailHtml(hostLineRaw);

  const emailSubject = mode === 'cancel'
    ? `Cancelled: Online Training Session – ${rawTitle} – TrainX`
    : mode === 'reschedule'
    ? `Rescheduled: Online Training Session – ${rawTitle} – TrainX`
    : 'New Online Training Session Scheduled – TrainX';

  const heading = mode === 'cancel'
    ? 'Session Cancelled'
    : mode === 'reschedule'
    ? 'Online Training Session Rescheduled'
    : 'New Online Training Session Scheduled';

  const introText = mode === 'cancel'
    ? `The following online training session scheduled by <strong>${safeOrganizer}</strong> has been cancelled.`
    : mode === 'reschedule'
    ? `The schedule for <strong>${safeTitle}</strong> has been updated by <strong>${safeOrganizer}</strong>. Please use the updated date &amp; time below to join.`
    : `<strong>${safeOrganizer}</strong> has scheduled a new online training session for you. Please join at the scheduled time using the button below.`;

  const contentHtml = `
    <div style="font-size: 20px; color: ${mode === 'cancel' ? '#b91c1c' : '#0f172a'}; font-weight: 700; margin-bottom: 10px;">
      ${heading}
    </div>
    <p style="margin: 0 0 14px 0; color: #475569; font-size: 15px; line-height: 1.6;">
      Hello <strong>${safeName}</strong>,
    </p>
    <p style="margin: 0 0 18px 0; color: #475569; font-size: 14.5px; line-height: 1.6;">
      ${introText}
    </p>

    <div style="background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 12px; padding: 16px 20px; margin: 18px 0;">
      <table style="width: 100%; border-collapse: collapse; font-size: 14px; color: #1e293b;">
        <tr><td style="padding: 5px 0; color: #64748b; width: 120px;"><strong>Session:</strong></td><td style="padding: 5px 0; font-weight: 700;">${safeTitle}</td></tr>
        ${safeTopic ? `<tr><td style="padding: 5px 0; color: #64748b;"><strong>Description:</strong></td><td style="padding: 5px 0;">${safeTopic}</td></tr>` : ''}
        ${safeDept ? `<tr><td style="padding: 5px 0; color: #64748b;"><strong>Department:</strong></td><td style="padding: 5px 0;">${safeDept}</td></tr>` : ''}
        ${safeBatch ? `<tr><td style="padding: 5px 0; color: #64748b;"><strong>Batch:</strong></td><td style="padding: 5px 0;">${safeBatch}</td></tr>` : ''}
        <tr><td style="padding: 5px 0; color: #64748b;"><strong>Date:</strong></td><td style="padding: 5px 0;">${safeDate}</td></tr>
        <tr><td style="padding: 5px 0; color: #64748b;"><strong>Time:</strong></td><td style="padding: 5px 0; font-weight: 600;">${safeTimeRange}</td></tr>
        <tr><td style="padding: 5px 0; color: #64748b;"><strong>Duration:</strong></td><td style="padding: 5px 0;">${safeDuration}</td></tr>
        ${safeHostLine ? `<tr><td style="padding: 5px 0; color: #64748b;"><strong>Faculty:</strong></td><td style="padding: 5px 0;">${safeHostLine}</td></tr>` : ''}
        ${mode !== 'cancel' && safeMeetCode ? `<tr><td style="padding: 5px 0; color: #64748b;"><strong>Meet Code:</strong></td><td style="padding: 5px 0; font-family: monospace; font-weight: 700;">${safeMeetCode}</td></tr>` : ''}
      </table>
    </div>

    ${safeNotes ? `
    <div style="background-color: #eef2ff; border-left: 4px solid #4f46e5; padding: 12px 16px; border-radius: 8px; margin: 16px 0;">
      <div style="font-weight: 700; color: #3730a3; font-size: 12.5px; margin-bottom: 4px;">Instructions / Notes</div>
      <div style="color: #334155; font-size: 13.5px; line-height: 1.5; white-space: pre-line;">${safeNotes}</div>
    </div>` : ''}

    ${mode !== 'cancel' && safeUrl ? `
    <div style="text-align: center; margin: 26px 0 14px 0;">
      <a href="${safeHref}" target="_blank" rel="noopener noreferrer"
         style="display: inline-block; padding: 14px 30px; background: linear-gradient(135deg, #4f46e5 0%, #2563eb 100%); color: #ffffff; text-decoration: none; font-weight: 700; font-size: 15px; border-radius: 10px; letter-spacing: 0.03em;">
        JOIN GOOGLE MEET
      </a>
    </div>
    <p style="margin: 0 0 10px 0; color: #475569; font-size: 12.5px; text-align: center;">
      Please join 5 minutes before the scheduled start time using your registered email account.
    </p>
    <p style="margin: 0; color: #64748b; font-size: 12px; text-align: center; word-break: break-all;">
      Direct link: <a href="${safeHref}" style="color: #4f46e5;">${safeHref}</a>
    </p>` : ''}

    <p style="margin: 24px 0 0 0; color: #64748b; font-size: 13px; line-height: 1.6;">
      Regards,<br/>
      <strong>TrainX Training Team</strong>
    </p>
  `;

  const htmlContent = renderBaseTemplate({
    title: 'TrainX',
    subtitle: mode === 'cancel' ? 'Session Cancellation Notice' : mode === 'reschedule' ? 'Updated Session Schedule' : 'Online Training Session',
    contentHtml,
    footerNote: 'This invitation was sent individually to you by TrainX. Other recipients\' emails are kept private.',
  });

  const textContent = mode === 'cancel'
    ? `Hello ${rawName},\n\nThe online session "${rawTitle}" scheduled for ${rawDate} at ${timeRangeRaw} has been cancelled.${rawNotes ? `\n\nNotes: ${rawNotes}` : ''}\n\nRegards,\nTrainX Training Team`
    : `Hello ${rawName},\n\n${heading}: ${rawTitle}\n${rawDept ? `Department: ${rawDept}\n` : ''}${rawBatch ? `Batch: ${rawBatch}\n` : ''}Date: ${rawDate}\nTime: ${timeRangeRaw}\nDuration: ${rawDuration}\n${hostLineRaw ? `${hostLineRaw}\n` : ''}${rawMeetCode ? `Meet Code: ${rawMeetCode}\n` : ''}Join Google Meet: ${safeUrl}\n\nPlease join 5 minutes before the scheduled start time.${rawNotes ? `\n\nNotes: ${rawNotes}` : ''}\n\nRegards,\nTrainX Training Team`;

  return { subject: emailSubject, htmlContent, textContent };
};

/**
 * Send branded Online Session invite, reschedule, or cancellation email with a direct Google Meet link.
 */
export const sendSessionInviteEmail = async (params) => {
  const { to, toName = 'Student' } = params || {};
  const { subject, htmlContent, textContent } = buildSessionInviteEmailContent(params || {});
  return await sendEmail({
    to,
    toName: String(toName || 'Student').trim(),
    subject,
    htmlContent,
    textContent,
  });
};
