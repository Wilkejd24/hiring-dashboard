---
title: 'Competitive research: applicant tracking system features for a church HR dashboard'
type: 'competitive'
topic: 'Applicant tracking system features for a church HR dashboard'
decision: 'Scope v1 of an in-house applicant tracking dashboard (intake, stages, notes, best practices) and what to defer (onboarding, broader HR)'
source: 'native run'
status: complete
preset: 'standard'
validation: 'normal'
created: '2026-12-13'
updated: '2026-12-13'
claims_verified: 5
claims_unverified: 4
claims_disputed: 1
---

# Competitive research: applicant tracking system features for a church HR dashboard

**Decision this research serves:** what version 1 of an in-house applicant tracker for Christ Community Church should include (intake, stages, notes, best practices), and what to defer (onboarding, broader HR).

> This is not legal advice. Items marked **lawyer to confirm** need review by employment counsel for the church's state.

## Executive summary

**Build a small, opinionated v1 around the core most commercial applicant trackers share, then add three things the paid tools do badly for small teams: closing the loop with candidates, owning your data, and structured, fair evaluation.**

1. **The core is broadly shared.** Most of the products reviewed document job posting with a career page, application forms with screening questions, customizable pipeline stages, notes, scorecards, email templates triggered by stage, and source and funnel reports [1][2][4][6][9][11]. Vendor pages leave gaps, notably for BambooHR, so treat this as medium-low confidence. That is the v1 baseline. Texting and AI are usually paid add-ons [9]. Self-scheduling and e-signed offers are in the base tier at some vendors (Greenhouse, Breezy) and higher tiers at others (JazzHR, Recruitee) [4][9][10][11], which suggests they can wait.
2. **Small teams struggle with trust and follow-through, not missing features.** The harshest small-team reviews describe accounts locked mid-hire with no data export, candidate lists that won't load, and reports merged by hand in spreadsheets [14][15]. Candidates' top complaint is never hearing back: only 55% get an automatic thank-you, and 31% hear nothing one to two months or more after applying [13] (a single survey publisher; medium confidence).
3. **Structured, independent evaluation is the best-evidenced practice**, and it is cheap to build. Structured interviews have the highest mean validity of common selection methods (r ≈ .42) [22]. OPM's method fixes questions and rating scales before interviews and collects each rating independently before a consensus discussion [21]. Greenhouse ships the same idea as a setting [5].
4. **Church-specific rules shape the data model.** A religious employer may ask about faith and require agreement with its tenets for any role, but it is still bound on race, color, sex, national origin, age and disability [19][28]. Ministerial status depends on a role's actual duties, not its title [20]. Applicant records must be kept at least one year [16][17] (federally, once the church has 15 or more employees [18]).

**Biggest caveat:** no church-specific applicant tracker exists to compare against [12], and community forums (Reddit, Capterra full reviews) blocked automated access, so the small-church user voice is thin. Your own hiring workflow is the most important input to the PRD.

**Build vs. buy context:** the cheapest credible commercial option for an organization your size is about $1,000–$3,000 a year: BambooHR at $250/month for 25 or fewer employees (5 open jobs), Breezy at $157/month, JazzHR at $1,000/year [8][9][10].

## 1. Features: what the products actually ship

Eight products were reviewed: BambooHR, Paycom, Greenhouse, Lever, Workable, JazzHR, Breezy HR and Tellent Recruitee. Most claims come from undated vendor pages accessed on 2026-12-13, so confidence is medium unless a help-center document corroborates them.

| Capability | Where it appears | v1 relevance |
|---|---|---|
| Job posting to boards and a branded career page | Most products; Paycom posts to Indeed, LinkedIn and Glassdoor automatically [2]; Workable to 200+ boards [6] | Career page and form **yes**; multi-board syndication **later** |
| Application form with custom and knockout questions | Paycom, Greenhouse, JazzHR, Breezy, Recruitee [2][4][9][10][11] | **Yes**, with role-specific church fields |
| Resume parsing to pre-fill the profile | Paycom [2] (rarely documented elsewhere) | Later |
| Customizable pipeline stages | Lever, Workable, JazzHR, Breezy, Recruitee [7][9][10][11] | **Yes** |
| Reject as an *action*, not a stage | Workable advises against a "Disqualified" stage: disqualify keeps the stage the candidate reached and moves them to a separate tab [7]; Paycom uses decline reasons [2] | **Yes**, a cheap pattern that keeps funnel reports honest |
| Notes and @mentions | Greenhouse emails mentioned users, respecting permissions [5]; Lever likewise | **Yes** |
| Scorecards and interview kits | Paycom, Greenhouse, Lever, Workable, JazzHR (Plus), Breezy (Growth), Recruitee (Advance) | **Yes** |
| Blind scorecards until you submit your own | Greenhouse [5] | **Yes** |
| Stage-triggered email templates, rejection emails | BambooHR, Paycom, Greenhouse, JazzHR, Breezy, Recruitee [1][2][4][9][11] | **Yes** |
| Candidate self-scheduling | BambooHR (via Cronofy) [1], Greenhouse, Workable, Breezy, Recruitee (Advance) | Later |
| Offer letters with e-signature | BambooHR [1], Paycom [2], Workable [6]; a mid-tier upgrade at Breezy, JazzHR and Recruitee | Later |
| Texting | Paycom (two-way) [2]; paid add-on at Breezy [9]; reportedly an add-on at Workable and Recruitee (unverified) | Defer |
| Source and funnel reports | Most products [1][2][6][9] | **Yes** (simple counts) |
| EEO/OFCCP reports | Paycom, Greenhouse, Workable, Breezy [2][4][6][9] | Not needed below 100 employees [30] |
| Background-check integration | BambooHR (Checkr) [1], Paycom [2] | Track status in v1; integrate later |
| Onboarding | Built into BambooHR [25], Paycom [3] and Workable [6]; a paid add-on at Lever, Breezy ($42/month) and Recruitee [9][11][26]; integration only at JazzHR [10] | **Phase 2**, a natural expansion |

**Onboarding (for later):** BambooHR and Paycom both turn the hired applicant into an employee record automatically, and pre-fill new-hire data from the application. They send a pre-start packet of tasks and e-signed forms (I-9, W-4, direct deposit), plus checklists with reminders, by role or position [2][3][25]. That hand-off is the design target if onboarding is added.

**Church-specific tools:** none were found. Breezy has a "Church Hiring Software" page and church customers such as Elevation Church and Transformation Church, but no church-specific features or nonprofit discount [12]. Church-management suites mention staff HR but showed no real applicant module (low confidence; pages not fetched).

## 2. What users say

- **Data ownership and reliability come first.** In Breezy's 2025–26 one-star Trustpilot reviews, accounts were locked or terminated mid-hire with no export ("We didn't have a chance to export any of our data and were in the middle of a hiring process"). Other reviews say candidate lists fail to load about 20% of the time, and an older (2023) review says resumes failed to render [14] (medium confidence; a small, self-selected sample).
- **Reports become spreadsheet work.** JazzHR users generate several reports and merge them by hand [15] (medium confidence). BambooHR reviewers call its reporting basic and its search weak (low confidence; Capterra and TrustRadius search snippets).
- **Duplicates:** one person applying to several jobs creates several records (Breezy; low confidence).
- **Cost against occasional hiring:** JazzHR "may not be as helpful for the small firm who only does occasional hiring", and Workable is "expensive… for limited hiring needs". A small nonprofit called JazzHR expensive but worth it (low confidence; snippets).
- **Expected minimum:** a reviewer rejected Gusto's applicant tracker for lacking custom application questions, pipeline stages and automated emails (low confidence).
- **Candidate side (2025 CandE Benchmark) [13]:** no response is the top negative theme; 55% received an automatic thank-you; 31% heard nothing one to two months or more after applying; 56% got no feedback after rejection; 33% of rejections came from "do-not-reply" addresses; 62% said the application took 15 minutes or less. All of these are **unverified**: no second publisher reports them, though the figures come from the survey's own publisher.
- **Church voice:** churches visibly take applications through Google Forms, Jotform and Tally, with testimony and ministry-fit questions. Church hiring guidance recommends committee review rather than a single decision maker (low confidence; vendor and agency blogs).

## 3. Best practices and compliance

**Structured hiring.** Structured interviews have the highest mean validity of the methods compared (r = .42 vs .31 for cognitive ability), but their spread is wide [22], so how they are run matters. OPM's method [21]:

- Ask every candidate the same questions in the same order, rated on the same scale with benchmark answers. Derive both from the job's competencies and fix them *before* interviews begin.
- Each panelist rates independently, then the panel discusses and records a consensus rating. Any individual change is initialed.
- Keep notes of observable behavior, and sign and date each rating.
- Keep the interview date, interviewers, questions, scores and notes.

**Record keeping.**

- Keep applications, resumes and other hiring records for **one year** from the later of the record's creation or the personnel action [16][17].
- After a charge or lawsuit, keep relevant records **until final disposition** [16].
- Title VII applies to employers with **15 or more** employees and the ADEA to **20 or more** [18][29]. Below those numbers, state law may still apply (**lawyer to confirm**).
- A claimed 90-day rule for temporary positions could not be confirmed and was dropped [17].

**Religious employer.**

- Under Title VII §702, a religious organization may prefer people who share its religion and act on conduct or beliefs that conflict with its tenets [19]. ADA §12113(d) also allows requiring conformity to religious tenets [28].
- It remains bound by the bans on race, color, sex and national origin discrimination, and by the ADEA, ADA and GINA [19].
- The ministerial exception covers employees with "vital religious duties". *Our Lady of Guadalupe* (2020) holds that "what matters, at bottom, is what an employee does", not the title [20].
- How *Bostock* applies to churches was not researched (**lawyer to confirm**).

**EEO self-identification.** EEO-1 reporting applies only at **100 or more** employees [30]. Collecting applicant demographics is optional. If collected, the usual practice is voluntary and stored apart from reviewers (unverified practice, not law).

**Background checks (FCRA) [23].**

- Give a written disclosure in a stand-alone document, separate from the application, and get written authorization.
- Before rejecting someone because of the report, send a pre-adverse action notice with a copy of the report and the *Summary of Rights*, then an adverse action notice.
- Dispose of reports securely.

**Child safety.** Church and insurer guidance commonly calls for an application, a criminal background check, at least two references, an interview and abuse-prevention training for anyone working with minors. An application form alone "does not significantly reduce" negligent-selection risk [27] (medium confidence; search summaries).

**State laws vary quickly.** About 17–18 states plus DC now have pay-transparency rules [31]. Virginia (effective July 1, 2026) requires pay ranges in all postings and bans salary-history questions, with no headcount threshold [24]. Whether religious employers are exempt is **lawyer to confirm**.

## 4. Pricing

| Product | Small-org price (2026-12-13) |
|---|---|
| BambooHR | $250 / $425 / $650 per month flat for 25 or fewer employees; ATS caps open jobs at 5 / 25 / 50 [8] |
| Breezy HR | $157 per month (annual) to $439, unlimited users; onboarding +$42/month [9] |
| Workable | $299 / $599 / $719 per month, recruiting and HR bundled [6] |
| JazzHR | $1,000 / $3,480 / $5,508 per year [10] |
| Paycom, Greenhouse, Lever, Recruitee | Quote only [2][4][26][11] |

All pricing comes from vendor pages and is unverified by independent sources. Vendor pages carry no dates.

## Cross-dimension insights

- **What paid tools leave out is what a small church needs most.** Paid tools put scheduling, e-sign, texting and AI on higher tiers (§1). The pain small users report is about trust, reliability, follow-up and reporting (§2). An in-house tool wins by doing the basics dependably, not by matching features.
- **Compliance and best practice point to the same data model.** OPM's documentation list (§3) and the one-year retention rule (§3) both call for structured, timestamped and attributable records of questions, ratings and decisions. Build that once and it serves fair hiring, legal defensibility and good reporting.
- **Being a church changes the fields, not the workflow.** Faith and ministry-fit questions, a per-role "ministerial" flag with documented duties, and child-safety gates are extra fields and checks. The pipeline itself is the standard one.

## Contrary evidence

No red-team pass was run (`red_team = off`). The strongest counterpoint in the evidence: for occasional hiring, a commercial tool at about $1,000–$3,000 a year [8][9][10] may cost less than building and maintaining your own. Reviewers also suggest free tools are enough under about 50 hires a year (low confidence). The case for building rests on control of the data, church-specific fields and the planned expansion into broader HR. Weigh it honestly in the product brief.

## Recommendations (feeding the PRD)

**v1 must-haves**

1. **Jobs and a public application form.** Create a job with a description and, where required, a pay range. Build a per-role application form with custom and knockout questions, including church fields (testimony, statement-of-faith agreement, membership). Accept resume uploads (PDF and DOCX). Keep the form short, around 15 minutes. *Basis: medium (§1, §2).*
2. **Applicant pipeline.** Customizable stages per job, with board and list views. Reject or withdraw is an action with a reason chosen from a fixed list of job-related reasons, so the candidate keeps the stage they reached. Deduplicate applicants by email across jobs. *Basis: medium (§1, §2).*
3. **Notes, @mentions and activity history** for each applicant, with quiet notifications by default. *Basis: medium.*
4. **Structured evaluation.** Each job gets a scorecard of competencies, fixed questions and a rating scale with benchmarks, locked once interviews start. Each interviewer submits independent ratings, with others' ratings hidden until they do. The panel then records a consensus rating, and every rating is attributed and timestamped. *Basis: high (§3 [21][22], §1 [5]).*
5. **Closing the loop with candidates.** Send an automatic acknowledgment on submit. Offer editable templates for stage changes and rejections, sent from a real reply-to address. Flag applicants with no contact for N days. *Basis: medium; the survey stats are single-publisher [13].*
6. **Data ownership.** One-click CSV export of applicants with resumes and notes. *Basis: medium (§2 [14]).*
7. **Retention.** Keep each applicant's records at least one year after the later of creation or decision, with a configurable longer period, automatic purge or anonymize afterward, and a legal-hold flag. *Basis: high (§3 [16][17]); lawyer to confirm thresholds and state law.*
8. **Simple dashboard.** Counts by job and stage, where applicants came from, time in stage, and an overdue-contact list. *Basis: medium.*

**v1 should-haves**

- A per-role "ministerial" flag with a description of religious duties, and a "works with minors" flag that requires a background check, two references and training before an offer is marked complete. *Basis: medium; lawyer to confirm.*
- Background-check **status tracking** (disclosure signed → report received → pre-adverse notice → final decision). Store statuses, not reports. *Basis: high on FCRA steps [23].*
- Roles and permissions: admin, hiring manager and interviewer.

**Later (phase 2+):** interview self-scheduling with calendar sync, offer letters with e-sign, job-board syndication, resume parsing, voluntary EEO self-ID stored separately, and **onboarding** (convert hire to employee, pre-start packet, I-9 and W-4 collection, checklists) modeled on BambooHR and Paycom [3][25]. Texting and AI come last.

## Open questions

- **Your workflow:** who reviews (just you, or a committee)? How many hires a year? Which roles are ministerial or work with minors? These answers matter more than anything in this research. *Ask John (the PM) in the PRD session.*
- How many employees the church has (the 15 and 20 thresholds), and its state (pay transparency and ban-the-box rules). *A lawyer, or you.*
- How *Bostock* and later cases apply to the church's non-ministerial roles. *Employment counsel.*
- Small-church and Reddit user voice was blocked. *Ask peer churches, or check the CRCNA "Are any churches using HR system?" thread by hand.*
- Whether the church will use the 1627.3 temporary-position provision (unconfirmed; the one-year rule is assumed throughout).

## Sources

| # | Supports | Publisher | Pub date | Accessed | Confidence |
|---|---|---|---|---|---|
| [1] | BambooHR ATS features, onboarding hand-off | [BambooHR](https://www.bamboohr.com/platform/applicant-tracking-system/) | undated | 2026-12-13 | medium |
| [2] | Paycom ATS features; quote-only pricing | [Paycom](https://www.paycom.com/software/applicant-tracking/) | undated | 2026-12-13 | medium |
| [3] | Paycom onboarding module | [Paycom](https://www.paycom.com/software/onboarding/) | undated | 2026-12-13 | medium |
| [4] | Greenhouse tiers and features; quote-only | [Greenhouse](https://www.greenhouse.com/pricing) | undated | 2026-12-13 | medium |
| [5] | @mentions; blind scorecards until you submit your own | [Greenhouse Support](https://support.greenhouse.io/hc/en-us/articles/360013153651--mentions) | 2026-11-30 | 2026-12-13 | high |
| [6] | Workable plans, features, onboarding, price | [Workable](https://www.workable.com/pricing) | undated | 2026-12-13 | medium |
| [7] | Disqualify action instead of a disqualified stage | [Workable Help](https://help.workable.com/hc/en-us/articles/115011967408) | undated | 2026-12-13 | medium |
| [8] | BambooHR small-org pricing and job caps | [BambooHR](https://www.bamboohr.com/pricing/) | undated | 2026-12-13 | medium |
| [9] | Breezy pricing, tiers, onboarding add-on | [Breezy HR](https://breezy.hr/pricing) | undated | 2026-12-13 | medium |
| [10] | JazzHR pricing and tiers; no built-in onboarding | [JazzHR](https://www.jazzhr.com/pricing/) | undated | 2026-12-13 | medium |
| [11] | Recruitee tiers; onboarding add-on | [Tellent Recruitee](https://recruitee.com/pricing) | undated | 2026-12-13 | medium |
| [12] | Church page with no church-specific features | [Breezy HR](https://marketing.breezy.hr/m/churches) | undated | 2026-12-13 | high |
| [13] | Candidate no-response and rejection statistics | [Survale (CandE 2025)](https://survale.com/2025-candidate-experience-cande-benchmark-research-key-statistics/) | 2026-07-21 | 2026-12-13 | medium (unverified) |
| [14] | Breezy lockouts, reliability complaints | [Trustpilot](https://www.trustpilot.com/review/breezy.hr) | 2025-03 to 2026-09 | 2026-12-13 | medium |
| [15] | JazzHR reporting complaints | [G2](https://www.g2.com/products/jazz-co/reviews?page=4) | undated | 2026-12-13 | medium |
| [16] | One-year retention; preserve through final disposition | [Cornell LII, 29 CFR 1602.14](https://www.law.cornell.edu/cfr/text/29/1602.14) | current | 2026-12-13 | high |
| [17] | ADEA one-year retention for applications | [GPO, 29 CFR 1627.3](https://www.govinfo.gov/content/pkg/CFR-2024-title29-vol4/xml/CFR-2024-title29-vol4-sec1627-3.xml) | 2024 | 2026-12-13 | high |
| [18] | Title VII applies at 15+ employees | [Cornell LII, 42 USC 2000e](https://www.law.cornell.edu/uscode/text/42/2000e) | current | 2026-12-13 | high |
| [19] | §702 religious exemption and its limits; ministerial exception | [EEOC Compliance Manual §12](https://www.eeoc.gov/laws/guidance/section-12-religious-discrimination) | 2021-01-15 | 2026-12-13 | high |
| [20] | Ministerial status depends on duties, not title | [Cornell LII, Our Lady of Guadalupe v. Morrissey-Berru](https://www.law.cornell.edu/supremecourt/text/19-267) | 2020-07-08 | 2026-12-13 | high |
| [21] | Structured interview method; independent then consensus ratings | [US OPM](https://www.opm.gov/policy-data-oversight/assessment-and-selection/structured-interviews/guide.pdf) | 2008-09 | 2026-12-13 | high |
| [22] | Structured interview validity r = .42 | [SIOP TIP (Sackett et al. 2022)](https://www.siop.org/tip-article/is-cognitive-ability-the-best-predictor-of-job-performance) | undated | 2026-12-13 | high |
| [23] | FCRA disclosure, adverse action, disposal | [FTC](https://www.ftc.gov/business-guidance/resources/using-consumer-reports-what-employers-need-know) | 2016-10 | 2026-12-13 | high |
| [24] | State pay transparency growth; Virginia 2026 | [Foley & Lardner](https://www.foley.com/insights/publications/2026/05/trends-of-pay-transparency-laws-and-salary-history-bans-continue-to-grow-new-laws-enacted-in-virginia-maine-and-delaware/) | 2026-05 | 2026-12-13 | medium |
| [25] | BambooHR onboarding module | [BambooHR](https://www.bamboohr.com/platform/onboarding/) | undated | 2026-12-13 | medium |
| [26] | Lever quote-only; onboarding add-on | [Lever](https://www.lever.co/pricing/) | undated | 2026-12-13 | high |
| [27] | Church screening practices for work with minors | [Church Law & Tax](https://www.churchlawandtax.com/library/pastor-church-law/chapter-10-church-legal-liability/negligent-selection-of-church-workerssexual-misconduct/risk-management/) | undated | 2026-12-13 | medium |
| [28] | ADA religious-entity provision | [Cornell LII, 42 USC 12113](https://www.law.cornell.edu/uscode/text/42/12113) | current | 2026-12-13 | high |
| [29] | ADEA applies at 20+ employees | [Cornell LII, 29 USC 630](https://www.law.cornell.edu/uscode/text/29/630) | current | 2026-12-13 | high |
| [30] | EEO-1 applies at 100+ employees | [EEOC](https://www.eeoc.gov/data/eeo-data-collections) | undated | 2026-12-13 | high |
| [31] | 17+ states plus DC with pay-transparency laws | [Paychex](https://www.paychex.com/articles/compliance/pay-transparency-laws-by-state) | ~2026-08 | 2026-12-13 | medium |

## Staleness map

| Claim | Class | Window | Re-check by |
|---|---|---|---|
| State pay-transparency laws [24] | state regulatory | 6 months | **2026-11-01 (already due; re-check the church's state before posting jobs)** |
| Greenhouse blind scorecards [5] | feature | 3 months | 2027-02-01 |
| Feature baseline and tiers [1][4][9][11] | feature | 3 months | 2027-03-01 |
| Vendor pricing [6][8][9][10] | pricing | 3 months | 2027-03-01 |
| CandE 2025 candidate statistics [13] | survey | 12 months | 2027-07-01 (or when CandE 2026 is published) |
| Small-team sentiment [14][15] | sentiment | 12 months | 2027-09-01 |
| Federal retention and thresholds [16][17][18][29] | federal regulatory | 12 months | 2027-12-01 |

Earliest re-check: **state pay-transparency laws, already due**. Run a *Refresh* on this folder to update.
