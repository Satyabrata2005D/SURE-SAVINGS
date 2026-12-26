import { expect, test } from "@playwright/test";

test.describe("Email-Only 6-Digit OTP Verification & User-Driven Portal Flows", () => {
  test("Registration hides phone-OTP badges, checks email exclusivity, and requires Email 6-Digit OTP", async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (err) => errors.push(err.message));
    page.on("response", (res) => {
      if (res.status() >= 500) errors.push(`HTTP ${res.status()} at ${res.url()}`);
    });
    page.on("console", (msg) => {
      if (msg.type() === "error") errors.push(msg.text());
    });

    await page.goto("/auth/register");
    await expect(page.getByText(/UNVERIFIED/i)).toHaveCount(0);
    await expect(page.getByText(/Phone verification is currently unavailable/i)).toHaveCount(0);
    await expect(page.getByRole("button", { name: /Send SMS OTP/i })).toHaveCount(0);
    await expect(page.getByText(/Permanent Email ID & 6-Digit OTP/i)).toBeVisible();
    await expect(page.getByText(/Email 6-Digit OTP: Pending \(Required\)/i)).toBeVisible();

    const submitBtn = page.getByRole("button", { name: /Create Account & Generate Customer ID/i });
    await expect(submitBtn).toBeDisabled();

    // Invalid email rejected cleanly in UI
    await page.locator("#reg-email").fill("not-an-email");
    await page.getByRole("button", { name: /^Send Email OTP$/i }).click();
    await expect(page.getByText(/Enter a valid email address first/i)).toBeVisible();

    // Delivery health endpoint returns emailOtpPolicy and smtp only (no Firebase keys)
    const healthRes = await page.request.get("/api/v1/auth/delivery-health");
    expect(healthRes.status()).toBe(200);
    const healthJson = await healthRes.json();
    expect(healthJson.data.emailOtpPolicy.ttlSeconds).toBe(300);
    expect(healthJson.data.smtp.host).toBe("smtp.gmail.com");
    expect(healthJson.data.firebase).toBeUndefined();
    expect(healthJson.data.phoneOtpPolicy).toBeUndefined();

    // Backend rejects unverified registration
    const unverifiedReg = await page.request.post("/api/v1/auth/register", {
      data: {
        fullLegalName: "Bypass Attempt User",
        email: "bypass.attempt@example.com",
        password: "StrongPassword#2026",
        consents: { accountProcessing: true, notifications: true },
      },
    });
    expect(unverifiedReg.status()).toBe(422);

    // Already-registered customer email cannot be claimed via OTP -> UI shows Sign In CTA and pre-fills /auth/login
    await page.locator("#reg-email").fill("ananya.gig@demo.suresavings.in");
    await page.getByRole("button", { name: /^Send Email OTP$/i }).click();
    await expect(page.getByText(/Email ID Already Registered/i)).toBeVisible();
    await expect(page.getByText(/This email ID is already taken\. You need to sign in/i).first()).toBeVisible();

    await page.getByRole("link", { name: /Sign in instead/i }).click();
    await expect(page).toHaveURL(/\/auth\/login\?email=ananya\.gig/);
    await expect(page.locator("#login-id")).toHaveValue("ananya.gig@demo.suresavings.in");

    // Sign in cleanly and verify permanent email + editable unique phone in /app/settings
    await page.locator("#login-pw").fill("SureSave@2026");
    await page.getByRole("button", { name: /Sign In/i }).first().click();
    await expect(page).toHaveURL(/\/app\/dashboard/);

    await page.goto("/app/settings");
    await expect(page.getByText(/Permanent Email ID/i)).toBeVisible();
    await expect(page.getByText(/Permanent · Cannot Edit/i)).toBeVisible();
    await expect(page.locator("#upd-phone")).toBeVisible();

    // Filter expected Chromium 409 log produced by testing intentional duplicate-email rejection
    const fatal = errors.filter((e) => !e.includes("WebGL") && !e.includes("409 (Conflict)"));
    expect(fatal).toHaveLength(0);
  });

  test("Authenticated customer loads personal workspace, verification status API, and 8-step guided onboarding", async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (err) => errors.push(err.message));
    page.on("response", (res) => {
      if (res.status() >= 500) errors.push(`HTTP ${res.status()} at ${res.url()}`);
    });
    page.on("console", (msg) => {
      if (msg.type() === "error") errors.push(msg.text());
    });

    await page.goto("/auth/login");
    await page.locator("#login-id").fill("ananya.gig@demo.suresavings.in");
    await page.locator("#login-pw").fill("SureSave@2026");
    await page.getByRole("button", { name: /Sign In/i }).first().click();

    await expect(page).toHaveURL(/\/app\/dashboard/);

    const verRes = await page.request.get("/api/v1/auth/verification-status");
    expect(verRes.status()).toBe(200);
    const verJson = await verRes.json();
    expect(verJson.data.mode).toBe("AUTHENTICATED");
    expect(verJson.data.emailVerified).toBe(true);

    await page.goto("/app/onboarding");
    await page.getByRole("button", { name: /3\. Savings Goals/i }).click();
    await expect(page.getByText(/GUIDED CUSTOMER SETUP · STEP 3 OF 8/i)).toBeVisible();

    // Filter expected Chromium 409 log produced by testing intentional duplicate-email rejection
    const fatal = errors.filter((e) => !e.includes("WebGL") && !e.includes("409 (Conflict)"));
    expect(fatal).toHaveLength(0);
  });
});
