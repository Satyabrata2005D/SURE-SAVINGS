import nodemailer, { type SendMailOptions } from "nodemailer";

export interface EmailDispatchPayload {
  to: string;
  subject: string;
  text: string;
  html: string;
}

export interface EmailDispatchResult {
  provider: string;
  messageId: string;
  accepted: string[];
}

export type SmtpErrorCategory =
  | "CONFIG_MISSING"
  | "AUTH_FAILED"
  | "TLS_FAILURE"
  | "NETWORK_TIMEOUT"
  | "INVALID_SENDER"
  | "PROVIDER_REJECTED";

export interface SmtpConfig {
  host: string;
  port: number;
  secure: boolean;
  user: string;
  pass: string;
  from: string;
}

export interface SmtpVerificationReport {
  configured: boolean;
  missingEnvVars: string[];
  host: string | null;
  port: number | null;
  tlsMode: "STARTTLS" | "TLS" | "UNCONFIGURED";
  reachable: boolean;
  authenticated: boolean;
  senderValid: boolean;
  errorCategory?: SmtpErrorCategory;
  diagnosticMessage: string;
}

export class SmtpDeliveryError extends Error {
  readonly category: SmtpErrorCategory;
  readonly missingEnvVars: string[];

  constructor(category: SmtpErrorCategory, message: string, missingEnvVars: string[] = []) {
    super(message);
    this.category = category;
    this.missingEnvVars = missingEnvVars;
  }
}

export interface SimpleSmtpTransporter {
  verify: () => Promise<unknown>;
  sendMail: (mailOptions: SendMailOptions) => Promise<{
    messageId?: string;
    accepted?: unknown[];
    rejected?: unknown[];
  }>;
}

export type TestEmailCaptureFn = (payload: EmailDispatchPayload) => void | Promise<void>;
type TestTransporterFactoryFn = (cfg: SmtpConfig) => SimpleSmtpTransporter;

const globalForMailer = globalThis as unknown as {
  __ssTestEmailCapture?: TestEmailCaptureFn | null;
  __ssTestTransporterFactory?: TestTransporterFactoryFn | null;
};

/**
 * Strictly limited to unit/integration tests (`NODE_ENV === "test"`).
 * Raw OTP values are never returned in HTTP responses or logged.
 */
export function setTestEmailCapture(handler: TestEmailCaptureFn | null): void {
  if (process.env.NODE_ENV !== "test") {
    throw new Error("Test email capture hook is forbidden outside NODE_ENV=test.");
  }
  globalForMailer.__ssTestEmailCapture = handler;
}

export function setTestSmtpTransporterFactory(factory: TestTransporterFactoryFn | null): void {
  if (process.env.NODE_ENV !== "test") {
    throw new Error("Test SMTP transporter factory is forbidden outside NODE_ENV=test.");
  }
  globalForMailer.__ssTestTransporterFactory = factory;
}

function isPlaceholderOrBlank(value: string | undefined): boolean {
  const trimmed = value?.trim() || "";
  if (!trimmed) return true;
  if (/^YOUR_/i.test(trimmed) || /^<.*>$/.test(trimmed) || /^changeme$/i.test(trimmed)) {
    return true;
  }
  return false;
}

function extractEmailFromAddressHeader(header: string): string | null {
  const angleMatch = header.match(/<([^<>\s]+@[^<>\s]+\.[^<>\s]+)>/);
  if (angleMatch?.[1]) return angleMatch[1].trim().toLowerCase();
  const plainMatch = header.trim().match(/^([^\s@]+@[^\s@]+\.[^\s@]{2,})$/);
  return plainMatch?.[1]?.toLowerCase() ?? null;
}

export function validateSmtpEnvironment(): {
  ok: boolean;
  missingEnvVars: string[];
  invalidSenderIssue?: string;
  config: SmtpConfig | null;
} {
  const requiredNames = ["SMTP_HOST", "SMTP_PORT", "SMTP_USER", "SMTP_PASS", "SMTP_FROM"] as const;
  const missingEnvVars: string[] = [];

  for (const key of requiredNames) {
    if (isPlaceholderOrBlank(process.env[key])) {
      missingEnvVars.push(key);
    }
  }

  const host = process.env.SMTP_HOST?.trim() || "";
  const rawPort = Number(process.env.SMTP_PORT || 587);
  const port = Number.isInteger(rawPort) && rawPort > 0 && rawPort <= 65535 ? rawPort : 0;
  if (port === 0 && !missingEnvVars.includes("SMTP_PORT")) {
    missingEnvVars.push("SMTP_PORT");
  }

  const user = process.env.SMTP_USER?.trim() || "";
  const rawPass = process.env.SMTP_PASS?.trim() || "";
  const pass = host.toLowerCase() === "smtp.gmail.com" ? rawPass.replace(/\s+/g, "") : rawPass;
  const from = process.env.SMTP_FROM?.trim() || "";
  const secure =
    process.env.SMTP_SECURE !== undefined
      ? String(process.env.SMTP_SECURE).toLowerCase() === "true"
      : port === 465;

  if (missingEnvVars.length > 0) {
    return {
      ok: false,
      missingEnvVars,
      config: null,
    };
  }

  const senderEmail = extractEmailFromAddressHeader(from);
  if (!senderEmail) {
    return {
      ok: false,
      missingEnvVars: [],
      invalidSenderIssue: "SMTP_FROM must contain a valid sender email address (e.g. \"SURE SAVINGS <user@domain>\").",
      config: null,
    };
  }

  if (
    host.toLowerCase() === "smtp.gmail.com" &&
    senderEmail !== user.toLowerCase() &&
    process.env.ALLOW_CUSTOM_SMTP_SENDER !== "true"
  ) {
    return {
      ok: false,
      missingEnvVars: [],
      invalidSenderIssue:
        "For Gmail SMTP (smtp.gmail.com), SMTP_FROM email address must match the authenticated SMTP_USER address.",
      config: null,
    };
  }

  return {
    ok: true,
    missingEnvVars: [],
    config: { host, port, secure, user, pass, from },
  };
}

export function getHttpsEmailRelayConfig(): {
  provider: "GMAIL_APPS_SCRIPT" | "RESEND" | "BREVO";
  endpointOrKey: string;
  secret?: string;
  from: string;
} | null {
  const from = process.env.SMTP_FROM?.trim() || "SURE SAVINGS <suresavings2005@gmail.com>";
  const appsScriptUrl = process.env.GMAIL_APPS_SCRIPT_URL?.trim();
  if (appsScriptUrl && appsScriptUrl.startsWith("https://")) {
    return {
      provider: "GMAIL_APPS_SCRIPT",
      endpointOrKey: appsScriptUrl,
      secret: process.env.GMAIL_APPS_SCRIPT_SECRET?.trim() || undefined,
      from,
    };
  }
  const resendKey = process.env.RESEND_API_KEY?.trim();
  if (resendKey && !isPlaceholderOrBlank(resendKey)) {
    return { provider: "RESEND", endpointOrKey: resendKey, from };
  }
  const brevoKey = process.env.BREVO_API_KEY?.trim();
  if (brevoKey && !isPlaceholderOrBlank(brevoKey)) {
    return { provider: "BREVO", endpointOrKey: brevoKey, from };
  }
  return null;
}

export function isSmtpConfigured(): boolean {
  return Boolean(getHttpsEmailRelayConfig()) || validateSmtpEnvironment().ok;
}

function createTransporter(cfg: SmtpConfig): SimpleSmtpTransporter {
  if (process.env.NODE_ENV === "test" && globalForMailer.__ssTestTransporterFactory) {
    return globalForMailer.__ssTestTransporterFactory(cfg);
  }

  return nodemailer.createTransport({
    host: cfg.host,
    port: cfg.port,
    secure: cfg.secure,
    requireTLS: !cfg.secure,
    tls: {
      minVersion: "TLSv1.2",
    },
    auth: {
      user: cfg.user,
      pass: cfg.pass,
    },
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 15_000,
  });
}

export function classifySmtpError(err: unknown): {
  category: SmtpErrorCategory;
  safeMessage: string;
} {
  if (err instanceof SmtpDeliveryError) {
    return { category: err.category, safeMessage: err.message };
  }
  const code =
    typeof err === "object" && err !== null && "code" in err
      ? String((err as { code?: unknown }).code || "")
      : "";
  const responseCode =
    typeof err === "object" && err !== null && "responseCode" in err
      ? Number((err as { responseCode?: unknown }).responseCode || 0)
      : 0;
  const rawMessage = err instanceof Error ? err.message : String(err || "");
  const msgLower = rawMessage.toLowerCase();

  if (
    code === "EAUTH" ||
    responseCode === 535 ||
    responseCode === 534 ||
    msgLower.includes("username and password not accepted") ||
    msgLower.includes("invalid login") ||
    msgLower.includes("application-specific password")
  ) {
    return {
      category: "AUTH_FAILED",
      safeMessage:
        "SMTP authentication failed. Verify SMTP_USER and use a valid 16-character Gmail App Password (not your standard Google account password) in SMTP_PASS.",
    };
  }

  if (
    code.startsWith("ERR_TLS") ||
    code.includes("CERT") ||
    msgLower.includes("tls") ||
    msgLower.includes("ssl") ||
    msgLower.includes("wrong version number") ||
    msgLower.includes("certificate")
  ) {
    return {
      category: "TLS_FAILURE",
      safeMessage:
        "SMTP STARTTLS/TLS negotiation failed. Confirm port 587 with STARTTLS (SMTP_SECURE=false) or valid server certificate.",
    };
  }

  if (
    code === "ETIMEDOUT" ||
    code === "ESOCKETTIMEDOUT" ||
    code === "ECONNREFUSED" ||
    code === "ENOTFOUND" ||
    code === "EHOSTUNREACH" ||
    msgLower.includes("timeout")
  ) {
    const onRailway = Boolean(process.env.RAILWAY_ENVIRONMENT || process.env.RAILWAY_PROJECT_ID);
    return {
      category: "NETWORK_TIMEOUT",
      safeMessage: onRailway
        ? "Railway Free/Hobby plans block outbound SMTP port 587 at the network firewall. Add GMAIL_APPS_SCRIPT_URL (or RESEND_API_KEY / BREVO_API_KEY) in Railway Variables to send over HTTPS port 443, or upgrade Railway to Pro."
        : "Unable to reach the configured SMTP server (connection refused or timed out). Check SMTP_HOST, SMTP_PORT, and outbound firewall rules.",
    };
  }

  if (
    responseCode === 550 ||
    responseCode === 553 ||
    msgLower.includes("sender address rejected") ||
    msgLower.includes("mail from")
  ) {
    return {
      category: "INVALID_SENDER",
      safeMessage:
        "SMTP provider rejected SMTP_FROM sender address. Ensure SMTP_FROM uses the authenticated sender mailbox.",
    };
  }

  return {
    category: "PROVIDER_REJECTED",
    safeMessage: "SMTP provider rejected the email delivery request. Check provider configuration and recipient format.",
  };
}

export async function verifySmtpConnection(): Promise<SmtpVerificationReport> {
  const httpsRelay = getHttpsEmailRelayConfig();
  if (httpsRelay) {
    return {
      configured: true,
      missingEnvVars: [],
      host: `HTTPS:${httpsRelay.provider}:443`,
      port: 443,
      tlsMode: "TLS",
      reachable: true,
      authenticated: true,
      senderValid: true,
      diagnosticMessage: `HTTPS email relay configured (${httpsRelay.provider} on port 443). Ready for cloud platforms where SMTP 587 is restricted.`,
    };
  }

  const validation = validateSmtpEnvironment();
  if (!validation.ok || !validation.config) {
    if (validation.invalidSenderIssue) {
      return {
        configured: false,
        missingEnvVars: [],
        host: process.env.SMTP_HOST?.trim() || null,
        port: Number(process.env.SMTP_PORT || 587) || null,
        tlsMode: "UNCONFIGURED",
        reachable: false,
        authenticated: false,
        senderValid: false,
        errorCategory: "INVALID_SENDER",
        diagnosticMessage: validation.invalidSenderIssue,
      };
    }

    return {
      configured: false,
      missingEnvVars: validation.missingEnvVars,
      host: process.env.SMTP_HOST?.trim() || null,
      port: Number(process.env.SMTP_PORT || 587) || null,
      tlsMode: "UNCONFIGURED",
      reachable: false,
      authenticated: false,
      senderValid: false,
      errorCategory: "CONFIG_MISSING",
      diagnosticMessage: `Missing or placeholder SMTP environment variable(s): ${validation.missingEnvVars.join(", ")}.`,
    };
  }

  const cfg = validation.config;
  const tlsMode = cfg.secure ? "TLS" : "STARTTLS";

  try {
    const transporter = createTransporter(cfg);
    await transporter.verify();
    return {
      configured: true,
      missingEnvVars: [],
      host: cfg.host,
      port: cfg.port,
      tlsMode,
      reachable: true,
      authenticated: true,
      senderValid: true,
      diagnosticMessage: `SMTP connection verified via ${tlsMode} on ${cfg.host}:${cfg.port}.`,
    };
  } catch (err) {
    const classified = classifySmtpError(err);
    return {
      configured: true,
      missingEnvVars: [],
      host: cfg.host,
      port: cfg.port,
      tlsMode,
      reachable: classified.category !== "NETWORK_TIMEOUT" && classified.category !== "TLS_FAILURE",
      authenticated: classified.category !== "AUTH_FAILED" && classified.category !== "NETWORK_TIMEOUT" && classified.category !== "TLS_FAILURE",
      senderValid: classified.category !== "INVALID_SENDER",
      errorCategory: classified.category,
      diagnosticMessage: classified.safeMessage,
    };
  }
}

export async function dispatchTransactionalEmail(
  payload: EmailDispatchPayload,
): Promise<EmailDispatchResult> {
  if (
    process.env.NODE_ENV === "test" &&
    !isSmtpConfigured() &&
    !globalForMailer.__ssTestTransporterFactory
  ) {
    const transporter = nodemailer.createTransport({ jsonTransport: true });
    const info = await transporter.sendMail({
      from: process.env.SMTP_FROM?.trim() || "SURE SAVINGS <no-reply@suresavings.in>",
      to: payload.to,
      subject: payload.subject,
      text: payload.text,
      html: payload.html,
    });
    if (globalForMailer.__ssTestEmailCapture) {
      await globalForMailer.__ssTestEmailCapture(payload);
    }
    return {
      provider: "nodemailer-json-test",
      messageId: String(info.messageId || "test-message"),
      accepted: [payload.to],
    };
  }

  const httpsRelay = getHttpsEmailRelayConfig();
  if (httpsRelay) {
    if (httpsRelay.provider === "GMAIL_APPS_SCRIPT") {
      const resp = await fetch(httpsRelay.endpointOrKey, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          secret: httpsRelay.secret ?? "",
          to: payload.to,
          subject: payload.subject,
          text: payload.text,
          html: payload.html,
          fromName: "SURE SAVINGS",
        }),
      });
      if (!resp.ok) {
        throw new SmtpDeliveryError(
          "PROVIDER_REJECTED",
          `Gmail HTTPS relay rejected delivery (HTTP ${resp.status}).`,
        );
      }
      return {
        provider: "gmail-apps-script-https",
        messageId: `gas-${Date.now()}`,
        accepted: [payload.to],
      };
    }

    if (httpsRelay.provider === "RESEND") {
      const resp = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${httpsRelay.endpointOrKey}`,
        },
        body: JSON.stringify({
          from: httpsRelay.from,
          to: [payload.to],
          subject: payload.subject,
          text: payload.text,
          html: payload.html,
        }),
      });
      const json = (await resp.json().catch(() => ({}))) as { id?: string; message?: string };
      if (!resp.ok) {
        throw new SmtpDeliveryError(
          "PROVIDER_REJECTED",
          json.message || `Resend HTTPS API rejected delivery (HTTP ${resp.status}).`,
        );
      }
      return {
        provider: "resend-https",
        messageId: json.id || `resend-${Date.now()}`,
        accepted: [payload.to],
      };
    }

    if (httpsRelay.provider === "BREVO") {
      const senderEmail = extractEmailFromAddressHeader(httpsRelay.from) || "suresavings2005@gmail.com";
      const resp = await fetch("https://api.brevo.com/v3/smtp/email", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "api-key": httpsRelay.endpointOrKey,
        },
        body: JSON.stringify({
          sender: { name: "SURE SAVINGS", email: senderEmail },
          to: [{ email: payload.to }],
          subject: payload.subject,
          textContent: payload.text,
          htmlContent: payload.html,
        }),
      });
      const json = (await resp.json().catch(() => ({}))) as { messageId?: string; message?: string };
      if (!resp.ok) {
        throw new SmtpDeliveryError(
          "PROVIDER_REJECTED",
          json.message || `Brevo HTTPS API rejected delivery (HTTP ${resp.status}).`,
        );
      }
      return {
        provider: "brevo-https",
        messageId: json.messageId || `brevo-${Date.now()}`,
        accepted: [payload.to],
      };
    }
  }

  const validation = validateSmtpEnvironment();
  if (!validation.ok || !validation.config) {
    if (validation.invalidSenderIssue) {
      throw new SmtpDeliveryError("INVALID_SENDER", validation.invalidSenderIssue);
    }
    throw new SmtpDeliveryError(
      "CONFIG_MISSING",
      `Email OTP delivery requires missing environment variable(s): ${validation.missingEnvVars.join(", ")}.`,
      validation.missingEnvVars,
    );
  }

  const cfg = validation.config;
  try {
    const transporter = createTransporter(cfg);
    const info = await transporter.sendMail({
      from: cfg.from,
      to: payload.to,
      subject: payload.subject,
      text: payload.text,
      html: payload.html,
    });

    const accepted = Array.isArray(info.accepted) ? info.accepted.map(String) : [];
    const rejected = Array.isArray(info.rejected) ? info.rejected.map(String) : [];

    if (rejected.length > 0 || accepted.length === 0) {
      throw new SmtpDeliveryError(
        "PROVIDER_REJECTED",
        "SMTP provider rejected recipient delivery request.",
      );
    }

    return {
      provider: "nodemailer-smtp",
      messageId: String(info.messageId || "smtp-sent"),
      accepted,
    };
  } catch (err) {
    const classified = classifySmtpError(err);
    throw new SmtpDeliveryError(classified.category, classified.safeMessage);
  }
}

export function buildEmailOtpTemplate(params: {
  otpCode: string;
  ttlMinutes: number;
  purposeLabel: string;
}): { subject: string; text: string; html: string } {
  const subject = `SURE SAVINGS — Your ${params.purposeLabel} Code`;
  const text = [
    "SURE SAVINGS",
    "Smart Income Buffer",
    "",
    "Your SURE SAVINGS verification code is:",
    params.otpCode,
    "",
    "This code expires in five minutes.",
    "Never share this code with anyone.",
    "",
    "Support: +91 94664 95878 | suresavings2005@gmail.com",
  ].join("\n");

  const html = `
    <div style="font-family:Inter,Arial,sans-serif;background:#f7f9f5;padding:24px;color:#1e1e1c;">
      <div style="max-width:520px;margin:0 auto;background:#ffffff;border:1px solid #d5ddd0;border-radius:16px;padding:28px;">
        <p style="margin:0;font-size:15px;font-weight:700;letter-spacing:0.12em;text-transform:uppercase;color:#292f21;">
          SURE SAVINGS
        </p>
        <p style="margin:2px 0 18px;font-size:11px;letter-spacing:0.18em;text-transform:uppercase;color:#485735;font-weight:600;">
          Smart Income Buffer
        </p>
        <p style="margin:0 0 14px;font-size:14px;line-height:1.5;color:#1e1e1c;">
          Your SURE SAVINGS verification code is:
        </p>
        <div style="background:#f2f5ee;border:1px solid #48573533;border-radius:12px;padding:16px 20px;text-align:center;font-family:monospace;font-size:32px;letter-spacing:0.35em;font-weight:700;color:#292f21;">
          ${params.otpCode}
        </div>
        <p style="margin:18px 0 6px;font-size:13px;font-weight:600;color:#1e1e1c;">
          This code expires in five minutes.
        </p>
        <p style="margin:0;font-size:12px;line-height:1.5;color:#6f7268;">
          Never share this code with anyone.
        </p>
        <hr style="border:none;border-top:1px solid #e6ece2;margin:20px 0 14px;" />
        <p style="margin:0;font-size:11px;color:#6f7268;">
          Valid for single use (${params.ttlMinutes} minutes). Need help? Contact +91 94664 95878 or suresavings2005@gmail.com.
        </p>
      </div>
    </div>
  `.trim();

  return { subject, text, html };
}
