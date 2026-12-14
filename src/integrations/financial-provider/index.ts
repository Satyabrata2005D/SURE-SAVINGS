import crypto from "node:crypto";

export type ProviderMode = "TRACKING_ONLY" | "SIMULATED" | "REGULATED_PARTNER";
export type RuntimeEnvironment = "DEVELOPMENT" | "STAGING" | "PRODUCTION";

export interface ProviderCapabilities {
  canInitiateDeposit: boolean;
  canVerifyDeposit: boolean;
  canInitiateWithdrawal: boolean;
  canVerifyBeneficiaryOwnership: boolean;
  canReleasePartialAmount: boolean;
  canPayBills: boolean;
  canSupportMandates: boolean;
  canReconcileTransactions: boolean;
}

export interface MoneyInstruction {
  instructionId: string;
  customerReference: string;
  amountPaise: bigint;
  currency: "INR";
  purpose: "GOAL_DEPOSIT" | "EMERGENCY_DEPOSIT" | "COMMITMENT_DEPOSIT" | "WITHDRAWAL" | "BILL_PAYMENT";
  idempotencyKey: string;
}

export interface ProviderTransaction {
  providerReference: string;
  instructionId: string;
  amountPaise: bigint;
  currency: "INR";
  status: "INITIATED" | "PENDING" | "SUCCEEDED" | "FAILED" | "REVERSED" | "REFUNDED";
  environment: RuntimeEnvironment;
  finality: "PROVISIONAL" | "FINAL";
  isSimulated: boolean;
  confirmedAt?: Date;
}

export interface IFinancialCustodyProvider {
  readonly providerId: string;
  readonly mode: ProviderMode;
  readonly capabilities: ProviderCapabilities;
  createDepositIntent(input: MoneyInstruction): Promise<ProviderTransaction>;
  verifyDeposit(providerReference: string): Promise<ProviderTransaction>;
  requestWithdrawal(input: MoneyInstruction): Promise<ProviderTransaction>;
  verifyBeneficiaryOwnership(beneficiaryToken: string): Promise<boolean>;
  releaseBillPayment(input: MoneyInstruction): Promise<ProviderTransaction>;
  getTransactionStatus(providerReference: string): Promise<ProviderTransaction>;
  reconcile(startDate: Date, endDate: Date): Promise<ProviderTransaction[]>;
}

/**
 * Section 6.5.2: Model A Tracking-Only Provider.
 * Fails closed on custody/money-movement operations (INV-07).
 */
export class TrackingOnlyProvider implements IFinancialCustodyProvider {
  readonly providerId = "tracking-only";
  readonly mode = "TRACKING_ONLY" as const;
  readonly capabilities: ProviderCapabilities = {
    canInitiateDeposit: false,
    canVerifyDeposit: false,
    canInitiateWithdrawal: false,
    canVerifyBeneficiaryOwnership: false,
    canReleasePartialAmount: false,
    canPayBills: false,
    canSupportMandates: false,
    canReconcileTransactions: false,
  };

  async createDepositIntent(): Promise<never> {
    throw new Error("Customer funds remain in their own bank; tracking mode cannot initiate deposits.");
  }
  async verifyDeposit(): Promise<never> {
    throw new Error("Tracking mode cannot verify partner deposits.");
  }
  async requestWithdrawal(): Promise<never> {
    throw new Error("Tracking mode cannot execute partner withdrawals.");
  }
  async verifyBeneficiaryOwnership(): Promise<boolean> {
    return false;
  }
  async releaseBillPayment(): Promise<never> {
    throw new Error("Model A tracking mode sends reminder notifications only; no partner bill payment.");
  }
  async getTransactionStatus(): Promise<never> {
    throw new Error("Tracking mode has no partner transactions.");
  }
  async reconcile(): Promise<ProviderTransaction[]> {
    return [];
  }
}

/**
 * Section 6.5.3: Model A Simulated Custody Adapter (STAGING / DEVELOPMENT ONLY).
 * Hard-blocked in PRODUCTION environment (TH-17 / Section 2.1.2).
 */
export class SimulatedCustodyProvider implements IFinancialCustodyProvider {
  readonly providerId = "simulated-custody-sandbox";
  readonly mode = "SIMULATED" as const;
  readonly capabilities: ProviderCapabilities = {
    canInitiateDeposit: true,
    canVerifyDeposit: true,
    canInitiateWithdrawal: true,
    canVerifyBeneficiaryOwnership: true,
    canReleasePartialAmount: true,
    canPayBills: true,
    canSupportMandates: true,
    canReconcileTransactions: true,
  };

  private assertNonProduction(): void {
    const appEnv = getCurrentEnvironmentMode();
    if (appEnv === "PRODUCTION") {
      throw new Error("SECURITY_BLOCK: SimulatedCustodyProvider is prohibited in PRODUCTION.");
    }
  }

  async createDepositIntent(input: MoneyInstruction): Promise<ProviderTransaction> {
    this.assertNonProduction();
    const env = getCurrentEnvironmentMode();
    return {
      providerReference: `SIM-DEP-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
      instructionId: input.instructionId,
      amountPaise: input.amountPaise,
      currency: "INR",
      status: "PENDING",
      environment: env,
      finality: "PROVISIONAL",
      isSimulated: true,
    };
  }

  async verifyDeposit(providerReference: string): Promise<ProviderTransaction> {
    this.assertNonProduction();
    const env = getCurrentEnvironmentMode();
    return {
      providerReference,
      instructionId: providerReference,
      amountPaise: 0n,
      currency: "INR",
      status: "SUCCEEDED",
      environment: env,
      finality: "FINAL",
      isSimulated: true,
      confirmedAt: new Date(),
    };
  }

  async requestWithdrawal(input: MoneyInstruction): Promise<ProviderTransaction> {
    this.assertNonProduction();
    const env = getCurrentEnvironmentMode();
    return {
      providerReference: `SIM-WDR-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
      instructionId: input.instructionId,
      amountPaise: input.amountPaise,
      currency: "INR",
      status: "SUCCEEDED",
      environment: env,
      finality: "FINAL",
      isSimulated: true,
      confirmedAt: new Date(),
    };
  }

  async verifyBeneficiaryOwnership(beneficiaryToken: string): Promise<boolean> {
    this.assertNonProduction();
    return beneficiaryToken.startsWith("SIM-BEN-") || beneficiaryToken.startsWith("BEN-");
  }

  async releaseBillPayment(input: MoneyInstruction): Promise<ProviderTransaction> {
    this.assertNonProduction();
    const env = getCurrentEnvironmentMode();
    return {
      providerReference: `SIM-BILL-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
      instructionId: input.instructionId,
      amountPaise: input.amountPaise,
      currency: "INR",
      status: "SUCCEEDED",
      environment: env,
      finality: "FINAL",
      isSimulated: true,
      confirmedAt: new Date(),
    };
  }

  async getTransactionStatus(providerReference: string): Promise<ProviderTransaction> {
    this.assertNonProduction();
    return this.verifyDeposit(providerReference);
  }

  async reconcile(): Promise<ProviderTransaction[]> {
    this.assertNonProduction();
    return [];
  }
}

export function getCurrentEnvironmentMode(): RuntimeEnvironment {
  const configured = process.env.SURE_SAVINGS_ENV?.toUpperCase();
  if (configured === "PRODUCTION") return "PRODUCTION";
  if (configured === "DEVELOPMENT") return "DEVELOPMENT";
  return "STAGING";
}

export function getFinancialProvider(requestedMode?: ProviderMode): IFinancialCustodyProvider {
  const env = getCurrentEnvironmentMode();
  if (env === "PRODUCTION") {
    // Model A production must stay strictly TRACKING_ONLY until Model B regulated partner sign-off.
    return new TrackingOnlyProvider();
  }
  if (requestedMode === "TRACKING_ONLY") {
    return new TrackingOnlyProvider();
  }
  return new SimulatedCustodyProvider();
}
