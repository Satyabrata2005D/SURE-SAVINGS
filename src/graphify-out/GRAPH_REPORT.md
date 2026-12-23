# Graph Report - src  (2026-12-23)

## Corpus Check
- cluster-only mode — file stats not available

## Summary
- 1012 nodes · 3307 edges · 48 communities (46 shown, 2 thin omitted)
- Extraction: 99% EXTRACTED · 1% INFERRED · 0% AMBIGUOUS · INFERRED: 29 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `65868bfb`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- apiSuccess
- money.ts
- CinematicHomepage.tsx
- getCurrentEnvironmentMode
- register/page.tsx
- PortalHeroHabitat3D.tsx
- withSystemContext
- parseDecimalRupeesToPaise
- login/page.tsx
- MasterWorld3DCanvas.tsx
- appendAuditLog
- emailAdapter.ts
- otp/route.ts
- auth/register/route.ts
- app/dashboard/page.tsx
- ChatbotContextProvider.tsx
- ref_react
- ensureDbReady
- HeroMossCliffsCanvas.tsx
- SupportedLocale
- resolver.ts
- chatbotService.ts
- RiveStatePulseBadge
- formatInrPaise
- setu-aa/index.ts
- chatbot.config.ts
- gemini/index.ts
- emailOtpService.ts
- GoalDetailPage
- admin/dashboard/page.tsx
- app/layout.tsx
- crypto.ts
- analytics/page.tsx
- income/page.tsx
- HeroFloatingHeadline.tsx
- ai/page.tsx
- EmergencyFundPage
- [id]/page.tsx
- SettingsAndKycPage
- privacy/page.tsx
- commitments/page.tsx
- notifications/page.tsx
- EcosystemNetworkDiagram.tsx
- upiLink.ts
- privacy/page.tsx
- EcosystemNetworkDiagram.tsx

## God Nodes (most connected - your core abstractions)
1. `apiSuccess()` - 105 edges
2. `requireCustomer()` - 76 edges
3. `handleRouteError()` - 74 edges
4. `apiError()` - 70 edges
5. `withUserContext()` - 67 edges
6. `withSystemContext()` - 53 edges
7. `parseDecimalRupeesToPaise()` - 46 edges
8. `appendAuditLog()` - 45 edges
9. `formatInrPaise()` - 43 edges
10. `computeAndSnapshotSixBalances()` - 36 edges

## Surprising Connections (you probably didn't know these)
- `PreGuardResult` --references--> `SupportedLocale`  [EXTRACTED]
  chatbot/safety/guards.ts → i18n/messages.ts
- `ChatbotReplyPayload` --references--> `SupportedLocale`  [EXTRACTED]
  chatbot/services/chatbotService.ts → i18n/messages.ts
- `CustomerSessionInfo` --references--> `SupportedLocale`  [EXTRACTED]
  components/portals/CustomerPortalShell.tsx → i18n/messages.ts
- `handleCreatePayer()` --calls--> `parseDecimalRupeesToPaise()`  [EXTRACTED]
  app/app/receivables/page.tsx → domain/money/money.ts
- `runWhatIf()` --calls--> `parseDecimalRupeesToPaise()`  [EXTRACTED]
  app/app/analytics/page.tsx → domain/money/money.ts

## Import Cycles
- None detected.

## Communities (48 total, 2 thin omitted)

### Community 0 - "apiSuccess"
Cohesion: 0.06
Nodes (34): POST(), postEmergencyFundingInTx(), GET(), ADR-0004, JournalDraft, LedgerBookType, LedgerPostingDraft, PostingSide (+26 more)

### Community 1 - "money.ts"
Cohesion: 0.06
Nodes (51): ChatRequestSchema, GET(), POST(), ChatbotConfig, CONFIDENTIAL_REFUSAL_MESSAGE, FeatureAvailabilityStatus, FINANCIAL_ACTION_BOUNDARY_MESSAGE, getChatbotConfig() (+43 more)

### Community 2 - "CinematicHomepage.tsx"
Cohesion: 0.11
Nodes (49): GET(), GET(), GET(), GET(), GET(), GET(), POST(), SaveAllocationsSchema (+41 more)

### Community 3 - "getCurrentEnvironmentMode"
Cohesion: 0.10
Nodes (35): EcosystemNetworkDiagram(), SignalBandChart(), SignalPoint, buildHeroPersonas(), CinematicHomepage(), HealthData, PublicPreviewData, SIGNAL_CHART_POINTS (+27 more)

### Community 4 - "register/page.tsx"
Cohesion: 0.10
Nodes (38): DELETE(), AdminLoginSchema, DELETE(), POST(), AdminRegisterSchema, FULL_ADMIN_ROLES, GET(), ImageDataUrlSchema (+30 more)

### Community 5 - "PortalHeroHabitat3D.tsx"
Cohesion: 0.10
Nodes (29): GET(), OverviewActionSchema, POST(), CommitmentActionSchema, POST(), EmergencyActionSchema, GET(), KycInitiateSchema (+21 more)

### Community 6 - "withSystemContext"
Cohesion: 0.10
Nodes (29): handleSendEmailOtp(), checkAndRecordRateLimit(), computeEmailOtpDigest(), constantTimeHexEqual(), EmailOtpPurpose, getEmailOtpPolicy(), getOtpHmacKey(), sendEmailOtpChallenge() (+21 more)

### Community 7 - "parseDecimalRupeesToPaise"
Cohesion: 0.13
Nodes (22): DriftwoodSignalCanvas, LagoonHorizonCanvas, EcosystemVault3DCanvas, DriftwoodSignalCanvas(), DriftwoodSignalFallback(), KineticGlassSculpture(), EcosystemVault3DCanvas(), LedgerVaultSculpture() (+14 more)

### Community 8 - "login/page.tsx"
Cohesion: 0.10
Nodes (21): AiInteractionRow, NumericalClaim, PortalHeroHabitat3D, ReadOnlyAiExplainerPage(), SAMPLE_PROMPTS, EmergencyData, AAPayload, FREQUENCIES (+13 more)

### Community 9 - "MasterWorld3DCanvas.tsx"
Cohesion: 0.17
Nodes (20): POST(), RegisterSchema, CreateDepositSchema, POST(), CalendarEntrySchema, CalendarUpdateSchema, POST(), CreateGoalSchema (+12 more)

### Community 10 - "appendAuditLog"
Cohesion: 0.13
Nodes (13): applyMigrations(), createEphemeralTestDb(), serialize(), withTx(), enqueuePglite(), ensureDbReady(), g, getMigrationsDir() (+5 more)

### Community 11 - "emailAdapter.ts"
Cohesion: 0.10
Nodes (18): GoalItem, GoalsListPage(), handleCreate(), loadGoals(), FREQUENCIES, GoalOption, InstallmentRow, ReceivableAccountRow (+10 more)

### Community 12 - "otp/route.ts"
Cohesion: 0.16
Nodes (22): buildWaveRibbon(), HERO_CLIFF_LAYOUT, LAGOON_BOULDERS, MASTER_THEATRE_STATE, MasterCameraFlight(), MasterWorld3DCanvas(), MasterWorld3DFallback(), UnifiedEnvironmentWorld() (+14 more)

### Community 13 - "auth/register/route.ts"
Cohesion: 0.14
Nodes (24): ADR-0008, AffordabilityInput, AffordabilityResult, CALCULATION_POLICY_VERSION, CashflowFrequency, CatchUpPlan, computeDynamicSavingRateBps(), DynamicSavingRateResult (+16 more)

### Community 14 - "app/dashboard/page.tsx"
Cohesion: 0.13
Nodes (17): ProtectedCommitmentsPage(), handleCreateBillInstruction(), handlePreviewUnlock(), handleSubmitWithdrawal(), ProgressiveOnboardingPage(), goToStep(), handleAddEmergencyPocket(), handleAddExpense() (+9 more)

### Community 15 - "ChatbotContextProvider.tsx"
Cohesion: 0.16
Nodes (20): DeleteAdminAccountSchema, GET(), PATCH(), UpdateAdminProfileSchema, GET(), GET(), GovernanceActionSchema, POST() (+12 more)

### Community 16 - "ref_react"
Cohesion: 0.13
Nodes (18): addDaysIso(), CategorySummary, CustomerDashboardPage(), applyVoicePhrase(), handleQuickDailySave(), handleSaveRealFinancialSetup(), startBrowserVoiceCapture(), DashboardState (+10 more)

### Community 17 - "ensureDbReady"
Cohesion: 0.11
Nodes (12): AdminGatewayPage(), handleAdminPhotoFile(), compressUploadedImage(), GOV_ID_META, GovIdType, LiveSeatStatus, PortalAmbientRibbonCanvas, PortalHeroHabitat3D (+4 more)

### Community 18 - "HeroMossCliffsCanvas.tsx"
Cohesion: 0.18
Nodes (17): OnboardingData, PROFESSION_CATEGORIES, STEP_META, INCOME_RANGES, PROFESSION_CATEGORIES, ProfileState, FEATURE_GROUPS, StickyEditorialNavbar() (+9 more)

### Community 19 - "SupportedLocale"
Cohesion: 0.15
Nodes (12): metadata, RootLayout(), viewport, ChatbotContextProvider(), useChatbot(), ChatbotLauncher(), ChatbotPanel(), WELCOME_COPY (+4 more)

### Community 20 - "resolver.ts"
Cohesion: 0.11
Nodes (11): BillInstruction, CommitmentItem, PreviewResult, WithdrawalItem, NotificationRow, NotificationsPage(), CustomerSupportPage(), SupportTicketRow (+3 more)

### Community 21 - "chatbotService.ts"
Cohesion: 0.16
Nodes (14): addDaysIso(), compressImageToAvatarDataUrl(), CustomerRegisterPage(), handlePhotoUpload(), handleSubmit(), GovDocType, INCOME_RANGES, PortalAmbientRibbonCanvas (+6 more)

### Community 22 - "RiveStatePulseBadge"
Cohesion: 0.18
Nodes (15): DELETE(), LoginSchema, POST(), DELETE(), SendLoginOtpSchema, SendOtpSchema, SendPreauthOtpSchema, VerifyLoginOtpSchema (+7 more)

### Community 23 - "formatInrPaise"
Cohesion: 0.21
Nodes (15): GET(), LifecycleActionSchema, GET(), PlanningActionSchema, ADR-0009, projectSinkingFundTarget(), buildExactDailySchedule(), CalendarDayStatus (+7 more)

### Community 24 - "setu-aa/index.ts"
Cohesion: 0.15
Nodes (14): POST(), addBusinessDaysIst(), addBusinessDaysUtc(), ALLOWED_TRANSITIONS, calculateUnlockImpactPreview(), evaluateWithdrawalCompletionRate(), INDIAN_NATIONAL_HOLIDAYS_MM_DD, UnlockImpactPreviewInput (+6 more)

### Community 25 - "chatbot.config.ts"
Cohesion: 0.28
Nodes (10): buildRibbonMeshGeometry(), PortalAmbientRibbonCanvas(), SatinRibbonsCluster(), createSatinRibbonShaderMaterial(), createVolumetricSunbeamMaterial(), buildFlowingWaveGeo(), CHAPTER_PALETTES, CinemaCrystalVaultCore() (+2 more)

### Community 26 - "gemini/index.ts"
Cohesion: 0.20
Nodes (9): AdminPortalLayout(), BrandLogo(), BrandLogoProps, BrandLogoSize, BrandLogoVariant, SIZE_CLASSES, AdminPortalShell(), AdminSessionInfo (+1 more)

### Community 27 - "emailOtpService.ts"
Cohesion: 0.15
Nodes (5): AAConsentRequest, AAConsentSession, AAFinancialObservation, IAccountAggregatorProvider, SetuSandboxAdapter

### Community 28 - "GoalDetailPage"
Cohesion: 0.35
Nodes (10): AskSchema, POST(), GET(), GET(), GET(), dynamic, HomePage(), evaluateAffordability() (+2 more)

### Community 29 - "admin/dashboard/page.tsx"
Cohesion: 0.19
Nodes (10): AnalyticsAndWhatIfPage(), runWhatIf(), GoalMetricRow, PortalHeroHabitat3D, WhatIfResult, InsightsData, PlanningInsightsPanel(), generateUpiLink() (+2 more)

### Community 30 - "app/layout.tsx"
Cohesion: 0.33
Nodes (12): GoalDetailPage(), handleAddCategory(), handleAddParticipant(), handleArchiveCategory(), handleClearCalendarEntry(), handleGoalAction(), handleLogCalendar(), handleRemoveParticipant() (+4 more)

### Community 31 - "crypto.ts"
Cohesion: 0.20
Nodes (7): AdminAccountProfile, AdminDashboardPage(), AdminTab, GovernancePayload, OverviewPayload, PortalHeroHabitat3D, WithdrawalRow

### Community 32 - "analytics/page.tsx"
Cohesion: 0.25
Nodes (10): IncomeAndAffordabilityPage(), postIncome(), refresh(), revokeAAConsent(), runAAConsent(), CsvImportPanel(), handleFile(), importAll() (+2 more)

### Community 33 - "income/page.tsx"
Cohesion: 0.25
Nodes (5): AppPortalLayout(), CustomerPortalShell(), CustomerSessionInfo, PortalAmbientRibbonCanvas, PortalAmbientRibbonFallback()

### Community 34 - "HeroFloatingHeadline.tsx"
Cohesion: 0.25
Nodes (9): evaluatePortfolioAffordability(), priorityFill(), AllocationNode, AllocationValidationResult, AllocationValidationStatus, calculateAllocatedAmount(), RawCategoryRow, validateGoalAllocation() (+1 more)

### Community 35 - "ai/page.tsx"
Cohesion: 0.24
Nodes (9): advanceScheduleDateIso(), calculateOutstanding(), ReceivableBalanceInput, ReceivableBalanceResult, ReceivableFrequency, ReceivableStatus, ReminderRecipientType, enqueueOutboxEvent() (+1 more)

### Community 36 - "EmergencyFundPage"
Cohesion: 0.36
Nodes (9): POST(), WhatIfSchema, bigintSqrt(), calculateSafeIncomePaise(), checkGoalReality(), computeCatchUpPlan(), computeRecoveryOptions(), applyBasisPointsHalfEven() (+1 more)

### Community 37 - "[id]/page.tsx"
Cohesion: 0.20
Nodes (9): ArchiveExpenseSchema, ArchiveSourceSchema, CreateEntrySchema, CreateExpenseSchema, CreateSourceSchema, EditExpenseSchema, EditSourceSchema, EvaluateSchema (+1 more)

### Community 38 - "SettingsAndKycPage"
Cohesion: 0.33
Nodes (8): HeroMossCliffsCanvas, ArchitecturalSanctuaryScene(), buildCurvedStageGeo(), buildSilkHorizonWave(), HERO_THEATRE_STATE, HeroMossCliffsCanvas(), HeroMossCliffsFallback(), TheatreCameraRig()

### Community 39 - "privacy/page.tsx"
Cohesion: 0.32
Nodes (4): CustomerLoginPage(), DEMO_PERSONAS, PortalAmbientRibbonCanvas, PortalHeroHabitat3D

### Community 40 - "commitments/page.tsx"
Cohesion: 0.36
Nodes (6): RFC-6238, computeTotpCode(), decodeBase32(), encodeBase32(), generateTotpSecret(), verifyTotpCode()

### Community 41 - "notifications/page.tsx"
Cohesion: 0.52
Nodes (7): EmergencyFundPage(), addFundsToPocket(), archivePocket(), createPocket(), refresh(), saveEditPocket(), withdrawNow()

### Community 42 - "EcosystemNetworkDiagram.tsx"
Cohesion: 0.29
Nodes (6): CalendarDay, CalendarDayEntry, CalendarSummary, CategoryGuidanceRow, CategoryRow, GoalDetailPayload

### Community 43 - "upiLink.ts"
Cohesion: 0.29
Nodes (3): compressPhoto(), SettingsAndKycPage(), handlePhotoPick()

### Community 44 - "privacy/page.tsx"
Cohesion: 0.33
Nodes (3): ConsentRow, PrivacyAndDpdpPage(), RightsRequestRow

### Community 45 - "EcosystemNetworkDiagram.tsx"
Cohesion: 0.50
Nodes (3): EcosystemNode, EDGES, NODES

## Knowledge Gaps
- **6 isolated node(s):** `ADR-0004`, `ADR-0005`, `ADR-0008`, `ADR-0009`, `RFC-6238` (+1 more)
  These have ≤1 connection - possible missing edges. (Counts symbols only; 349 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **2 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `formatInrPaise()` connect `emailAdapter.ts` to `money.ts`, `CinematicHomepage.tsx`, `getCurrentEnvironmentMode`, `login/page.tsx`, `app/dashboard/page.tsx`, `ref_react`, `HeroMossCliffsCanvas.tsx`, `resolver.ts`, `admin/dashboard/page.tsx`, `app/layout.tsx`, `crypto.ts`, `analytics/page.tsx`, `notifications/page.tsx`, `EcosystemNetworkDiagram.tsx`?**
  _High betweenness centrality (0.043) - this node is a cross-community bridge._
- **What connects `ADR-0004`, `ADR-0005`, `ADR-0008` to the rest of the system?**
  _6 weakly-connected nodes found - possible missing edges._
- **Should `apiSuccess` be split into smaller, more focused modules?**
  _Cohesion score 0.06196291270918137 - nodes in this community are weakly interconnected._
- **Why does `apiSuccess()` connect `CinematicHomepage.tsx` to `apiSuccess`, `money.ts`, `register/page.tsx`, `PortalHeroHabitat3D.tsx`, `MasterWorld3DCanvas.tsx`, `ChatbotContextProvider.tsx`, `RiveStatePulseBadge`, `formatInrPaise`, `setu-aa/index.ts`, `GoalDetailPage`, `EmergencyFundPage`, `[id]/page.tsx`?**
  _High betweenness centrality (0.040) - this node is a cross-community bridge._
- **Should `money.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.06451612903225806 - nodes in this community are weakly interconnected._
- **Why does `SupportedLocale` connect `HeroMossCliffsCanvas.tsx` to `money.ts`, `SupportedLocale`, `chatbotService.ts`, `income/page.tsx`, `privacy/page.tsx`?**
  _High betweenness centrality (0.029) - this node is a cross-community bridge._
- **Should `CinematicHomepage.tsx` be split into smaller, more focused modules?**
  _Cohesion score 0.11202185792349727 - nodes in this community are weakly interconnected._