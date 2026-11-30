# YOUJIU UI 1.0 — Official Design System

Status: Approved design baseline. This document governs incremental visual integration in the existing `taizhou-youjiu-trading` Next.js application. It does not authorize a new website or a replacement of existing business workflows.

## Brand foundation
- Master brand: YOUJIU
- Brand line: YOUR JOURNEY. YOUR FUTURE.
- Visual direction: Deep Navy + Electric Lime + Futuristic Mobility
- Primary background: `#07111F`
- Elevated background: `#0B1726`
- Surface: `#101E30`
- Primary accent: `#A3E635`
- Secondary accent: `#48C9F5`
- Primary text: `#F4F7FB`
- Muted text: `#9AAABD`

## UI principles
1. Product-first layouts with large, high-quality product imagery.
2. Dark navy surfaces, restrained lime accents, cyan reserved for technology details.
3. Clear hierarchy, generous spacing and high-contrast typography.
4. Rounded pill primary actions; outlined secondary actions.
5. Responsive desktop, tablet and mobile behavior must remain usable and accessible.
6. Respect `prefers-reduced-motion`; animations must be purposeful, never required to understand content.
7. Never invent product specifications, certifications, factory statistics or performance claims.

## Scope
- Public website: Home, Products, Product Detail, YOUJIU Motor, OEM/ODM, About, Blog, FAQ, Contact.
- CRM-connected public-content authoring: product, Blog and FAQ website previews, approval and publication review.
- CRM application chrome may retain information-dense operational patterns; any public-facing preview inside CRM must match the published website rendering.

## Implementation rules
- Continue using the existing Next.js App Router, React, TypeScript, Tailwind, CMS and Supabase integrations.
- Do not create a second website or replace database/API workflows.
- Use CSS variables in `src/app/globals.css` as the source of truth and Tailwind `youjiu.*` aliases for component classes.
- Shared navigation, footer, cards, headings, form controls and public preview styles must consume the same tokens.
- Preserve routes, metadata, hreflang/localization, SEO schema, inquiry forms, CMS approval rules and CRM permissions.
- Each phase must pass TypeScript/build checks and route-level visual checks before production deployment.

## Phase rollout
- Phase 1: design tokens, brand logo asset, global header/footer and home-page alignment.
- Phase 2: product listing/detail and motor/OEM pages.
- Phase 3: Blog, FAQ and Contact/Company pages.
- Phase 4: CRM public-content preview parity, mobile review and regression checks.
