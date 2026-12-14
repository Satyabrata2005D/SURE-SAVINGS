# SURE SAVINGS — Design System Specification

## 1. Visual Hierarchy & Spacing
- **Canvas**: `#f7f7f5` editorial off-white background across marketing, onboarding, Customer Portal, and `#f4f5f5` high-density slate studio for Admin Portal.
- **Cards**: Radius `24px` (`rounded-[24px]`) for primary sections, `16px` (`rounded-2xl`) for metric tiles, `9999px` (`rounded-full`) for pills and primary controls.
- **Typography**: Multi-script font stack (`Plus Jakarta Sans` + `Noto Sans Bengali` + `Noto Sans Devanagari` + `JetBrains Mono`) defined in [tokens.css](../src/styles/tokens.css), with `.tabular-nums` applied globally to monetary values and installment balances.

## 2. Reusable UI Primitives
- [CorePrimitives.tsx](../src/components/design-system/CorePrimitives.tsx):
  - `SixBalanceTaxonomyGrid`: Enforces strict text + visual provenance separation of all 6 balance fields (`planned_allocation`, `self_reported_savings`, `pending_deposit`, `verified_deposited_balance`, `available_emergency_balance`, `locked_commitment_balance`).
  - `ConfirmModalDialog`: Accessible native HTML `<dialog>` modal with `::backdrop` blur and `overscroll-behavior: contain` (per Modern Web Guidance).
- [RiveStatePulseBadge.tsx](../src/components/motion/RiveStatePulseBadge.tsx): State pill encoding textual meaning + subtle olive/stone/slate indicator dot.
- **Responsive Data Tables**: `.ss-table-wrapper.ss-responsive-table` in [globals.css](../src/app/globals.css) uses CSS `@container (width < 680px)` to automatically transform desktop multi-column tables (`receivables`, `reports`, `audit`) into compact accessible mobile cards using `data-label`.
