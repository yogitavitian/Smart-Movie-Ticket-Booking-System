# ReelTime — Smart Movie Ticket Booking System

An Object-Oriented Analysis and Design (OOAD) project modeling and implementing a multiplex ticket booking, food ordering, and simulated payment processing system.

- **Walkthrough Video:** [YouTube](https://youtu.be/CBHkeenssA?si=Rr80a08Y-KzWkGyF)
- **Project Documentation:** [OOAD_Documentation.pdf](docs/OOAD_Documentation.pdf)

---

## Overview

ReelTime addresses common multiplex bottlenecks—long ticket counter queues, seat availability conflicts, and interval snack rushes—by integrating online ticket booking, advance food ordering, and payment tracking into a standalone, role-based web application supporting **Customer**, **Admin**, and **Theatre Manager** workflows.

### System Modules

1. **Booking Module**
   - Movie browsing and search by title or genre.
   - Theatre (`ReelTime Vellore`, `Galaxy Multiplex`), date, and showtime selection.
   - Interactive seat map (`A1–D8`) with seat selection and availability checks within the browser-based application.
   - Electronic ticket and booking summary generation, along with customer cancellation requests and Admin review.

2. **Food Ordering Module**
   - Menu browsing across snacks, beverages, desserts, and combo meals (`Classic Popcorn`, `Nachos & Cheese`, `Movie Combo`, `Veg Burger`, `Cold Coffee`, `Brownie Bites`).
   - Item customization for size (`Regular`, `Medium`, `Large`) and add-ons (`Extra cheese`, `Extra sauce`).
   - Promo coupon validation (`MOVIE10` for a 10% discount), order modification or cancellation within a 10-minute window before preparation starts, and post-delivery food ratings and feedback.

3. **Payment and Refund Module**
   - Support for **UPI**, **Debit Card**, **Credit Card**, **Net Banking**, and **Digital Wallet** methods.
   - Simulated Payment Gateway supporting `Success`, `Pending`, and `Failure` outcomes, payment retries, receipt generation, and simulated refund processing (no real payment provider is connected).

---

## UML Modeling and Forward Engineering

System architecture and workflows were modeled in **StarUML** and forward-engineered into Java class skeletons (`uml-generated-java/`):

- **Behavioral Diagrams:** Use Case Diagrams and Specifications, Activity Diagrams, State Chart Diagrams
- **Structural and Interaction Diagrams:** Class Diagrams, Object Diagrams, Sequence Diagrams, Collaboration Diagrams, Component Diagrams, Deployment Diagram

The website implementation was developed with AI assistance, using the UML diagrams and documented requirements as references to align the system workflows and functionalities.

---

## Repository Structure

```text
Smart-Movie-Ticket-Booking-System/
├── index.html                 # Application layout, styling, and user interface screens
├── ooad-classes.js            # Browser-compatible OOAD class definitions mapped from UML diagrams
├── reel-time-ooad.js          # UI integration, role-based access, timers, and localStorage persistence
├── README.md                  # Project overview and setup instructions
├── docs/
│   └── OOAD_Documentation.pdf # Complete OOAD project report, UML diagrams, and UI screenshots
└── uml-generated-java/        # Forward-engineered Java class skeletons generated from StarUML
    ├── Booking-Module/
    ├── Food-Ordering-Module/
    └── Payment-Module/
```

---

## Running the Application

1. Clone or download this repository.
2. Open `index.html` in a web browser (no backend server or database setup is required; application state is stored in browser `localStorage`).
3. Log in on the **Login / Register** screen using the built-in demonstration accounts:

| Role | Email | Password | Permissions |
| :--- | :--- | :--- | :--- |
| **Customer** | `customer@demo.com` | `Customer123!` | Book seats, order and customize food, apply `MOVIE10`, retry payments, request cancellations and refunds |
| **Admin** | `admin@demo.com` | `Admin123!` | Monitor payment records and failed transactions, approve or reject cancellations and refunds, manage movies, generate payment reports |
| **Theatre Manager** | `manager@demo.com` | `Manager123!` | Update food order statuses, manage show schedules and ticket prices, block or release seats, add menu items and combos |

---

## Project Team

- **Deepsikha R R**
- **Jyoshitha G J**
- **Yogita M**