import crypto from "node:crypto";

export interface AAConsentRequest {
  customerReference: string;
  purpose: string;
  dateFrom: string;
  dateTo: string;
}

export interface AAConsentSession {
  consentReference: string;
  redirectUrl: string;
  status: "PENDING" | "GRANTED";
  environment: "SANDBOX";
  isSandbox: boolean;
}

export interface AAFinancialObservation {
  observationId: string;
  bankMasked: string;
  accountType: string;
  observedBalancePaise: string;
  recentCreditPaise: string;
  asOfTimestamp: string;
  provenance: "PARTNER_OBSERVED";
  isSandbox: true;
  disclaimer: string;
}

export interface IAccountAggregatorProvider {
  initiateConsent(request: AAConsentRequest): Promise<AAConsentSession>;
  createDataSession(consentReference: string): Promise<{ dataSessionId: string; status: "READY" }>;
  fetchFinancialInformation(sessionReference: string): Promise<AAFinancialObservation[]>;
  revokeConsent(consentReference: string): Promise<void>;
}

/**
 * Section 6.6 / 9.5.3: Setu AA Sandbox Boundary.
 * AA retrieves consented observations ONLY — never authorizes custody, debits, or transfers.
 */
export class SetuSandboxAdapter implements IAccountAggregatorProvider {
  readonly mode = process.env.SETU_AA_CLIENT_ID ? "SETU_SANDBOX_CONFIGURED" : "SETU_SANDBOX_MOCK";

  async initiateConsent(request: AAConsentRequest): Promise<AAConsentSession> {
    const ref = `SETU-SBX-CONSENT-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
    return {
      consentReference: ref,
      redirectUrl: `/app/settings?aaConsent=${encodeURIComponent(ref)}&purpose=${encodeURIComponent(request.purpose)}`,
      status: "GRANTED",
      environment: "SANDBOX",
      isSandbox: true,
    };
  }

  async createDataSession(consentReference: string): Promise<{ dataSessionId: string; status: "READY" }> {
    return {
      dataSessionId: `SETU-SBX-SESS-${consentReference.slice(-6)}-${crypto.randomBytes(2).toString("hex").toUpperCase()}`,
      status: "READY",
    };
  }

  async fetchFinancialInformation(sessionReference: string): Promise<AAFinancialObservation[]> {
    void sessionReference;
    const now = new Date().toISOString();
    return [
      {
        observationId: `AA-OBS-${crypto.randomBytes(4).toString("hex").toUpperCase()}`,
        bankMasked: "SBI •••• 4812 (Sandbox FIP)",
        accountType: "SAVINGS_OBSERVATION",
        observedBalancePaise: "425000",
        recentCreditPaise: "180000",
        asOfTimestamp: now,
        provenance: "PARTNER_OBSERVED",
        isSandbox: true,
        disclaimer:
          "Setu AA Sandbox observation only. Account Aggregator data does not represent custody inside SURE SAVINGS or transfer authority.",
      },
    ];
  }

  async revokeConsent(consentReference: string): Promise<void> {
    void consentReference;
    return;
  }
}

export function getSetuAAProvider(): SetuSandboxAdapter {
  return new SetuSandboxAdapter();
}
