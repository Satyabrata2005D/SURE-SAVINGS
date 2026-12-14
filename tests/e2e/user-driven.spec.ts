import { expect, test } from "@playwright/test";

test.describe("User-Driven Registration, Save & Resume Onboarding, and Empty Workspace Integrity", () => {
  test("Brand new customer starts strictly empty, saves onboarding step, resumes after relogin, and sees personal dashboard", async ({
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

    const uniqueSuffix = String(Date.now()).slice(-8);
    const email = `e2e.user.${uniqueSuffix}@example.com`;
    const phone = `+9199${uniqueSuffix}`;
    const fullName = `Priya Sharma ${uniqueSuffix.slice(-4)}`;

    // 1. Register new user without predefined financial fixture
    await page.goto("/auth/register");
    await page.locator("#reg-name").fill(fullName);
    await page.locator("#reg-phone").fill(phone);
    await page.locator("#reg-email").fill(email);
    await page.locator("#reg-pw").fill("StrongPass!2026");
    await page.getByRole("checkbox").first().check();
    await page.getByRole("button", { name: /Create Account & Generate Customer ID/i }).click();

    await expect(page.getByText(/UNIQUE CUSTOMER ID GENERATED/i)).toBeVisible();
    await page.getByRole("button", { name: /Start Guided Personal Setup/i }).click();
    await expect(page).toHaveURL(/\/app\/onboarding/);

    // 2. Navigate to Step 4 in onboarding, Save & Continue Later
    await page.getByRole("button", { name: /4\. Expenses/i }).click();
    await expect(page.getByText(/GUIDED CUSTOMER SETUP · STEP 4 OF 11/i)).toBeVisible();
    await page.getByRole("button", { name: /Save & Continue Later/i }).click();
    await expect(page).toHaveURL(/\/app\/dashboard/);

    // Verify resume banner & empty dashboard states
    await expect(page.getByText(new RegExp(fullName)).first()).toBeVisible();
    await expect(page.getByText(/Guided Setup in Progress/i).first()).toBeVisible();
    await expect(page.getByText(/You haven't created a savings goal yet\./i).first()).toBeVisible();
    await expect(page.getByText(/Add someone who needs to pay you\./i).first()).toBeVisible();

    // 3. Log out and sign back in with the newly registered account -> resumes at onboarding Step 4
    await page.getByRole("button", { name: /Sign out/i }).first().click();
    await expect(page).toHaveURL(/\/auth\/login/);

    await page.locator("#login-id").fill(email);
    await page.locator("#login-pw").fill("StrongPass!2026");
    await page.getByRole("button", { name: /Sign In/i }).first().click();

    await expect(page).toHaveURL(/\/app\/onboarding/);
    await expect(page.getByText(/GUIDED CUSTOMER SETUP · STEP 4 OF 11/i)).toBeVisible();

    // 4. Minimal activation at Step 11 (skip optional items) -> loads empty personalized dashboard
    await page.getByRole("button", { name: /11\. Review & Activate/i }).click();
    await page.getByRole("button", { name: /Confirm & Activate My Personalized Dashboard/i }).click();
    await expect(page).toHaveURL(/\/app\/dashboard/);

    await expect(page.getByText(new RegExp(fullName)).first()).toBeVisible();
    await expect(page.getByText(/You haven't created a savings goal yet\./i).first()).toBeVisible();

    // 5. Inspect empty states on Income, Emergency, Commitments, Receivables, Analytics (zero hardcoded fixtures)
    await page.goto("/app/income");
    await expect(page.getByText(/You haven't added any income sources\./i)).toBeVisible();

    await page.goto("/app/emergency");
    await expect(page.getByText(/Create your own emergency savings pocket\./i)).toBeVisible();

    await page.goto("/app/receivables");
    await expect(page.getByText(/Add someone who needs to pay you\./i).first()).toBeVisible();

    await page.goto("/app/analytics");
    await expect(page.getByText(/No savings goals added yet\./i).first()).toBeVisible();
    await expect(page.getByText(/No What-If simulation loaded yet\./i).first()).toBeVisible();

    const fatal = errors.filter((e) => !e.includes("WebGL"));
    expect(fatal).toHaveLength(0);
  });
});
