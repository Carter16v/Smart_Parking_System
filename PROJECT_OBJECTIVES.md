# Project Objectives

## Tech Stack

| Component | Technology |
|-----------|-------------|
| **Backend logic** (guidance, billing, payment) | **Python** |
| **Admin** (web + API for apps) | **TypeScript** — Node.js API server + React/Next admin web |
| **Mobile apps** (Motorist, Marshal) | **Dart** (Flutter) |

The Admin side serves as both the **web dashboard** for operators and the **single API** consumed by the Motorist and Marshal apps. See [ARCHITECTURE.md](./ARCHITECTURE.md) for details.

---

## Overview

This document defines the core objectives for a **Real-Time Parking Guidance and Micro-Billing System**. The project aims to improve the motorist experience through predictive availability guidance, accurate fractional-time billing, and integrated mobile applications for both motorists and enforcement marshals, backed by secure micro-payment processing.

---

## 1. Real-Time Guidance Simulation Module

**Objective:** To design and implement a Real-Time Guidance Simulation Module that utilises basic Machine Learning (ML) or predictive heuristics to suggest parking availability and trends to motorists.

**Scope:**
- Design and implement a simulation/guidance module that runs in (near) real time.
- Use basic ML models or rule-based predictive heuristics to estimate parking availability and short-term trends.
- Expose availability and trend suggestions to motorists (e.g. via APIs consumed by the Motorist App).
- Support simulation scenarios for testing and demonstration (e.g. different demand patterns, zones).

**Deliverables:**
- Guidance module (service/API) with availability and trend endpoints.
- Integration points for the Motorist App to consume guidance data.
- Documentation of the chosen approach (ML vs heuristics) and how suggestions are generated.

---

## 2. Micro-Billing System

**Objective:** To develop a Micro-Billing System capable of calculating parking fees accurately based on fractional time parked and sending notifications when paid time has elapsed or when non-payment was made.

**Scope:**
- Calculate parking fees using fractional time (e.g. per minute or sub-minute granularity) with clear, auditable rules.
- Track parking sessions (start, end, amount paid, amount due).
- Send notifications when:
  - Time paid for has elapsed (e.g. “Your paid time has expired”).
  - Non-payment or insufficient payment is detected (e.g. session started without payment, or payment failed).
- Support integration with the Payment Gateway Sandbox for charging and refunds.
- Provide APIs for the Motorist App (start/stop session, get balance) and Marshal App (verify session, check violations).

**Deliverables:**
- Micro-billing service with session management and fee calculation logic.
- Notification mechanism (e.g. push, in-app, or email) for elapsed time and non-payment.
- API documentation and integration contracts for Motorist and Marshal apps.

---

## 3. Linked Mobile Application Prototypes

**Objective:** To develop two linked Mobile Application Prototypes (Motorist App for guidance/payment and Marshal App for enforcement/violation checks) that integrate seamlessly with the Micro-Billing System and Guidance Module.

**Scope:**

| App | Role | Key Features |
|-----|------|--------------|
| **Motorist App** | Guidance & payment | View availability/trends from Guidance Module; start/stop parking sessions; pay via Micro-Billing and Payment Gateway; receive notifications (e.g. time elapsed, payment due). |
| **Marshal App** | Enforcement & violation checks | Verify active paid sessions (e.g. by plate/zone/session ID); record and report violations (e.g. non-payment, overstay); optionally view zone-level occupancy. |

- Both apps must integrate with the same Micro-Billing System and (where applicable) the Guidance Module.
- Prototypes should demonstrate end-to-end flows: motorist parks and pays → marshal can verify and flag violations.

**Deliverables:**
- Motorist App prototype (guidance + payment flows).
- Marshal App prototype (verification + violation flows).
- Integration documentation and test scenarios showing seamless linkage with billing and guidance.

---

## 4. Payment Gateway Sandbox Integration

**Objective:** To integrate the system with a Payment Gateway Sandbox to demonstrate seamless, secure, and accurate micro-payment processing and session handling.

**Scope:**
- Integrate with a chosen Payment Gateway Sandbox (e.g. Stripe, PayStack, or provider specified by the project).
- Support micro-payments (small amounts) and fractional-time billing (e.g. charge per minute or per session).
- Ensure flows are secure (e.g. no card data stored; use tokens or gateway-hosted forms where applicable).
- Demonstrate: authorisation, capture, refunds (if applicable), and clear session/transaction mapping to parking sessions in the Micro-Billing System.

**Deliverables:**
- Working integration with the Payment Gateway Sandbox (test/sandbox environment only).
- Documented flow: motorist pays → gateway → billing system updated → session valid.
- Brief security and accuracy notes (how micro-payments and sessions are kept consistent).

---

## Summary

| # | Objective | Outcome |
|---|-----------|--------|
| 1 | Real-Time Guidance Simulation Module | ML/heuristic-based availability and trend suggestions for motorists. |
| 2 | Micro-Billing System | Accurate fractional-time fees and notifications for elapsed/non-payment. |
| 3 | Motorist & Marshal App Prototypes | Two linked apps integrated with billing and guidance. |
| 4 | Payment Gateway Sandbox Integration | Secure, accurate micro-payment processing tied to parking sessions. |

---

*Document version: 1.0 — Project objectives and scope.*
