---
name: Fleet Ops Precision
colors:
  surface: '#f7f9fb'
  surface-dim: '#d8dadc'
  surface-bright: '#f7f9fb'
  surface-container-lowest: '#ffffff'
  surface-container-low: '#f2f4f6'
  surface-container: '#eceef0'
  surface-container-high: '#e6e8ea'
  surface-container-highest: '#e0e3e5'
  on-surface: '#191c1e'
  on-surface-variant: '#434655'
  inverse-surface: '#2d3133'
  inverse-on-surface: '#eff1f3'
  outline: '#747686'
  outline-variant: '#c4c5d7'
  surface-tint: '#2151da'
  primary: '#0037b0'
  on-primary: '#ffffff'
  primary-container: '#1d4ed8'
  on-primary-container: '#cad3ff'
  inverse-primary: '#b7c4ff'
  secondary: '#565e74'
  on-secondary: '#ffffff'
  secondary-container: '#dae2fd'
  on-secondary-container: '#5c647a'
  tertiary: '#004e47'
  on-tertiary: '#ffffff'
  tertiary-container: '#00685f'
  on-tertiary-container: '#7be7d9'
  error: '#ba1a1a'
  on-error: '#ffffff'
  error-container: '#ffdad6'
  on-error-container: '#93000a'
  primary-fixed: '#dce1ff'
  primary-fixed-dim: '#b7c4ff'
  on-primary-fixed: '#001551'
  on-primary-fixed-variant: '#0039b5'
  secondary-fixed: '#dae2fd'
  secondary-fixed-dim: '#bec6e0'
  on-secondary-fixed: '#131b2e'
  on-secondary-fixed-variant: '#3f465c'
  tertiary-fixed: '#89f5e7'
  tertiary-fixed-dim: '#6bd8cb'
  on-tertiary-fixed: '#00201d'
  on-tertiary-fixed-variant: '#005049'
  background: '#f7f9fb'
  on-background: '#191c1e'
  surface-variant: '#e0e3e5'
  surface-card: '#FFFFFF'
  border-subtle: '#E2E8F0'
  border-medium: '#CBD5E1'
  text-primary: '#0F172A'
  text-muted: '#64748B'
  status-warning: '#F59E0B'
  status-danger: '#EF4444'
  status-success: '#10B981'
  status-info: '#0284C7'
typography:
  headline-xl:
    fontFamily: Plus Jakarta Sans
    fontSize: 32px
    fontWeight: '700'
    lineHeight: 40px
    letterSpacing: -0.02em
  headline-xl-mobile:
    fontFamily: Plus Jakarta Sans
    fontSize: 26px
    fontWeight: '700'
    lineHeight: 34px
    letterSpacing: -0.01em
  headline-lg:
    fontFamily: Plus Jakarta Sans
    fontSize: 24px
    fontWeight: '700'
    lineHeight: 32px
    letterSpacing: -0.01em
  headline-md:
    fontFamily: Plus Jakarta Sans
    fontSize: 20px
    fontWeight: '600'
    lineHeight: 28px
  headline-sm:
    fontFamily: Plus Jakarta Sans
    fontSize: 16px
    fontWeight: '600'
    lineHeight: 24px
  body-lg:
    fontFamily: DM Sans
    fontSize: 16px
    fontWeight: '400'
    lineHeight: 26px
  body-md:
    fontFamily: DM Sans
    fontSize: 14px
    fontWeight: '400'
    lineHeight: 22px
  body-sm:
    fontFamily: DM Sans
    fontSize: 13px
    fontWeight: '400'
    lineHeight: 18px
  label-lg:
    fontFamily: DM Sans
    fontSize: 14px
    fontWeight: '600'
    lineHeight: 20px
  label-md:
    fontFamily: DM Sans
    fontSize: 12px
    fontWeight: '500'
    lineHeight: 16px
    letterSpacing: 0.01em
  label-sm:
    fontFamily: DM Sans
    fontSize: 11px
    fontWeight: '600'
    lineHeight: 14px
    letterSpacing: 0.03em
  caption:
    fontFamily: DM Sans
    fontSize: 12px
    fontWeight: '400'
    lineHeight: 16px
rounded:
  sm: 0.25rem
  DEFAULT: 0.5rem
  md: 0.75rem
  lg: 1rem
  xl: 1.5rem
  full: 9999px
spacing:
  gutter: 1.5rem
  gutter-mobile: 1rem
  margin: 2rem
  margin-mobile: 1rem
  space-xs: 0.25rem
  space-sm: 0.5rem
  space-md: 1rem
  space-lg: 1.5rem
  space-xl: 2.5rem
---

## Brand & Style

This design system delivers a robust, modern, and operationally rigorous visual language tailored for mission-critical enterprise fleet management and vehicle maintenance. Built for field mechanics, maintenance supervisors, logistics dispatchers, and fleet directors, the interface commands absolute trust, high legibility in harsh field/workshop lighting, and high-velocity task execution.

The aesthetic fuses **Corporate/Modern** precision with functional **Industrial UI** discipline. Key visual tenets include:
- **Operational Clarity:** High-contrast neutral surfaces, unambiguous informational density, and high-visibility status indicators for fleet availability (e.g., coolant checks, engine oil overhauls, preventive inspections).
- **Engineering Sturdiness:** Crisp, geometric sans-serif typography paired with grounded, structural container cards that project technical authority.
- **Micro-tactile Feedback:** Subtle, tinted depth tokens and distinct focus states built for dirty workshop environments, desktop dispatch consoles, and ruggedized field tablets.

## Colors

The palette balances authoritative deep navy and vibrant cobalt with industrial status indicators:
- **Primary (`#1D4ED8`):** Electric Cobalt drives primary actions, active navigational states, and focus triggers.
- **Secondary (`#0F172A`):** Deep Slate Navy grounds the header bars, structural badges, vehicle icons, and high-emphasis typography.
- **Tertiary (`#0D9488`):** Technical Teal represents scheduled services, diagnostic confirmations, and preventative maintenance milestones.
- **Neutral Canvas (`#F8FAFC` & `#FFFFFF`):** High-luminance backgrounds paired with `#E2E8F0` structural borders ensure high readability across mobile and desktop displays without eye fatigue.
- **Semantic Badges:** Strict chromatic definitions:
  - Amber (`#F59E0B`): Approaching maintenance deadline / inspection due soon.
  - Red (`#EF4444`): Grounded vehicle / critical oil or coolant alert.
  - Emerald (`#10B981`): Service completed / operational readiness.

## Typography

The typographic hierarchy combines **Plus Jakarta Sans** for structural punch and institutional clarity with **DM Sans** for utilitarian legibility across dense data tables, service checklists, and operational cards.

Rules for implementation:
- **Headlines:** Use Plus Jakarta Sans (Bold/SemiBold) with negative letter-spacing for vehicle titles, fleet registration numbers, and section headers to convey engineering authority.
- **Fleet Number Plates & Technical IDs:** Render chassis numbers, VINs, and plate codes using medium or semibold `label-md` or `label-lg` with tabular figures enabled (`font-variant-numeric: tabular-nums`).
- **Body & Instructional Copy:** Set body text in DM Sans Regular with consistent 1.5–1.6x line-height to guarantee effortless reading under high glare or on handheld tablets.

## Layout & Spacing

The design system relies on an adaptable fluid grid:
- **Desktop (1024px+):** 12-column layout with 24px (`1.5rem`) gutters and a max-width container capped at 1280px or 1440px for complex fleet diagnostic dashboards.
- **Tablet (768px - 1023px):** 8-column layout with 20px gutters, suitable for workshop floor terminals.
- **Mobile (< 768px):** 4-column layout with 16px (`1rem`) gutters and 16px margins to maximize screen real-estate for single-column card flows.

Spacing rhythm is derived from a strict 4px/8px modular scale:
- `space-xs` (4px): Internal element gaps (badge icons to text, table cell micro-spacers).
- `space-sm` (8px): Icon-to-label separation, compact button padding, pill margins.
- `space-md` (16px): Standard form element gap, card internal padding on mobile, list row spacing.
- `space-lg` (24px): Standard desktop card padding, section gap within containers.
- `space-xl` (40px): Major section separators and hero banner offsets.

## Elevation & Depth

Visual hierarchy uses a refined hybrid of **low-contrast outlines** and **ambient layered shadows**, avoiding heavy skeuomorphism while maintaining clear tactile affordance:

- **Flat/Base Level (`0`):** `#F8FAFC` foundation.
- **Level 1 (Cards, Modules, Table Containers):** Surface `#FFFFFF`, bounded by a crisp 1px border (`#E2E8F0`) and an ambient, low-opacity drop shadow: `0 1px 3px 0 rgba(15, 23, 42, 0.05), 0 1px 2px -1px rgba(15, 23, 42, 0.03)`.
- **Level 2 (Hovered Cards, Dropdowns, Action Triggers):** Subtle elevation with `0 4px 6px -1px rgba(15, 23, 42, 0.07), 0 2px 4px -2px rgba(15, 23, 42, 0.04)` and slight border darkening to `#CBD5E1`.
- **Level 3 (Modals, Overlays, Urgent Service Alerts):** Deep focal shadow: `0 20px 25px -5px rgba(15, 23, 42, 0.1), 0 8px 10px -6px rgba(15, 23, 42, 0.05)` accompanied by a backdrop scrim (`rgba(15, 23, 42, 0.4)` with 4px blur).

## Shapes

The design system adopts a balanced **Rounded (`2`)** shape vocabulary:
- **Base UI Elements (Buttons, Inputs, Badges):** 8px (`0.5rem`) radius, delivering contemporary ergonomics without compromising technical rigidity.
- **Cards & Data Panels:** 16px (`1rem`) radius (`rounded-lg`), creating distinct module boundaries that soften dense industrial layouts.
- **Service Status Chips & Pills:** Full pill-shaped radius (`9999px`) for instantaneous status recognition (e.g., "Active", "Pending Servis", "Grounded").
- **App/Vehicle Icon Containers:** 12px (`0.75rem`) squircle radius for prominent badges and module headers.

## Components

### Buttons
- **Primary:** Background `#1D4ED8`, text `#FFFFFF`, 8px radius. Height 48px on mobile/forms, 40px in desktop tables. Bold hover transition to `#1E40AF`.
- **Secondary / Technical:** White surface `#FFFFFF`, 1px solid `#CBD5E1` border, text `#0F172A`. Hover: `#F8FAFC` with `#0F172A` outline.
- **Destructive:** Background `#EF4444` with `#FFFFFF` text for vehicle retirement or cancellation of active work orders.

### Cards & Maintenance Panels
- Built with a `#FFFFFF` fill, 16px border-radius, 1px solid `#E2E8F0` border, and Level 1 elevation.
- Includes an optional technical header: 12px padded status strip or vehicle badge row separating the truck identification from maintenance metrics.

### Status Chips & Badges
- **Warning (Oil/Coolant due soon):** `#FEF3C7` background with `#92400E` text and a 6px solid amber dot.
- **Critical (Servis Terlambat):** `#FEE2E2` background with `#991B1B` text.
- **Normal / Ready:** `#D1FAE5` background with `#065F46` text.
- Padding: `4px 10px`, font size: `label-sm` (11px, bold, uppercase tracking).

### Input Fields & Controls
- **Form Inputs:** 44px height, `#FFFFFF` background, 1px `#CBD5E1` border, 8px radius, placeholder in `#94A3B8`.
- **Focus State:** 2px ring in `#1D4ED8` with 0px offset and border transition to `#1D4ED8`.
- **Checkboxes & Radios:** Solid cobalt `#1D4ED8` selected fill with high-contrast white tick/dot.

### Specialized Fleet Components
- **Vehicle Stat Block:** Dual-metric cell featuring bold primary odometer/mileage counter above a caption label for next coolant replacement date.
- **Inspection Stepper / Checklist:** Strict vertical timeline displaying maintenance stages (Pemeriksaan Fisik -> Cek Coolant -> Penggantian Oli Mesin -> Final QC Sign-off) with color-coded nodes.