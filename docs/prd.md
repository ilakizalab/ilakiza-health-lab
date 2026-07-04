# Requirements Document

## 1. Application Overview

**Application Name**: ILAKIZA HEALTH LAB SYSTEM

**Description**: Laboratory Information Management System (LIMS) for ILAKIZA HEALTH DIAGNOSTIC LABORATORY, managing patient registration, laboratory tests, billing, payments, expenses, result entry, report generation, advanced laboratory reports and analysis, master patient reports and batch printing, wallpaper management, patient notifications via SMS and WhatsApp, comprehensive branch management across all workflows, patient treatment and medicine dispensing with automatic inventory deduction, injection monitoring, monthly financial analysis, patient financial reports, inventory and stock management for laboratory kits, reagents, rapid test strips, consumables and medicines, and multi-branch role-based access control (RBAC).

**Laboratory Information**:
- Name: ILAKIZA HEALTH DIAGNOSTIC LABORATORY
- Email: ilakizaheathlaboratory@gmail.com
- Phone: 0743407047 / 0627252995

**Logo Usage**: The uploaded laboratory logo should be displayed in the system header, login page, sidebar, dashboard, and PDF reports.

## 2. Users and Use Cases

**Target Users**:
- Super Admin: Manage system configuration, user accounts, test pricing, supervise all operations, access full financial reports, generate master patient reports and batch print, manage wallpapers, view all patient notifications, configure SMS/WhatsApp settings, manage message templates, monitor SMS credit balance, manage branches, view data across all branches, manage patient treatment records, manage injection monitoring, access monthly financial analysis dashboard, access patient financial reports, manage system users, manage inventory and stock (add, edit, remove, adjust stock quantities and prices)
- Branch Admin: Access only assigned branch, view only assigned branch patients, view only assigned branch revenue, add and edit branch records, access financial reports for assigned branch, manage patient treatment records for assigned branch, manage injection monitoring for assigned branch, access patient financial reports for assigned branch, manage inventory and stock for assigned branch (add, edit, remove, adjust stock quantities and prices)
- Lab Staff (Technician): Register patients, enter test results, record patient treatment, dispense medicines with automatic inventory deduction, record injection follow-up, view assigned branch only, cannot access financial reports or billing, use inventory stock (automatic deduction when performing tests or dispensing medicines), view inventory stock levels, cannot edit stock quantities or prices
- Receptionist: Handle patient registration, test orders, billing, payments for assigned branch, access patient financial reports for assigned branch, view inventory stock levels, cannot edit stock quantities or prices
- Viewer: View-only access to assigned branch data, view inventory stock levels, cannot edit stock quantities or prices

**Core Use Cases**:
- Register, edit, delete patient records with branch assignment
- Order, edit, delete laboratory tests for patients with branch linkage
- Manage billing records and track payment status per branch
- Record patient treatment information including diagnosis, treatment given, clinical notes
- Dispense medicines with automatic inventory deduction, dosage tracking (medicine name, quantity, dose per time, frequency, duration, total doses required, route)
- Monitor injection administration (injection name, total injections prescribed, injections given, remaining injections, next injection date, completion status)
- Receive automatic alerts for pending injections and missed doses
- View injection follow-up report
- Record and manage other payments and expenses per branch
- Enter, edit, delete test results filtered by branch
- Approve results and send SMS/WhatsApp notifications
- Send manual SMS/WhatsApp notifications from patient profile
- View SMS and WhatsApp message history and delivery status
- Generate professional PDF reports with completed results only
- Generate daily, weekly, monthly, and custom date range reports filtered by branch
- Generate master patient reports (single PDF) for multiple patients per branch
- Batch print patient reports for selected period and branch
- Export reports as PDF, Excel, CSV with branch filtering
- Download patient test register per branch
- Archive and re-download generated reports
- Monitor laboratory financial performance via dashboard per branch
- Search and filter all records by branch
- Upload, change, remove, restore wallpapers for login screen, home screen, and dashboard (super admin only)
- Control wallpaper opacity and dark overlay
- Configure SMS/WhatsApp API credentials (super admin only)
- Create, edit, delete message templates (super admin only)
- Monitor SMS credit balance (super admin only)
- View per-patient notification logs
- Manage branches (super admin only)
- Switch between branches or view all branches (super admin only)
- View data only for assigned branch (branch admin, lab staff, receptionist, viewer)
- Access monthly financial analysis dashboard with revenue, expenses, profit/loss trends (super admin and branch admin)
- Export monthly financial reports as PDF, Excel, CSV
- View financial data by branch or all branches combined (super admin only)
- Switch between years for historical financial analysis
- Manage system users: create, edit, delete users, assign roles and branches (super admin only)
- Generate individual patient financial reports (patient report, receipt, treatment history, payment history, lab test results report)
- Generate summary financial reports (daily, weekly, monthly, branch revenue reports)
- Print and download patient financial reports for single patient, selected patients, or all patients
- View total cost, amount paid, balance, payment status in all financial reports
- Manage inventory items: add, edit, delete inventory items with photo, barcode/QR, name, brand, unit, supplier, buying price, selling price, batch number, expiry date, minimum stock level, current stock quantity
- Perform stock operations: add stock, edit stock, remove stock, stock adjustment
- Automatically deduct stock when laboratory test, medicine or consumable is used
- View remaining stock in real time
- Receive low stock and expiry alerts on dashboard
- Receive out-of-stock warning before completing test or dispensing medicine
- View complete stock movement history (added, used, adjusted, expired)
- Search and filter inventory by category, name, expiry date, supplier
- Print and export inventory reports (PDF, Excel)
- Role-based inventory access: technicians use stock, admin/branch_admin edit stock quantities and prices

## 3. Page Structure and Functional Description

```
ILAKIZA HEALTH LAB SYSTEM
├── Login Page
├── Dashboard (Super Admin/Branch Admin/Lab Staff/Receptionist/Viewer)
│   └── Branch Selector
├── Patient Management
│   ├── Patient Registration
│   ├── Patient List
│   ├── Patient Details
│   │   ├── Per-Patient Notification Logs
│   │   └── Treatment History
│   ├── Edit Patient
│   └── Delete Patient
├── Test Management
│   ├── Test Price Management (Super Admin Only)
│   ├── Order Tests
│   ├── Edit Test Order
│   └── Delete Test Order
├── Billing
│   ├── Billing List
│   ├── Edit Billing Record
│   └── Delete Billing Record
├── Patient Treatment & Payment
│   ├── Treatment List
│   ├── New Patient Treatment & Payment
│   ├── Edit Treatment Record
│   ├── Delete Treatment Record
│   └── Injection Follow-up Report
├── Expenses
│   ├── Expense List
│   ├── Add Expense
│   ├── Edit Expense
│   └── Delete Expense
├── Results
│   ├── Result Entry
│   ├── Edit Result
│   ├── Delete Result
│   ├── Approve Result
│   └── Generate PDF Report
├── Patient Notification Center
│   ├── Notification Dashboard
│   ├── SMS History
│   ├── WhatsApp History
│   ├── Notification Statistics
│   ├── SMS and WhatsApp Settings (Super Admin Only)
│   └── Message Templates Management (Super Admin Only)
├── Advanced Reports and Analysis
│   ├── Laboratory Register Table
│   ├── Filters
│   ├── Print Full Register
│   ├── Download PDF
│   ├── Download Excel
│   ├── Download CSV
│   └── Report Archive
├── Master Patient Reports and Batch Printing (Super Admin Only)
│   ├── Period Selection
│   ├── Branch Selector
│   ├── Patient Registration Summary Table
│   ├── View All Reports
│   ├── Print All Reports
│   ├── Download All Reports as One PDF
│   ├── Export to Excel
│   └── Export to CSV
├── Monthly Financial Analysis Dashboard (Super Admin and Branch Admin)
│   ├── Year Selector
│   ├── Branch Selector
│   ├── Monthly Summary Table
│   ├── Annual Summary Table
│   ├── Revenue Trend Chart
│   ├── Expense Trend Chart
│   ├── Profit/Loss Trend Chart
│   ├── Export to PDF
│   ├── Export to Excel
│   └── Export to CSV
├── Patient Financial Reports (Super Admin, Branch Admin, Receptionist)
│   ├── Branch Selector
│   ├── Patient Selector
│   ├── Individual Patient Reports
│   │   ├── Print Patient Report
│   │   ├── Print Receipt
│   │   ├── Print Treatment History
│   │   ├── Print Payment History
│   │   ├── Print Lab Test Results Report
│   │   ├── Download Patient Report PDF
│   │   ├── Download Receipt PDF
│   │   ├── Download Treatment History PDF
│   │   ├── Download Payment History PDF
│   │   └── Download Lab Test Results Report PDF
│   └── Summary Reports
│       ├── Daily Revenue Report
│       ├── Weekly Revenue Report
│       ├── Monthly Revenue Report
│       ├── Branch Revenue Report
│       ├── Print Summary Report
│       └── Download Summary Report PDF
├── Inventory & Stock Management
│   ├── Inventory Dashboard
│   ├── Inventory List
│   ├── Add Inventory Item
│   ├── Edit Inventory Item
│   ├── Delete Inventory Item
│   ├── Add Stock
│   ├── Remove Stock
│   ├── Stock Adjustment
│   ├── Stock Movement History
│   ├── Low Stock Alert List
│   ├── Expiry Alert List
│   ├── Inventory Reports
│   │   ├── Print Inventory Report
│   │   ├── Download Inventory Report PDF
│   │   └── Export Inventory Report Excel
│   └── Stock Usage Report
├── Branch Management (Super Admin Only)
│   ├── Branch List
│   ├── Add Branch
│   ├── Edit Branch
│   └── Delete Branch
├── User Management (Super Admin Only)
│   ├── User List
│   ├── Add User
│   ├── Edit User
│   └── Delete User
└── Wallpaper Management (Super Admin Only)
    ├── Upload Wallpaper
    ├── Change Wallpaper
    ├── Remove Wallpaper
    ├── Restore Default Wallpaper
    ├── Preview Wallpaper
    ├── Opacity Control Slider
    └── Dark Overlay Toggle
```

### 3.1 Login Page
- Display laboratory logo centered at top
- Display laboratory name below logo
- User enters username and password
- System validates user credentials
- After successful login, display user role and assigned branch name
- Redirect to dashboard based on user role
- Apply custom wallpaper if set by super admin

### 3.2 Dashboard

**Dashboard Header**:
- Display laboratory logo on left
- Display laboratory name in large bold text
- Display tagline below laboratory name
- Place refresh button on right
- Display branch selector dropdown

**Dashboard Cards** (filtered by selected branch):
- Total Revenue: Display sum of billing and other payments
- Total Expenses: Display sum of all expenses
- Net Profit: Display total revenue minus total expenses
- Total Patients: Display number of registered patients
- Pending Results: Display number of tests awaiting results
- Completed Tests: Display number of tests completed today
- Patients Under Treatment: Display number of patients currently under treatment
- Patients With Pending Injections: Display number of patients with pending injections
- Patients With Missed Doses: Display number of patients with missed doses
- Outstanding Debts: Display total outstanding debt amount
- Today's Revenue: Display revenue for current date
- Monthly Revenue: Display revenue for current month
- Today's Profit: Display profit for current date
- Monthly Profit: Display profit for current month
- Low Stock Items: Display count of inventory items below minimum stock level
- Expiring Soon Items: Display count of inventory items expiring within 30 days

**Quick Access Area**:
- Shortcut cards: Register Patient, Order Tests, Enter Results, Billing, Patient Treatment & Payment, Expenses, Inventory Management
- Each card displays icon and label
- Link to corresponding module

**Other Dashboard Elements**:
- Display revenue and expense trends in chart format
- Display user role badge
- Display assigned branch name
- Display logout option
- Apply custom wallpaper if set by super admin

### 3.3 Patient Registration
- Display branch selector dropdown
- Collect patient information: full name, phone number, patient ID (auto-generated), date of birth, gender, address
- Save patient record to database with branch_id
- Display success confirmation with patient ID

### 3.4 Patient List
- Display branch selector dropdown
- Display all registered patients in table format filtered by selected branch: patient ID, name, phone, registration date, branch name
- Provide search by patient name, phone number, or patient ID
- Provide filter by registration date range
- Click patient row to view patient details
- Provide edit and delete actions for each patient record

### 3.5 Patient Details
- Display patient information including branch name
- Display list of all ordered tests for this patient with status
- Display treatment history for this patient
- Provide options to order new tests, enter results, view reports, edit patient information, record new treatment
- Provide Send SMS and Send WhatsApp buttons for manual notification sending
- Display Per-Patient Notification Logs section below patient information
- Display Treatment History section showing all treatment records

### 3.6 Per-Patient Notification Logs
- Display table of all notifications sent to this patient
- Table columns: notification type, message content, delivery status, sent date, sent by
- Provide search by date or notification type
- Provide filter by delivery status

### 3.7 Edit Patient
- Load existing patient information including branch
- Display branch selector dropdown
- Allow modification of patient details
- Save updated information to database
- Display success confirmation

### 3.8 Delete Patient
- Display confirmation prompt
- Delete patient record from database
- Display success confirmation

### 3.9 Test Price Management (Super Admin Only)
- Display list of available laboratory tests with current prices
- Allow adding new test types
- Allow editing existing test prices
- Allow deleting test types

### 3.10 Order Tests
- Select patient from patient list or search
- Display branch selector dropdown
- Display available tests with prices in card format
- Select multiple test orders for patient
- Check inventory stock availability for tests requiring consumables or reagents
- Display out-of-stock warning if required inventory items are unavailable
- Save test orders to database with branch_id
- Proceed to billing flow

### 3.11 Edit Test Order
- Load existing test order details including branch
- Display branch selector dropdown
- Allow modification of test selection
- Update test order in database
- Display success confirmation

### 3.12 Delete Test Order
- Display confirmation prompt
- Delete test order from database
- Display success confirmation

### 3.13 Billing List
- Display branch selector dropdown
- Display all billing records filtered by selected branch: billing ID, patient name, ordered tests, total amount, payment status, date, branch name
- Provide search by patient name or billing ID
- Provide filter by payment status and date range
- Provide edit and delete actions for each billing record

### 3.14 Edit Billing Record
- Load existing billing details including branch
- Display branch selector dropdown
- Allow modification of payment status and amount
- Update billing record in database
- Display success confirmation

### 3.15 Delete Billing Record
- Display confirmation prompt
- Delete billing record from database
- Display success confirmation

### 3.16 Patient Treatment & Payment

#### 3.16.1 Treatment List
- Display branch selector dropdown
- Display all treatment records filtered by selected branch: patient name, diagnosis, treatment date, total cost, payment status, branch name
- Provide search by patient name or diagnosis
- Provide filter by treatment date range and payment status
- Provide add, edit, and delete actions
- Lab Staff can add and edit treatment records
- Super Admin and Branch Admin can edit and delete treatment records

#### 3.16.2 New Patient Treatment & Payment
- Select patient from patient list or search
- Display branch selector dropdown

**Patient Treatment Information Section**:
- Diagnosis: text input
- Treatment Given: text input
- Clinical Notes: text area
- Patient Phone Number: text input (pre-filled from patient record)

**Medicine Dispensing Section**:
- Display table with columns: Medicine Name, Quantity, Dose per Time, Frequency, Duration (Days), Total Doses Required, Route
- Medicine Name: dropdown populated from inventory items with category Medicines
- Check inventory stock availability for selected medicine in real time
- Display current available stock quantity next to medicine name
- Display out-of-stock warning if medicine is unavailable
- Display insufficient stock error if quantity to dispense exceeds available stock
- Dose per Time: text input
- Frequency: dropdown (OD, BD, TDS, QID, Weekly, Monthly)
- Duration (Days): number input
- Total Doses Required: number input (auto-calculated or manually entered)
- Route: dropdown (Oral, IV, IM, SC, Topical)
- Provide Add Medicine button to add multiple medicines
- When user clicks Save Record button, system performs automatic inventory deduction in same transaction

**Injection Monitoring Section**:
- Display table with columns: Injection Name, Total Injections Prescribed, Injections Given, Remaining Injections, Next Injection Date, Completion Status
- Injection Name: text input
- Total Injections Prescribed: number input
- Injections Given: number input (default 0)
- Remaining Injections: auto-calculated (Total Injections Prescribed - Injections Given)
- Next Injection Date: date picker
- Completion Status: auto-calculated (Completed when Remaining Injections = 0)
- Provide Add Injection button to add multiple injections

**Payment Information Section**:
- Total Cost: number input
- Amount Paid: number input
- Balance: auto-calculated (Total Cost - Amount Paid)
- Payment Status: dropdown (Paid, Partial, Debt)

- Save treatment record to database with branch_id
- Display success confirmation

#### 3.16.3 Edit Treatment Record
- Load existing treatment record details including branch
- Display branch selector dropdown
- Allow modification of all treatment information sections
- Update treatment record in database
- Display success confirmation
- Lab Staff can edit treatment records
- Super Admin and Branch Admin can edit treatment records

#### 3.16.4 Delete Treatment Record
- Display confirmation prompt
- Delete treatment record from database
- Display success confirmation
- Only Super Admin and Branch Admin can delete treatment records

#### 3.16.5 Injection Follow-up Report
- Display branch selector dropdown
- Display table of all patients with pending injections filtered by selected branch
- Table columns: Patient Name, Patient Phone Number, Injection Name, Total Injections Prescribed, Injections Given, Remaining Injections, Next Injection Date, Days Overdue, Branch Name
- Days Overdue: auto-calculated (current date - next injection date, if positive)
- Provide search by patient name or injection name
- Provide filter by overdue status
- Provide action to record injection given
- Display alert for overdue injections

### 3.17 Expense List
- Display branch selector dropdown
- Display all expense records filtered by selected branch: category, description, amount, date, branch name
- Provide search by category or description
- Provide filter by date range
- Provide add, edit, and delete actions

### 3.18 Add Expense
- Display branch selector dropdown
- Collect expense information: category, description, amount, date
- Save expense record to database with branch_id
- Display success confirmation

### 3.19 Edit Expense
- Load existing expense details including branch
- Display branch selector dropdown
- Allow modification of expense information
- Update expense record in database
- Display success confirmation

### 3.20 Delete Expense
- Display confirmation prompt
- Delete expense record from database
- Display success confirmation

### 3.21 Result Entry
- Display branch selector dropdown
- Select patient with pending test results
- Display ordered tests for this patient
- Check inventory stock availability for tests requiring consumables or reagents
- Display out-of-stock warning if required inventory items are unavailable
- Enter result values for each test
- Save results to database with branch_id
- Mark test status as completed
- Automatically deduct inventory stock quantity for consumables and reagents used in test

### 3.22 Edit Result
- Load existing result details
- Allow modification of result values
- Update results in database
- Display success confirmation

### 3.23 Delete Result
- Display confirmation prompt
- Delete results from database
- Change test status back to pending
- Display success confirmation

### 3.24 Approve Result
- After result entry, user clicks Approve Result button
- System displays notification dialog with checkboxes: Send SMS, Send WhatsApp
- User selects desired notification methods
- System sends selected notifications automatically
- System records notification delivery status
- Display success confirmation

### 3.25 Generate PDF Report
- Select patient with completed tests
- Display only completed test results
- Generate professional single-page A4 PDF report including: laboratory logo, patient information, test name, result value, reference range, official blue laboratory stamp, technician name, signature line, report date, branch name
- Provide PDF download option

### 3.26 User Management (Super Admin Only)
- Display list of system users with roles and assigned branches
- Add new user (username, password, role, assign branch)
- Edit user information including role and branch assignment
- Delete user
- Role options: Super Admin, Branch Admin, Lab Staff (Technician), Receptionist, Viewer
- Branch assignment required for all roles except Super Admin

### 3.27 Patient Notification Center

#### 3.27.1 Notification Dashboard
- Display branch selector dropdown
- Display all SMS and WhatsApp messages in unified table filtered by selected branch
- Table columns: patient name, phone number, notification type, message content, delivery status, sent date, branch name
- Provide search by patient name, phone number, date, or test
- Provide filter by notification type and delivery status

#### 3.27.2 SMS History
- Display branch selector dropdown
- Display all SMS messages sent to patients filtered by selected branch
- Table columns: patient name, phone number, message content, delivery status, sent date, branch name
- Provide search and filter functionality
- Display delivery status indicators

#### 3.27.3 WhatsApp History
- Display branch selector dropdown
- Display all WhatsApp messages sent to patients filtered by selected branch
- Table columns: patient name, phone number, message content, attachment status, delivery status, sent date, branch name
- Provide search and filter functionality
- Display delivery status indicators

#### 3.27.4 Notification Statistics
- Display branch selector dropdown
- Display total SMS sent for selected branch
- Display total WhatsApp messages sent for selected branch
- Display delivery success rate for selected branch
- Display notification usage trends in chart format for selected branch

#### 3.27.5 Manual SMS Sending
- From patient details page, click Send SMS button
- System displays SMS sending dialog with patient phone number pre-filled
- User can edit message content or use default template
- System sends SMS via Beem Africa SMS API
- System records SMS delivery status with branch_id
- Display success confirmation

#### 3.27.6 Manual WhatsApp Sending
- From patient details page, click Send WhatsApp button
- System displays WhatsApp sending dialog with patient phone number pre-filled
- User can edit message content or use default template
- User can attach PDF result report
- System sends WhatsApp message
- System records WhatsApp delivery status with branch_id
- Display success confirmation

#### 3.27.7 SMS and WhatsApp Settings (Super Admin Only)
- Configure Beem Africa API Credentials: API Key, Secret Key, Sender ID
- Configure WhatsApp Business API Credentials
- Test Connection: send test message to admin phone number
- View SMS Credit Balance: display current balance, balance alert when low, refresh balance button

#### 3.27.8 Message Templates Management (Super Admin Only)
- SMS Templates: display list, create template, edit template, delete template, preview template
- WhatsApp Templates: display list, create template, edit template, delete template, preview template
- Support variable placeholders: {PatientName}, {TestName}, {LabName}, {Date}
- Default SMS template: ILAKIZA HEALTH LAB: Your laboratory results are ready. Please contact us or log in to view your report.
- Default WhatsApp template: Hello {PatientName}, your laboratory results from Ilakiza Health Laboratory are ready. Attached is your report. Thank you for choosing us.

### 3.28 Advanced Reports and Analysis

#### 3.28.1 Laboratory Register Table
- Display branch selector dropdown
- Display full laboratory register with columns filtered by selected branch: S/N, Patient Name, Sex, Age, Address, Patient ID, Date Tested, Test Name, Result, Reference Range, Amount Charged, Payment Status, Technician, Branch Name
- Display all patients with their tests and results sorted by test date
- Provide search and filter functionality

#### 3.28.2 Filters
- Provide filter options: Daily, Weekly, Monthly, Custom Date Range, Branch Selector
- Filter Laboratory Register table data based on selected period and branch

#### 3.28.3 Print Full Register
- Trigger browser print dialog
- Print all patients, tests, and results for selected period and branch

#### 3.28.4 Download PDF
- Generate PDF file in Laboratory Register format including: header, report date, total patients, total tests, total revenue for selected branch, all patient data with tests and results, footer
- Provide PDF download option

#### 3.28.5 Download Excel
- Export Laboratory Register table as Excel (XLSX) format filtered by selected branch
- Include all columns
- Provide download option

#### 3.28.6 Download CSV
- Export Laboratory Register table as CSV format filtered by selected branch
- Include all columns
- Provide download option

#### 3.28.7 Report Archive
- Display branch selector dropdown
- Display list of all previously generated reports filtered by selected branch including: report type, date range, generation date, generated by user, branch name
- Allow re-downloading archived reports
- Provide search and filter functionality

### 3.29 Master Patient Reports and Batch Printing (Super Admin Only)

#### 3.29.1 Period Selection
- Provide filter options: Today, This Week, This Month, Custom Date Range

#### 3.29.2 Branch Selector
- Display branch selector dropdown (Super Admin: All Branches option)
- Filter patient registration summary table by selected branch

#### 3.29.3 Patient Registration Summary Table
- Display table with columns filtered by selected branch: Patient Name, Tests Done, Result Status, Amount Charged, Date, Branch Name
- Display all tested patients within selected period and branch

#### 3.29.4 View All Reports
- Display preview of all patient reports for selected period and branch
- Each patient report displayed on separate page

#### 3.29.5 Print All Reports
- Trigger browser print dialog
- Batch print all patient reports for selected period and branch
- Each patient report on separate page

#### 3.29.6 Download All Reports as One PDF
- Generate single PDF containing all patient reports for selected period and branch
- Each patient report on separate page with exact format: laboratory logo, patient information, tests requested table, clinical notes, amount charged, amount paid, balance, technician signature, laboratory stamp, branch name
- Provide PDF download option

#### 3.29.7 Export to Excel
- Export patient registration summary table as Excel (XLSX) format filtered by selected branch
- Include columns: Patient Name, Tests Done, Result Status, Amount Charged, Date, Branch Name
- Provide download option

#### 3.29.8 Export to CSV
- Export patient registration summary table as CSV format filtered by selected branch
- Include columns: Patient Name, Tests Done, Result Status, Amount Charged, Date, Branch Name
- Provide download option

### 3.30 Monthly Financial Analysis Dashboard (Super Admin and Branch Admin)

#### 3.30.1 Year Selector
- Display year selector dropdown to switch between years
- Default to current year (2026)
- Allow selection of previous years for historical analysis

#### 3.30.2 Branch Selector
- Display branch selector dropdown with options: Main Branch, Individual Branch, All Branches Combined (Super Admin), locked to assigned branch (Branch Admin)
- Filter financial data based on selected branch option

#### 3.30.3 Monthly Summary Table (January to December)
- Display table with 12 rows (one per month) and columns: Month, Total Revenue, Total Expenses, Net Profit/Loss, Number of Patients, Number of Tests Performed
- Calculate Total Revenue from billing and other payments tables
- Calculate Total Expenses from expenses table
- Calculate Net Profit/Loss as Total Revenue minus Total Expenses
- Count Number of Patients from patient registration records
- Count Number of Tests Performed from test orders

#### 3.30.4 Annual Summary Table
- Display summary row with totals across all 12 months: Total Annual Revenue, Total Annual Expenses, Total Annual Net Profit/Loss, Total Annual Patients, Total Annual Tests Performed

#### 3.30.5 Revenue Trend Chart
- Display line or bar chart showing monthly revenue trend
- X-axis: Months (January to December)
- Y-axis: Revenue amount

#### 3.30.6 Expense Trend Chart
- Display line or bar chart showing monthly expense trend
- X-axis: Months (January to December)
- Y-axis: Expense amount

#### 3.30.7 Profit/Loss Trend Chart
- Display line or bar chart showing monthly profit/loss trend
- X-axis: Months (January to December)
- Y-axis: Profit/Loss amount

#### 3.30.8 Export to PDF
- Generate PDF file including: header, year and branch selection, Monthly Summary Table, Annual Summary Table, Revenue, Expense, and Profit/Loss Trend Charts, footer
- Provide PDF download option

#### 3.30.9 Export to Excel
- Export Monthly Summary Table and Annual Summary Table as Excel (XLSX) format
- Include all columns
- Provide download option

#### 3.30.10 Export to CSV
- Export Monthly Summary Table and Annual Summary Table as CSV format
- Include all columns
- Provide download option

### 3.31 Branch Management (Super Admin Only)

#### 3.31.1 Branch List
- Display list of all branches in table format: branch name, location, contact information, created date
- Provide search by branch name or location
- Provide add, edit, and delete actions

#### 3.31.2 Add Branch
- Display form fields: branch name, location, contact information
- Super Admin enters branch information
- Save branch record to database
- Display success confirmation

#### 3.31.3 Edit Branch
- Load existing branch details
- Allow modification of branch information
- Update branch record in database
- Display success confirmation

#### 3.31.4 Delete Branch
- Display confirmation prompt
- Delete branch record from database
- Display success confirmation

### 3.32 Patient Financial Reports (Super Admin, Branch Admin, Receptionist)

#### 3.32.1 Patient Financial Reports Page
- Accessible from sidebar navigation
- Display branch selector dropdown
- Display patient selector dropdown or search
- Display two main sections: Individual Patient Reports and Summary Reports

#### 3.32.2 Individual Patient Reports Section
- Display patient selector dropdown
- Display five report type buttons: Patient Report, Receipt, Treatment History, Payment History, Lab Test Results Report
- Display printing scope selector: Single Patient, Selected Patients, All Patients
- Each report type includes Print and Download PDF options

#### 3.32.3 Print Patient Report
- Generate full financial summary for selected patient(s)
- Include patient information, all billing records, all treatment payments, all other payments
- Display Total Cost, Amount Paid, Balance, Payment Status for each transaction
- Display overall Total Cost, Amount Paid, Balance, Payment Status
- Trigger browser print dialog

#### 3.32.4 Print Receipt
- Generate payment receipt for selected patient(s)
- Include patient information, transaction details, payment date, payment method
- Display Total Cost, Amount Paid, Balance, Payment Status
- Trigger browser print dialog

#### 3.32.5 Print Treatment History
- Generate treatment history report for selected patient(s)
- Include all treatment records with diagnosis, treatment given, medicines dispensed, injections monitored
- Display Total Cost, Amount Paid, Balance, Payment Status for each treatment
- Display overall Total Cost, Amount Paid, Balance, Payment Status
- Trigger browser print dialog

#### 3.32.6 Print Payment History
- Generate payment history report for selected patient(s)
- Include all payments made by patient with payment date, payment method, amount
- Display Total Cost, Amount Paid, Balance, Payment Status for each payment
- Display overall Total Cost, Amount Paid, Balance, Payment Status
- Trigger browser print dialog

#### 3.32.7 Print Lab Test Results Report
- Generate lab test results report for selected patient(s)
- Include patient details: name, patient ID, date of birth, phone
- Include laboratory name and branch information
- Include report date and time
- Display all test results for patient in table format with columns: Test Name, Result Value, Unit, Reference Range, Interpretation
- Interpretation values: Normal, High, Low, Critical
- Include authorized signature field (blank line with label)
- Include laboratory stamp placeholder (dashed box with label)
- Trigger browser print dialog

#### 3.32.8 Download Patient Report PDF
- Generate PDF file of patient report
- Include same content as Print Patient Report
- Provide PDF download option

#### 3.32.9 Download Receipt PDF
- Generate PDF file of receipt
- Include same content as Print Receipt
- Provide PDF download option

#### 3.32.10 Download Treatment History PDF
- Generate PDF file of treatment history
- Include same content as Print Treatment History
- Provide PDF download option

#### 3.32.11 Download Payment History PDF
- Generate PDF file of payment history
- Include same content as Print Payment History
- Provide PDF download option

#### 3.32.12 Download Lab Test Results Report PDF
- Generate PDF file of lab test results report
- Include same content as Print Lab Test Results Report
- Provide PDF download option

#### 3.32.13 Summary Reports Section
- Display four report type buttons: Daily Revenue Report, Weekly Revenue Report, Monthly Revenue Report, Branch Revenue Report
- Each report type includes Print and Download PDF options

#### 3.32.14 Daily Revenue Report
- Generate revenue report for current date
- Include all billing records, treatment payments, other payments for selected branch
- Display Total Cost, Amount Paid, Balance, Payment Status for each transaction
- Display overall Total Cost, Amount Paid, Balance, Payment Status
- Display summary statistics: total transactions, total revenue, total outstanding balance

#### 3.32.15 Weekly Revenue Report
- Generate revenue report for current week (Monday to Sunday)
- Include all billing records, treatment payments, other payments for selected branch
- Display Total Cost, Amount Paid, Balance, Payment Status for each transaction
- Display overall Total Cost, Amount Paid, Balance, Payment Status
- Display summary statistics: total transactions, total revenue, total outstanding balance

#### 3.32.16 Monthly Revenue Report
- Generate revenue report for current month
- Include all billing records, treatment payments, other payments for selected branch
- Display Total Cost, Amount Paid, Balance, Payment Status for each transaction
- Display overall Total Cost, Amount Paid, Balance, Payment Status
- Display summary statistics: total transactions, total revenue, total outstanding balance

#### 3.32.17 Branch Revenue Report
- Generate revenue report for selected branch
- Include all billing records, treatment payments, other payments for selected branch
- Display Total Cost, Amount Paid, Balance, Payment Status for each transaction
- Display overall Total Cost, Amount Paid, Balance, Payment Status
- Display summary statistics: total transactions, total revenue, total outstanding balance
- Allow custom date range selection

#### 3.32.18 Print Summary Report
- Trigger browser print dialog for selected summary report
- Print report with all financial data and summary statistics

#### 3.32.19 Download Summary Report PDF
- Generate PDF file of selected summary report
- Include all financial data and summary statistics
- Provide PDF download option

### 3.33 Inventory & Stock Management

#### 3.33.1 Inventory Dashboard
- Display branch selector dropdown
- Display inventory summary cards filtered by selected branch: Total Inventory Items, Total Stock Value, Low Stock Items Count, Expiring Soon Items Count, Out of Stock Items Count
- Display quick access buttons: Add Inventory Item, Add Stock, View Low Stock Alerts, View Expiry Alerts
- Display recent stock movements table
- Dashboard reflects real-time stock balance after automatic inventory deduction

#### 3.33.2 Inventory List
- Display branch selector dropdown
- Display all inventory items in table format filtered by selected branch: Photo, Name, Category, Brand, Unit, Current Stock Quantity, Minimum Stock Level, Buying Price, Selling Price, Batch Number, Expiry Date, Supplier, Branch Name
- Provide search by name, brand, batch number, or supplier
- Provide filter by category (Kits, Reagents, Test Strips, Medicines, Consumables), expiry date range, stock status (In Stock, Low Stock, Out of Stock)
- Provide add, edit, and delete actions for each inventory item
- Display stock status indicator (In Stock, Low Stock, Out of Stock)
- Inventory list reflects real-time stock balance after automatic inventory deduction

#### 3.33.3 Add Inventory Item
- Display branch selector dropdown
- Collect inventory item information: Photo (image upload), Barcode/QR (optional text input), Name, Brand, Category (dropdown: Kits, Reagents, Test Strips, Medicines, Consumables), Unit (dropdown: Box, Bottle, Pack, Vial, Strip, Test, Piece), Supplier, Buying Price, Selling Price, Batch Number, Expiry Date, Minimum Stock Level, Current Stock Quantity
- Save inventory item record to database with branch_id
- Display success confirmation
- Only Super Admin and Branch Admin can add inventory items

#### 3.33.4 Edit Inventory Item
- Load existing inventory item details including branch
- Display branch selector dropdown
- Allow modification of all inventory item information
- Update inventory item record in database
- Display success confirmation
- Only Super Admin and Branch Admin can edit inventory items

#### 3.33.5 Delete Inventory Item
- Display confirmation prompt
- Delete inventory item record from database
- Display success confirmation
- Only Super Admin and Branch Admin can delete inventory items

#### 3.33.6 Add Stock
- Select inventory item from inventory list
- Display current stock quantity
- Enter quantity to add
- Enter batch number (optional)
- Enter expiry date (optional)
- Save stock addition record to stock movement history with branch_id
- Update current stock quantity in inventory item record
- Display success confirmation
- Only Super Admin and Branch Admin can add stock

#### 3.33.7 Remove Stock
- Select inventory item from inventory list
- Display current stock quantity
- Enter quantity to remove
- Enter reason for removal (dropdown: Damaged, Expired, Lost, Other)
- Save stock removal record to stock movement history with branch_id
- Update current stock quantity in inventory item record
- Display success confirmation
- Only Super Admin and Branch Admin can remove stock

#### 3.33.8 Stock Adjustment
- Select inventory item from inventory list
- Display current stock quantity
- Enter new stock quantity
- Enter reason for adjustment (text input)
- Save stock adjustment record to stock movement history with branch_id
- Update current stock quantity in inventory item record
- Display success confirmation
- Only Super Admin and Branch Admin can adjust stock

#### 3.33.9 Stock Movement History
- Display branch selector dropdown
- Display all stock movements in table format filtered by selected branch: Date, Inventory Item Name, Movement Type (Added, Used, Removed, Adjusted, Expired), Quantity, Reason, Performed By, Branch Name
- Provide search by inventory item name or performed by user
- Provide filter by movement type, date range
- Provide export to PDF and Excel options
- Stock movement history includes automatic inventory deduction records with movement type Used

#### 3.33.10 Low Stock Alert List
- Display branch selector dropdown
- Display all inventory items with current stock quantity below minimum stock level filtered by selected branch
- Table columns: Photo, Name, Category, Current Stock Quantity, Minimum Stock Level, Difference, Branch Name
- Provide search by name or category
- Provide action to add stock for each item
- Low stock alert list reflects real-time stock balance after automatic inventory deduction

#### 3.33.11 Expiry Alert List
- Display branch selector dropdown
- Display all inventory items expiring within 30 days filtered by selected branch
- Table columns: Photo, Name, Category, Batch Number, Expiry Date, Days Until Expiry, Current Stock Quantity, Branch Name
- Provide search by name or category
- Provide filter by days until expiry
- Provide action to remove expired stock for each item

#### 3.33.12 Inventory Reports

##### 3.33.12.1 Print Inventory Report
- Display branch selector dropdown
- Generate inventory report for selected branch including: header, report date, total inventory items, total stock value, all inventory items with details
- Trigger browser print dialog
- Inventory report reflects real-time stock balance after automatic inventory deduction

##### 3.33.12.2 Download Inventory Report PDF
- Generate PDF file of inventory report
- Include same content as Print Inventory Report
- Provide PDF download option
- Inventory report reflects real-time stock balance after automatic inventory deduction

##### 3.33.12.3 Export Inventory Report Excel
- Export inventory list as Excel (XLSX) format filtered by selected branch
- Include all columns
- Provide download option
- Inventory report reflects real-time stock balance after automatic inventory deduction

#### 3.33.13 Stock Usage Report
- Display branch selector dropdown
- Display stock usage report for selected period and branch
- Table columns: Inventory Item Name, Category, Total Used Quantity, Usage Date Range, Branch Name
- Provide filter by date range and category
- Provide export to PDF and Excel options
- Stock usage report includes automatic inventory deduction records

### 3.34 Sidebar Navigation
- Sidebar background uses teal/dark medical color scheme
- Display laboratory logo at top
- Display laboratory name below logo
- Display tagline below laboratory name
- Display user role badge
- Display assigned branch name
- Clear navigation items with icons
- Active state highlighted in teal
- Display logout option at bottom
- Apply custom wallpaper if set by super admin

### 3.35 Visual Design System

**Color Theme**:
- Primary: Teal (#0D9488)
- Background: White
- Accent: Blue (#1E40AF)
- Success: Green

**Typography**:
- Font family: Inter or system font
- Clear hierarchy: large headings, readable body text
- Proper spacing between elements

**Component Styles**:
- Cards: rounded corners, soft shadow
- Buttons: teal primary color, proper padding, hover state
- Forms: consistent input style, clear labels
- Tables: clear borders, alternating row colors
- Modals: centered, proper background, clear actions

**Responsive Design**:
- Mobile-first approach
- Touch-friendly click targets (minimum 48px)
- Card grid adapts to 2 columns on mobile
- Hamburger navigation menu on mobile
- Sidebar collapses on mobile devices

### 3.36 Wallpaper Management (Super Admin Only)

#### 3.36.1 Wallpaper Settings Page
- Accessible from Settings page (super admin only section)
- Display three separate wallpaper configuration sections: Login Screen Wallpaper, Home Screen (Sidebar/Layout) Wallpaper, Dashboard Wallpaper
- Each section includes: current wallpaper preview, upload wallpaper button, change wallpaper button, remove wallpaper button, restore default wallpaper button, opacity control slider (10% to 100%), dark overlay toggle option

#### 3.36.2 Upload Wallpaper
- Allow super admin to select image file from device
- Support JPG, PNG, WebP formats
- Auto crop and resize image to fit target screen
- Display preview before saving
- Save wallpaper to Supabase Storage
- Save wallpaper settings to Supabase database
- Apply wallpaper instantly without page reload

#### 3.36.3 Change Wallpaper
- Allow super admin to upload new wallpaper to replace existing one
- Follow same process as Upload Wallpaper
- Update wallpaper in Supabase Storage
- Update wallpaper settings in database
- Apply new wallpaper instantly

#### 3.36.4 Remove Wallpaper
- Remove custom wallpaper from target screen
- Delete wallpaper from Supabase Storage
- Update wallpaper settings in database to null
- Revert to default background instantly

#### 3.36.5 Restore Default Wallpaper
- Reset wallpaper to system default
- Delete custom wallpaper from Supabase Storage
- Update wallpaper settings in database to default
- Apply default background instantly

#### 3.36.6 Preview Wallpaper
- Display real-time preview of wallpaper before saving
- Show preview with current opacity and dark overlay settings
- Allow super admin to adjust settings and see changes immediately

#### 3.36.7 Opacity Control Slider
- Provide slider to adjust wallpaper opacity from 10% to 100%
- Display current opacity percentage
- Apply opacity change instantly in preview and live screens
- Save opacity setting to database

#### 3.36.8 Dark Overlay Toggle
- Provide toggle switch to enable/disable dark overlay
- Dark overlay improves text readability over wallpapers
- Apply overlay instantly in preview and live screens
- Save overlay setting to database

#### 3.36.9 Wallpaper Application
- Apply wallpapers to Login Screen, Home Screen (Sidebar/Layout), and Dashboard
- Use React Context to manage wallpaper state
- Load wallpaper settings from database on app initialization
- Apply wallpapers instantly without page reload when settings change

## 4. Business Rules and Logic

### 4.1 Patient ID Generation
- Patient ID auto-generated at registration using sequential numbering or unique identifier format

### 4.2 Branch Assignment
- Every patient must belong to a branch
- Branch selector displayed on patient registration form
- Super Admin can select any branch
- Branch Admin, Lab Staff, Receptionist branch selector pre-filled with assigned branch and locked
- Patient record saved with branch_id

### 4.3 Test Ordering
- Multiple tests can be ordered for single patient in one transaction
- Each test order linked to patient record and branch
- Branch selector displayed on order tests form
- Super Admin can select any branch
- Branch Admin, Lab Staff, Receptionist branch selector pre-filled with assigned branch and locked
- Test order saved with branch_id
- System checks inventory stock availability for tests requiring consumables or reagents
- System displays out-of-stock warning if required inventory items are unavailable

### 4.4 Billing
- Billing generated based on ordered tests
- Total amount calculated by summing individual test prices
- Payment status can be marked as paid or unpaid
- Billing records can be edited to update payment status or amount
- Billing record linked to branch
- Branch selector displayed on billing form
- Super Admin can select any branch
- Branch Admin, Receptionist branch selector pre-filled with assigned branch and locked
- Billing record saved with branch_id
- Lab Staff cannot access billing module

### 4.5 Patient Treatment & Payment
- Treatment records include patient treatment information, medicine dispensing, injection monitoring, and payment information
- Patient treatment information includes: diagnosis, treatment given, clinical notes, patient phone number
- Medicine dispensing includes: medicine name, quantity, dose per time, frequency, duration (days), total doses required, route
- Injection monitoring includes: injection name, total injections prescribed, injections given, remaining injections, next injection date, completion status
- Payment information includes: total cost, amount paid, balance, payment status
- Treatment record linked to patient and branch
- Branch selector displayed on treatment form
- Super Admin can select any branch
- Branch Admin, Lab Staff branch selector pre-filled with assigned branch and locked
- Treatment record saved with branch_id
- Lab Staff can add and edit treatment records
- Super Admin and Branch Admin can edit and delete treatment records

### 4.6 Medicine Dispensing with Automatic Inventory Deduction
- Multiple medicines can be dispensed to one patient in one treatment record
- Each medicine record includes: medicine name, quantity, dose per time, frequency, duration (days), total doses required, route
- Medicine Name dropdown populated from inventory items with category Medicines
- System checks inventory stock availability for selected medicine in real time
- System displays current available stock quantity next to medicine name
- System displays out-of-stock warning if medicine is unavailable
- System displays insufficient stock error if quantity to dispense exceeds available stock
- System prevents dispensing more than available stock
- Dose per Time is text input
- Frequency options: OD, BD, TDS, QID, Weekly, Monthly
- Duration (Days) is number input
- Total Doses Required is number input (auto-calculated or manually entered)
- Route options: Oral, IV, IM, SC, Topical
- Medicine dispensing records stored with branch_id and patient_id
- When user clicks Save Record button, system performs automatic inventory deduction in same database transaction
- System automatically reduces dispensed quantity from Pharmacy Inventory using exact medicine selected
- System updates remaining stock immediately
- System records every stock movement in Inventory Transactions table with: Medicine Name, Quantity Dispensed, Previous Stock, Remaining Stock, Date & Time, Patient Name, Treatment Payment ID, User who dispensed
- If inventory update fails, treatment record is not saved (transaction rollback)
- Dashboard, Drug Sales Report, Inventory Report, and Stock Alerts immediately reflect new stock balance
- No manual inventory adjustment required after dispensing medicines

### 4.7 Injection Monitoring
- Multiple injections can be monitored for one patient in one treatment record
- Each injection record includes: injection name, total injections prescribed, injections given, remaining injections, next injection date, completion status
- Remaining Injections auto-calculated as (Total Injections Prescribed - Injections Given)
- Completion Status auto-calculated (Completed when Remaining Injections = 0)
- Injection monitoring records stored with branch_id and patient_id

### 4.8 Automatic Alerts
- Dashboard displays pending injections count
- Dashboard displays missed doses count
- Dashboard displays low stock items count
- Dashboard displays expiring soon items count
- System generates notification if patient misses scheduled injection
- System displays overdue doses and overdue injections
- Injection Follow-up Report displays all patients with pending injections
- Days Overdue auto-calculated as (current date - next injection date, if positive)
- Alert displayed for overdue injections
- Low Stock Alert List displays inventory items with current stock quantity below minimum stock level
- Expiry Alert List displays inventory items expiring within 30 days

### 4.9 Expenses
- Expenses recorded by category with description, amount, date, and branch_id
- Expense records support full edit and delete operations
- Branch selector displayed on expense form
- Super Admin can select any branch
- Branch Admin branch selector pre-filled with assigned branch and locked
- Expense record saved with branch_id
- Lab Staff and Receptionist cannot access expenses module

### 4.10 Result Entry
- Results can only be entered for tests that have been ordered and billed
- System checks inventory stock availability for tests requiring consumables or reagents
- System displays out-of-stock warning if required inventory items are unavailable
- After result entry, test status changes from pending to completed
- Results can be edited or deleted after entry
- Result entry page displays branch selector
- Super Admin can view results for all branches
- Branch Admin, Lab Staff can only view results for assigned branch
- Result record saved with branch_id
- System automatically deducts inventory stock quantity for consumables and reagents used in test

### 4.11 Result Approval and Notification
- After result entry, user clicks Approve Result button
- System displays notification dialog with checkboxes for SMS and WhatsApp
- User selects desired notification methods
- System sends selected notifications automatically
- SMS sent via Beem Africa SMS API
- WhatsApp message includes PDF result report attachment
- System records notification delivery status in database with branch_id
- Notification history accessible from Patient Notification Center

### 4.12 SMS Notifications
- SMS automatically sent when result approved (if selected)
- SMS can be manually sent from patient details page
- SMS message uses template from Message Templates Management
- SMS sent via Beem Africa SMS API
- SMS delivery status tracked and displayed in SMS History
- SMS record saved with branch_id

### 4.13 WhatsApp Notifications
- WhatsApp message automatically sent when result approved (if selected)
- WhatsApp message can be manually sent from patient details page
- WhatsApp message uses template from Message Templates Management
- PDF result report attached to WhatsApp message
- WhatsApp delivery status tracked and displayed in WhatsApp History
- WhatsApp record saved with branch_id

### 4.14 Report Generation
- PDF reports include only completed tests for patient
- Pending tests excluded from report
- Report format is professional single-page A4 document
- Report includes laboratory logo, official blue stamp, technician name, signature line, auto-filled report date, and branch name

### 4.15 Role-Based Access Control (RBAC)

#### 4.15.1 Super Admin
- Full system access
- Access all branches via branch selector (All Branches option available)
- View all patients across all branches
- View all revenues across all branches
- Manage branches (add/edit/deactivate)
- Manage system users (create/edit/delete/assign roles and branches)
- Access test price management
- Access full financial reports
- Generate master patient reports and batch print
- Manage wallpapers
- View all patient notifications
- Configure SMS/WhatsApp settings
- Manage message templates
- Monitor SMS credit balance
- Manage patient treatment records
- Manage injection monitoring
- Access monthly financial analysis dashboard
- Access patient financial reports
- Manage inventory and stock (add, edit, remove, adjust stock quantities and prices)

#### 4.15.2 Branch Admin
- Access only assigned branch (locked, cannot switch)
- View only assigned branch patients
- View only assigned branch revenue
- Add and edit branch records (patients, tests, billing)
- Cannot access other branches
- Cannot access User Management
- Cannot access Branches management
- Can access financial reports for assigned branch
- Can access monthly financial analysis dashboard for assigned branch
- Cannot access test price management
- Cannot access master patient reports and batch printing
- Cannot access wallpaper management
- Cannot access SMS/WhatsApp settings
- Cannot access message templates management
- Cannot access SMS credit balance monitoring
- Can manage patient treatment records for assigned branch
- Can manage injection monitoring for assigned branch
- Can access patient financial reports for assigned branch
- Can manage inventory and stock for assigned branch (add, edit, remove, adjust stock quantities and prices)

#### 4.15.3 Lab Staff (Technician)
- Register patients (assigned branch only)
- Enter test results (assigned branch only)
- Record patient treatment (assigned branch only)
- Dispense medicines with automatic inventory deduction (assigned branch only)
- Record injection follow-up (assigned branch only)
- View assigned branch only
- Cannot access financial reports
- Cannot access billing module
- Cannot access payments module
- Cannot access expenses module
- Cannot access test price management
- Cannot access user management
- Cannot access master patient reports and batch printing
- Cannot access wallpaper management
- Cannot access SMS/WhatsApp settings
- Cannot access message templates management
- Cannot access SMS credit balance monitoring
- Cannot access branch management
- Cannot access monthly financial analysis dashboard
- Cannot access patient financial reports
- Can add and edit treatment records
- Cannot delete treatment records
- Can use inventory stock (automatic deduction when performing tests or dispensing medicines)
- Can view inventory stock levels
- Cannot edit stock quantities or prices

#### 4.15.4 Receptionist
- Handle patient registration, test orders, billing, payments for assigned branch
- Access only assigned branch (locked, cannot switch)
- Cannot access financial reports
- Cannot access expenses module
- Cannot access result entry
- Cannot access test price management
- Cannot access user management
- Cannot access master patient reports and batch printing
- Cannot access wallpaper management
- Cannot access SMS/WhatsApp settings
- Cannot access message templates management
- Cannot access SMS credit balance monitoring
- Cannot access branch management
- Cannot access monthly financial analysis dashboard
- Cannot access patient treatment module
- Can access patient financial reports for assigned branch
- Can view inventory stock levels
- Cannot edit stock quantities or prices

#### 4.15.5 Viewer
- View-only access to assigned branch data
- Access only assigned branch (locked, cannot switch)
- Cannot edit or delete any records
- Cannot access financial reports
- Cannot access test price management
- Cannot access user management
- Cannot access master patient reports and batch printing
- Cannot access wallpaper management
- Cannot access SMS/WhatsApp settings
- Cannot access message templates management
- Cannot access SMS credit balance monitoring
- Cannot access branch management
- Cannot access monthly financial analysis dashboard
- Cannot access patient treatment module
- Cannot access patient financial reports
- Can view inventory stock levels
- Cannot edit stock quantities or prices

### 4.16 Branch Filtering
- All data queries filtered by selected branch
- Super Admin can select All Branches option to view data across all branches
- Branch Admin, Lab Staff, Receptionist, Viewer queries automatically filtered by assigned branch
- Branch selector displayed on dashboard, patient list, billing list, treatment list, expense list, result entry, notification center, reports, master patient reports, monthly financial analysis dashboard, patient financial reports, inventory management
- Branch filter applied to all export queries (PDF, Excel, CSV)

### 4.17 Search and Filter
- Search supports partial match for patient name, payer name, category, description, diagnosis, inventory item name, brand, supplier
- Search supports exact match for phone number, patient ID, billing ID, batch number
- Filter options include date range, payment status, notification type, delivery status, branch, overdue status, inventory category, stock status, expiry date range

### 4.18 Data Storage
- All data stored in Supabase database
- Data layer abstracted to support future migration to self-hosted PostgreSQL or SQLite
- Patient records, test orders, billing records, payments, expenses, results, generated reports, wallpaper settings, notification records, API credentials, message templates, SMS credit balance history, branches, treatment records, medicine dispensing records, injection monitoring records, user profiles, inventory items, stock movements all persisted in storage
- All major tables include branch_id column
- Wallpapers stored in Supabase Storage
- Inventory item photos stored in Supabase Storage
- Notification delivery status stored in database with branch_id
- Treatment records stored with branch_id and patient_id
- Medicine dispensing records stored with branch_id and patient_id
- Injection monitoring records stored with branch_id and patient_id
- User profiles include role and assigned branch_id
- Inventory items stored with branch_id
- Stock movements stored with branch_id
- Inventory Transactions table stores automatic inventory deduction records with: Medicine Name, Quantity Dispensed, Previous Stock, Remaining Stock, Date & Time, Patient Name, Treatment Payment ID, User who dispensed

### 4.19 Financial Calculations
- Total Revenue = Sum of all billing amounts + Sum of all other payments (filtered by selected branch)
- Total Expenses = Sum of all expense amounts (filtered by selected branch)
- Net Profit = Total Revenue - Total Expenses (filtered by selected branch)
- Today's Revenue = Sum of billing and payments for current date (filtered by selected branch)
- Monthly Revenue = Sum of billing and payments for current month (filtered by selected branch)
- Today's Profit = Today's Revenue - Today's Expenses (filtered by selected branch)
- Monthly Profit = Monthly Revenue - Monthly Expenses (filtered by selected branch)
- Total Stock Value = Sum of (Current Stock Quantity × Buying Price) for all inventory items (filtered by selected branch)

### 4.20 Responsive Design
- System interface adapts to mobile and laptop screen sizes
- Key features accessible on mobile devices
- Layout optimized for different devices

### 4.21 Offline-Ready Architecture
- Data layer abstracted to support seamless migration to different database backends
- System designed to support future offline functionality

### 4.22 Report Export and Archive
- Reports can be exported as PDF, Excel (XLSX), and CSV formats
- Reports can be printed directly from browser
- Generated reports automatically saved to report archive with branch_id
- Archived reports can be re-downloaded anytime
- Report archive stores report metadata including type, date range, generation date, user, and branch
- Report archive filtered by selected branch

### 4.23 Report Date Ranges
- Daily reports cover current date
- Weekly reports cover current week (Monday to Sunday)
- Monthly reports cover current month
- Date range reports cover user-selected period

### 4.24 Master Patient Reports and Batch Printing
- Master patient report generates single PDF containing all tested patients for selected period and branch
- Each patient report displayed on separate page
- Each patient report page displays: Patient Name, Age, Sex, Patient ID, Date Tested, Tests Requested table (Test Name, Result, Unit, Reference Range), Clinical Notes, Amount Charged, Amount Paid, Balance, Technician Signature, Laboratory Stamp, Branch Name
- Report format fully preserves exact design of individual patient report including laboratory logo, technician signature, stamp
- Export options include: Print All Reports, Download All Reports as One PDF, Export to Excel (XLSX), Export to CSV
- Period filters include: Today, This Week, This Month, Custom Date Range
- Branch selector includes: All Branches option (super admin only)
- Patient registration summary table displays: Patient Name, Tests Done, Result Status, Amount Charged, Date, Branch Name
- Master patient reports and batch printing module accessible to super admin only

### 4.25 Laboratory Register Report
- Laboratory Register displays all patients, tests, and results in table format filtered by selected branch
- Sorted by test date
- Supports daily, weekly, monthly, custom date range filters
- Supports branch filtering
- Can print full register
- Can export as PDF (Laboratory Register format with header and footer)
- Can export as Excel (XLSX) and CSV formats
- PDF format includes: header (laboratory name and tagline), report date, total patients, total tests, total revenue for selected branch, all patient data, footer (Authorized By, Technician Signature, Official Stamp Area, Report Generated Date & Time)

### 4.26 Wallpaper Management
- Only super admin can upload, change, remove, restore wallpapers
- Wallpapers stored in Supabase Storage for permanent persistence
- Wallpaper settings stored in Supabase database (table: wallpaper_settings)
- Wallpapers applied to three separate screens: Login Screen, Home Screen (Sidebar/Layout), Dashboard
- Supported image formats: JPG, PNG, WebP
- Images auto cropped and resized to fit target screen
- Preview displayed before saving wallpaper
- Wallpaper opacity adjustable from 10% to 100%
- Dark overlay toggle available for better text readability
- Wallpapers applied instantly without page reload using React Context
- Wallpaper settings responsive for mobile and desktop
- Wallpaper Settings accessible from Settings page (super admin only section)

### 4.27 Notification Message Templates
- Default SMS template: ILAKIZA HEALTH LAB: Your laboratory results are ready. Please contact us or log in to view your report.
- Default WhatsApp template: Hello {PatientName}, your laboratory results from Ilakiza Health Laboratory are ready. Attached is your report. Thank you for choosing us.
- Super Admin can create, edit, delete custom templates
- Templates support variable placeholders: {PatientName}, {TestName}, {LabName}, {Date}
- Placeholders automatically replaced with actual data when sending notifications
- Templates can be edited by user before sending manual notifications

### 4.28 SMS and WhatsApp API Configuration
- Super Admin configures Beem Africa API credentials: API Key, Secret Key, Sender ID
- Super Admin configures WhatsApp Business API credentials
- Credentials stored securely in database
- Super Admin can test API connection by sending test message
- Connection status displayed (success/failed)

### 4.29 SMS Credit Balance Monitoring
- System displays current Beem Africa SMS credit balance
- Balance retrieved from Beem Africa API
- Balance auto-refreshed periodically
- Super Admin can manually refresh balance
- System displays balance alert when credits are low (below configurable threshold)
- Balance history and usage trend displayed in chart format

### 4.30 Per-Patient Notification Logs
- System records all notifications sent to each patient
- Notification log includes: notification type, message content, delivery status, sent date, sent by user
- Notification logs accessible from patient details page
- All roles can view per-patient notification logs for their accessible branches
- Logs support search by date or notification type
- Logs support filter by delivery status

### 4.31 Branch Management
- Super Admin can create, edit, delete branches
- Each branch record includes: branch name, location, contact information
- Branch list displays all branches
- Branch selector displayed throughout system
- Super Admin can view data for all branches or specific branch
- Branch Admin, Lab Staff, Receptionist, Viewer can only view data for assigned branch

### 4.32 User Branch Assignment
- Each user assigned to a branch (except Super Admin)
- Super Admin can assign or change user's branch
- User's branch assignment stored in user profile
- Branch Admin, Lab Staff, Receptionist, Viewer branch selector locked to assigned branch
- Super Admin branch selector includes All Branches option

### 4.33 Backward Compatibility
- All queries fallback gracefully when branch_id is null
- Existing records without branch_id remain accessible
- System handles mixed data (with and without branch_id)

### 4.34 Monthly Financial Analysis
- Monthly Financial Analysis Dashboard displays financial data for all 12 months (January to December)
- Monthly Summary Table includes: Month, Total Revenue, Total Expenses, Net Profit/Loss, Number of Patients, Number of Tests Performed
- Annual Summary Table displays totals across all 12 months
- Revenue Trend Chart displays monthly revenue trend
- Expense Trend Chart displays monthly expense trend
- Profit/Loss Trend Chart displays monthly profit/loss trend
- Export options include: PDF, Excel (XLSX), CSV
- Branch support: Super Admin (Main Branch, Individual Branch, All Branches Combined), Branch Admin (locked to assigned branch)
- Year selector to switch between years
- Data sourced from existing billing and expenses tables in Supabase
- Monthly Financial Analysis Dashboard accessible to super admin and branch admin only
- Mobile-friendly design

### 4.35 Automatic Branch Tagging
- All records automatically tagged with user's branch_id from profile
- Patient registration, test orders, billing, payments, expenses, results, notifications, treatment records, medicine dispensing records, injection monitoring records, inventory items, stock movements all include branch_id
- Branch_id retrieved from user profile at record creation
- Super Admin can manually select branch when creating records
- Branch Admin, Lab Staff, Receptionist records automatically use assigned branch_id

### 4.36 User Management
- Super Admin can create, edit, delete users
- User creation includes: username, password, role (super_admin/branch_admin/technician/receptionist/viewer), assign branch
- Branch assignment required for all roles except Super Admin
- Role options: Super Admin, Branch Admin, Lab Staff (Technician), Receptionist, Viewer
- User profile includes role and assigned branch_id
- Super Admin can change user's role and branch assignment
- User's role and branch assignment determine access permissions

### 4.37 Login Page Role and Branch Display
- After successful login, display user role and assigned branch name
- Role displayed as badge (Super Admin, Branch Admin, Lab Staff, Receptionist, Viewer)
- Branch name displayed below role (if applicable)
- Redirect to dashboard based on user role

### 4.38 Sidebar Navigation Role-Based Visibility
- Super Admin: All navigation items visible
- Branch Admin: Hide User Management, Branches management, Test Price Management, Master Patient Reports and Batch Printing, Wallpaper Management, SMS/WhatsApp Settings, Message Templates Management, SMS Credit Balance Monitoring
- Lab Staff: Hide Billing, Payments, Expenses, Test Price Management, User Management, Master Patient Reports and Batch Printing, Wallpaper Management, SMS/WhatsApp Settings, Message Templates Management, SMS Credit Balance Monitoring, Branch Management, Monthly Financial Analysis Dashboard, Patient Financial Reports
- Receptionist: Hide Expenses, Result Entry, Test Price Management, User Management, Master Patient Reports and Batch Printing, Wallpaper Management, SMS/WhatsApp Settings, Message Templates Management, SMS Credit Balance Monitoring, Branch Management, Monthly Financial Analysis Dashboard, Patient Treatment & Payment
- Viewer: Hide all edit/delete actions, show view-only navigation items

### 4.39 Permissions Implementation
- Add branch_admin to UserRole type in codebase
- Update permissions.ts to handle branch_admin role
- Update BranchContext: branch_admin locked to assigned branch (same as technician/receptionist)
- Update TechniciansPage (User Management): super admin can create users and assign branch + role including branch_admin
- Add branch_admin to role labels, descriptions, badge colors
- Update sidebar navigation to hide financial/branch management for branch_admin
- Ensure all existing data queries respect selectedBranchId

### 4.40 Patient Financial Reports
- Patient Financial Reports module accessible to Super Admin, Branch Admin, Receptionist
- Lab Staff and Viewer cannot access Patient Financial Reports
- All financial reports filtered by selected branch
- Super Admin can view reports for all branches or specific branch
- Branch Admin and Receptionist can only view reports for assigned branch
- Individual patient reports include: Patient Report, Receipt, Treatment History, Payment History, Lab Test Results Report
- Summary reports include: Daily Revenue Report, Weekly Revenue Report, Monthly Revenue Report, Branch Revenue Report
- All reports display: Total Cost, Amount Paid, Balance, Payment Status
- Printing scope options: Single Patient, Selected Patients, All Patients
- All reports can be printed and downloaded as PDF

### 4.41 Patient Report Generation
- Patient Report includes patient information, all billing records, all treatment payments, all other payments
- Display Total Cost, Amount Paid, Balance, Payment Status for each transaction
- Display overall Total Cost, Amount Paid, Balance, Payment Status
- Receipt includes patient information, transaction details, payment date, payment method
- Treatment History includes all treatment records with diagnosis, treatment given, medicines dispensed, injections monitored
- Payment History includes all payments made by patient with payment date, payment method, amount

### 4.42 Lab Test Results Report Generation
- Lab Test Results Report includes patient details: name, patient ID, date of birth, phone
- Include laboratory name and branch information from lab settings
- Include report date and time
- Query all test results for selected patient from results/test_results Supabase table
- Display test results in table format with columns: Test Name, Result Value, Unit, Reference Range, Interpretation
- Interpretation values: Normal, High, Low, Critical
- Include authorized signature field (blank line with label)
- Include laboratory stamp placeholder (dashed box with label)
- Report accessible to Super Admin, Branch Admin, Receptionist
- Report filtered by selected branch
- Report can be printed and downloaded as PDF

### 4.43 Summary Report Generation
- Daily Revenue Report includes all billing records, treatment payments, other payments for current date
- Weekly Revenue Report includes all billing records, treatment payments, other payments for current week (Monday to Sunday)
- Monthly Revenue Report includes all billing records, treatment payments, other payments for current month
- Branch Revenue Report includes all billing records, treatment payments, other payments for selected branch with custom date range
- All summary reports display Total Cost, Amount Paid, Balance, Payment Status for each transaction
- All summary reports display overall Total Cost, Amount Paid, Balance, Payment Status
- All summary reports display summary statistics: total transactions, total revenue, total outstanding balance

### 4.44 Financial Report Data Sources
- Patient financial reports query data from existing Supabase tables: patients, bills, treatment_payments, other_payments
- Lab Test Results Report queries data from existing Supabase tables: results/test_results joined to patients
- Total Cost calculated from bills and treatment_payments tables
- Amount Paid calculated from bills and treatment_payments tables
- Balance calculated as (Total Cost - Amount Paid)
- Payment Status determined based on Balance value: Paid (Balance = 0), Partial (0 < Balance < Total Cost), Unpaid (Balance = Total Cost)

### 4.45 Inventory Management
- Inventory items categorized into: Kits, Reagents, Test Strips, Medicines, Consumables
- Each inventory item includes: Photo, Barcode/QR (optional), Name, Brand, Unit, Supplier, Buying Price, Selling Price, Batch Number, Expiry Date, Minimum Stock Level, Current Stock Quantity
- Unit options: Box, Bottle, Pack, Vial, Strip, Test, Piece
- Inventory items stored with branch_id
- Only Super Admin and Branch Admin can add, edit, delete inventory items
- Only Super Admin and Branch Admin can perform stock operations (add stock, remove stock, stock adjustment)
- Lab Staff, Receptionist, Viewer can view inventory stock levels but cannot edit stock quantities or prices

### 4.46 Stock Operations
- Add Stock: increase current stock quantity, record stock movement with type Added
- Remove Stock: decrease current stock quantity, record stock movement with type Removed, require reason (Damaged, Expired, Lost, Other)
- Stock Adjustment: set new stock quantity, record stock movement with type Adjusted, require reason
- All stock operations saved to stock movement history with branch_id
- Stock movement history includes: Date, Inventory Item Name, Movement Type, Quantity, Reason, Performed By, Branch Name

### 4.47 Automatic Stock Deduction with Transaction Integrity
- When laboratory test is performed, system automatically deducts stock quantity for consumables and reagents used in test
- When medicine is dispensed in treatment record, system automatically deducts medicine stock quantity
- Stock deduction recorded in stock movement history with type Used
- Stock deduction linked to patient_id and test_id or treatment_id
- Automatic inventory deduction happens in same database transaction as saving treatment record
- System reduces dispensed quantity from Pharmacy Inventory using exact medicine selected
- System updates remaining stock immediately
- System records every stock movement in Inventory Transactions table with: Medicine Name, Quantity Dispensed, Previous Stock, Remaining Stock, Date & Time, Patient Name, Treatment Payment ID, User who dispensed
- If inventory update fails, treatment record is not saved (transaction rollback)
- Dashboard, Drug Sales Report, Inventory Report, and Stock Alerts immediately reflect new stock balance
- No manual inventory adjustment required after dispensing medicines

### 4.48 Stock Alerts
- Low Stock Alert: triggered when current stock quantity falls below minimum stock level
- Expiry Alert: triggered when inventory item expiry date is within 30 days
- Out-of-Stock Warning: displayed before completing test or dispensing medicine if required inventory item is unavailable
- Dashboard displays low stock items count and expiring soon items count
- Low Stock Alert List displays all inventory items below minimum stock level
- Expiry Alert List displays all inventory items expiring within 30 days

### 4.49 Inventory Reports
- Inventory Report includes: header, report date, total inventory items, total stock value, all inventory items with details (Photo, Name, Category, Brand, Unit, Current Stock Quantity, Minimum Stock Level, Buying Price, Selling Price, Batch Number, Expiry Date, Supplier, Branch Name)
- Stock Usage Report displays stock usage for selected period and branch
- Inventory reports can be printed and exported as PDF and Excel
- All inventory reports filtered by selected branch
- All inventory reports reflect real-time stock balance after automatic inventory deduction

### 4.50 Inventory Photo Management
- Inventory item photos uploaded to Supabase Storage
- Photo displayed in inventory list, inventory dashboard, low stock alert list, expiry alert list
- Photo optional, default placeholder image used if no photo uploaded

## 5. Exceptions and Edge Cases

| Scenario | Handling |
|----------|----------|
| Login with invalid credentials | Display error message, allow retry |
| Duplicate phone number during patient registration | Allow registration, display warning |
| Order tests without selecting patient | Display error, require patient selection |
| Edit or delete non-existent record | Display error message |
| Delete patient with existing test orders | Display confirmation prompt with warning |
| Delete billing record with paid status | Display confirmation prompt with warning |
| Generate report for patient with no completed tests | Display message indicating no completed results available |
| Generate report for patient with only pending tests | Display message indicating no completed results available |
| Super Admin deletes test type with existing orders | Block deletion, display error |
| Search with no results | Display error message |
| User attempts to access role-based restricted feature | Deny access, display permission error |
| Edit result for pending test | Block operation, display error |
| Delete result changes test status | Test status reverts to pending |
| Filter with invalid date range | Display error, require valid date range |
| Lab Staff attempts to view financial data | Hide financial data, display laboratory statistics only |
| Generate report for selected period with no data | Display message indicating no data available |
| Export large dataset report | Process export in background, provide download link |
| Re-download archived report that no longer exists | Display error message |
| Select end date earlier than start date in date range report | Display error, require valid date range |
| Branch Admin attempts to access master patient reports and batch printing | Deny access, display permission error |
| Generate master patient report for selected period with no tested patients | Display message indicating no tested patients in selected period |
| Generate master patient report for patients with only pending tests | Exclude patients with only pending tests, display message if no completed results available |
| Print all reports for large number of patients | Process printing in background, display loading indicator |
| Download all reports as one PDF for large number of patients | Process PDF generation in background, provide download link |
| Laboratory Register filter for selected period with no data | Display message indicating no data for selected period |
| Export large dataset Laboratory Register | Process export in background, provide download link |
| Branch Admin attempts to access wallpaper management | Deny access, display permission error |
| Upload wallpaper with unsupported format | Display error, require JPG, PNG, or WebP format |
| Upload wallpaper exceeding size limit | Display error, require smaller file size |
| Remove wallpaper when no custom wallpaper set | Display message indicating no custom wallpaper to remove |
| Restore default wallpaper when already using default | Display message indicating already using default wallpaper |
| Apply wallpaper settings with invalid opacity value | Display error, require opacity between 10% and 100% |
| Load wallpaper settings when database connection fails | Display error, use default wallpaper |
| Save wallpaper settings when database connection fails | Display error, retry save operation |
| Upload wallpaper when Supabase Storage connection fails | Display error, retry upload operation |
| Delete wallpaper from Supabase Storage when file not found | Log warning, update database settings to null |
| Apply wallpaper instantly when React Context update fails | Display error, reload page to apply wallpaper |
| Approve result without selecting notification method | Allow approval without sending notifications |
| Send SMS with invalid phone number | Display error, require valid phone number |
| Send WhatsApp with invalid phone number | Display error, require valid phone number |
| SMS delivery fails via Beem Africa API | Record failed status, display error message |
| WhatsApp delivery fails | Record failed status, display error message |
| Attach PDF to WhatsApp when PDF generation fails | Display error, retry PDF generation |
| Send notification for patient with no completed results | Display error, require completed results |
| Manual SMS sending when patient has no phone number | Display error, require phone number |
| Manual WhatsApp sending when patient has no phone number | Display error, require phone number |
| View notification history with no notifications sent | Display message indicating no notifications sent |
| Search notification history with no results | Display message indicating no results found |
| Filter notification history with invalid date range | Display error, require valid date range |
| Beem Africa SMS API connection fails | Display error, retry sending |
| Beem Africa SMS API rate limit exceeded | Display error, retry after delay |
| Branch Admin attempts to access SMS and WhatsApp Settings | Deny access, display permission error |
| Super Admin saves API credentials with empty fields | Display error, require all fields |
| Test connection with invalid API credentials | Display connection failed message |
| Send test message when API credentials not configured | Display error, require API configuration |
| Retrieve SMS credit balance when API connection fails | Display error, retry balance retrieval |
| SMS credit balance below threshold | Display balance alert, notify super admin |
| Refresh SMS credit balance when API connection fails | Display error, retry refresh |
| View balance history with no data | Display message indicating no balance history |
| Branch Admin attempts to access Message Templates Management | Deny access, display permission error |
| Create template with empty fields | Display error, require all fields |
| Edit template with invalid placeholder syntax | Display error, require valid placeholder format |
| Delete default template | Block deletion, display error |
| Preview template with no sample data | Use default sample data for preview |
| Send notification using deleted template | Display error, require valid template |
| Replace placeholder with missing patient data | Use empty string or default value |
| View per-patient notification logs with no notifications | Display message indicating no notifications sent to this patient |
| Search per-patient notification logs with no results | Display message indicating no results found |
| Filter per-patient notification logs with invalid date range | Display error, require valid date range |
| Branch Admin attempts to access Branch Management | Deny access, display permission error |
| Super Admin creates branch with empty fields | Display error, require all fields |
| Super Admin deletes branch with existing records | Display confirmation prompt with warning |
| Branch Admin attempts to change branch selector | Block operation, display locked message |
| Super Admin selects All Branches option | Display data across all branches |
| Query data with null branch_id | Include records with null branch_id in results |
| Filter by branch when branch_id is null | Exclude records with null branch_id from filtered results |
| User assigned to deleted branch | Display error, require branch reassignment |
| Patient registered without branch selection | Display error, require branch selection |
| Test ordered without branch selection | Display error, require branch selection |
| Billing created without branch selection | Display error, require branch selection |
| Payment created without branch selection | Display error, require branch selection |
| Expense created without branch selection | Display error, require branch selection |
| Result entered without branch linkage | Use patient's branch_id for result record |
| Notification sent without branch linkage | Use patient's branch_id for notification record |
| Report generated for branch with no data | Display message indicating no data for selected branch |
| Export data for branch with no records | Display message indicating no records to export |
| Dashboard statistics for branch with no data | Display zero values for all statistics |
| Branch Admin views data from other branch | Deny access, display permission error |
| Super Admin changes user's branch assignment | Update user profile, refresh user's data view |
| User logs in after branch assignment change | Load data for new assigned branch |
| Add treatment record without selecting patient | Display error, require patient selection |
| Add treatment record with empty required fields | Display error, require all required fields |
| Edit treatment record for non-existent record | Display error message |
| Delete treatment record with pending injections | Display confirmation prompt with warning |
| Record injection given for non-existent injection record | Display error message |
| Record injection given when all injections already given | Display message indicating all injections already given |
| View treatment history for patient with no treatment records | Display message indicating no treatment records |
| Calculate remaining injections with zero total injections | Display 0 remaining injections |
| Auto-mark injection as Completed when not all injections given | Do not mark as Completed, display in progress status |
| View injection follow-up report with no pending injections | Display message indicating no pending injections |
| Filter injection follow-up report by overdue status with no overdue injections | Display message indicating no overdue injections |
| Lab Staff attempts to delete treatment record | Deny access, display permission error |
| Receptionist attempts to access patient treatment module | Deny access, display permission error |
| Branch Admin attempts to access Monthly Financial Analysis Dashboard for other branch | Deny access, display permission error |
| View Monthly Financial Analysis Dashboard for year with no data | Display zero values for all months |
| Export Monthly Financial Analysis report for year with no data | Display message indicating no data for selected year |
| Select year with no financial data | Display zero values for all months |
| View Monthly Financial Analysis Dashboard for branch with no data | Display zero values for all months |
| Export Monthly Financial Analysis report for branch with no data | Display message indicating no data for selected branch |
| Generate Revenue Trend Chart with no data | Display empty chart with message |
| Generate Expense Trend Chart with no data | Display empty chart with message |
| Generate Profit/Loss Trend Chart with no data | Display empty chart with message |
| Export large dataset Monthly Financial Analysis report | Process export in background, provide download link |
| Super Admin creates user without assigning branch | Display error, require branch assignment (except for Super Admin role) |
| Super Admin creates user with invalid role | Display error, require valid role selection |
| Branch Admin attempts to create user | Deny access, display permission error |
| Lab Staff attempts to create user | Deny access, display permission error |
| Super Admin deletes user with active sessions | Display confirmation prompt, log out user after deletion |
| User logs in with deleted account | Display error, deny access |
| Super Admin changes user's role | Update user profile, refresh user's permissions |
| User logs in after role change | Load dashboard and permissions based on new role |
| Branch Admin attempts to view all branches option | Hide All Branches option, lock to assigned branch |
| Lab Staff attempts to access billing module | Deny access, display permission error |
| Receptionist attempts to access result entry | Deny access, display permission error |
| Viewer attempts to edit or delete records | Deny access, display permission error |
| User with no assigned branch logs in | Display error, require branch assignment |
| Super Admin assigns user to non-existent branch | Display error, require valid branch selection |
| Dashboard displays pending injections with no pending injections | Display zero count |
| Dashboard displays missed doses with no missed doses | Display zero count |
| Dashboard displays outstanding debts with no debts | Display zero amount |
| Generate notification for missed injection when patient has no phone number | Display error, require phone number |
| View injection follow-up report for branch with no pending injections | Display message indicating no pending injections for selected branch |
| Calculate days overdue when next injection date is in future | Display 0 days overdue |
| Record injection given without updating next injection date | Display warning, require next injection date update |
| Lab Staff attempts to access Patient Financial Reports | Deny access, display permission error |
| Viewer attempts to access Patient Financial Reports | Deny access, display permission error |
| Generate patient report for patient with no billing records | Display message indicating no billing records available |
| Generate receipt for patient with no payments | Display message indicating no payments available |
| Generate treatment history for patient with no treatment records | Display message indicating no treatment records available |
| Generate payment history for patient with no payments | Display message indicating no payments available |
| Generate lab test results report for patient with no test results | Display message indicating no test results available |
| Generate daily revenue report for date with no transactions | Display message indicating no transactions for selected date |
| Generate weekly revenue report for week with no transactions | Display message indicating no transactions for selected week |
| Generate monthly revenue report for month with no transactions | Display message indicating no transactions for selected month |
| Generate branch revenue report for branch with no transactions | Display message indicating no transactions for selected branch |
| Print patient report without selecting patient | Display error, require patient selection |
| Download patient report PDF without selecting patient | Display error, require patient selection |
| Print lab test results report without selecting patient | Display error, require patient selection |
| Download lab test results report PDF without selecting patient | Display error, require patient selection |
| Print summary report without selecting report type | Display error, require report type selection |
| Download summary report PDF without selecting report type | Display error, require report type selection |
| Select multiple patients for printing when no patients selected | Display error, require patient selection |
| Print all patients report for branch with no patients | Display message indicating no patients for selected branch |
| Export large dataset patient financial report | Process export in background, provide download link |
| Generate patient report with invalid date range | Display error, require valid date range |
| Calculate balance with negative amount paid | Display error, require valid amount paid |
| Calculate balance with amount paid exceeding total cost | Display warning, mark as overpayment |
| Display payment status with zero total cost | Display payment status as N/A |
| Generate report for patient with mixed payment statuses | Display overall payment status based on total balance |
| Print patient report for patient with no financial data | Display message indicating no financial data available |
| Download patient report PDF for patient with no financial data | Display message indicating no financial data available |
| Print lab test results report for patient with no test results | Display message indicating no test results available |
| Download lab test results report PDF for patient with no test results | Display message indicating no test results available |
| Query test results from Supabase when database connection fails | Display error, retry query |
| Generate lab test results report with missing reference range data | Display N/A for missing reference range |
| Generate lab test results report with missing interpretation data | Display N/A for missing interpretation |
| Print lab test results report for large number of test results | Process printing in background, display loading indicator |
| Download lab test results report PDF for large number of test results | Process PDF generation in background, provide download link |
| Add inventory item without selecting category | Display error, require category selection |
| Add inventory item with empty required fields | Display error, require all required fields |
| Edit inventory item for non-existent record | Display error message |
| Delete inventory item with existing stock movements | Display confirmation prompt with warning |
| Lab Staff attempts to add inventory item | Deny access, display permission error |
| Lab Staff attempts to edit inventory item | Deny access, display permission error |
| Lab Staff attempts to delete inventory item | Deny access, display permission error |
| Receptionist attempts to add inventory item | Deny access, display permission error |
| Receptionist attempts to edit inventory item | Deny access, display permission error |
| Receptionist attempts to delete inventory item | Deny access, display permission error |
| Viewer attempts to add inventory item | Deny access, display permission error |
| Viewer attempts to edit inventory item | Deny access, display permission error |
| Viewer attempts to delete inventory item | Deny access, display permission error |
| Add stock without selecting inventory item | Display error, require inventory item selection |
| Add stock with zero or negative quantity | Display error, require positive quantity |
| Remove stock with quantity exceeding current stock | Display error, require quantity less than or equal to current stock |
| Remove stock without selecting reason | Display error, require reason selection |
| Stock adjustment with negative quantity | Display error, require non-negative quantity |
| Stock adjustment without entering reason | Display error, require reason |
| Lab Staff attempts to add stock | Deny access, display permission error |
| Lab Staff attempts to remove stock | Deny access, display permission error |
| Lab Staff attempts to adjust stock | Deny access, display permission error |
| Receptionist attempts to add stock | Deny access, display permission error |
| Receptionist attempts to remove stock | Deny access, display permission error |
| Receptionist attempts to adjust stock | Deny access, display permission error |
| Viewer attempts to add stock | Deny access, display permission error |
| Viewer attempts to remove stock | Deny access, display permission error |
| Viewer attempts to adjust stock | Deny access, display permission error |
| Order test requiring consumables when consumables are out of stock | Display out-of-stock warning, block test order |
| Dispense medicine when medicine is out of stock | Display out-of-stock warning, block medicine dispensing |
| Enter test result requiring reagents when reagents are out of stock | Display out-of-stock warning, block result entry |
| Automatic stock deduction when current stock is zero | Display error, block operation |
| Automatic stock deduction when current stock is insufficient | Display error, block operation |
| Dispense medicine with quantity exceeding available stock | Display insufficient stock error, prevent dispensing |
| Save treatment record when inventory update fails | Rollback transaction, display error, treatment record not saved |
| View low stock alert list with no low stock items | Display message indicating no low stock items |
| View expiry alert list with no expiring items | Display message indicating no expiring items |
| Dashboard displays low stock items count when no low stock items | Display zero count |
| Dashboard displays expiring soon items count when no expiring items | Display zero count |
| Generate inventory report for branch with no inventory items | Display message indicating no inventory items for selected branch |
| Export inventory report for branch with no inventory items | Display message indicating no inventory items to export |
| Generate stock usage report for period with no stock movements | Display message indicating no stock movements for selected period |
| Upload inventory item photo with unsupported format | Display error, require JPG, PNG, or WebP format |
| Upload inventory item photo exceeding size limit | Display error, require smaller file size |
| Upload inventory item photo when Supabase Storage connection fails | Display error, retry upload operation |
| Delete inventory item photo from Supabase Storage when file not found | Log warning, use default placeholder image |
| View inventory list with no inventory items | Display message indicating no inventory items |
| Search inventory with no results | Display message indicating no results found |
| Filter inventory by category with no items in category | Display message indicating no items in selected category |
| Filter inventory by expiry date range with no items expiring in range | Display message indicating no items expiring in selected range |
| Calculate total stock value when buying price is zero | Display zero value |
| Calculate total stock value when current stock quantity is zero | Display zero value |
| View stock movement history with no movements | Display message indicating no stock movements |
| Search stock movement history with no results | Display message indicating no results found |
| Filter stock movement history by movement type with no movements of that type | Display message indicating no movements of selected type |
| Export large dataset inventory report | Process export in background, provide download link |
| Export large dataset stock usage report | Process export in background, provide download link |
| Dashboard does not reflect new stock balance after automatic deduction | Display error, refresh dashboard data |
| Inventory report does not reflect new stock balance after automatic deduction | Display error, regenerate inventory report |
| Stock alerts do not reflect new stock balance after automatic deduction | Display error, refresh stock alerts |

## 6. Acceptance Criteria

1. Super Admin logs into system, views redesigned dashboard with branch selector (All Branches option available)
2. Dashboard displays new cards: Patients Under Treatment, Patients With Pending Injections, Patients With Missed Doses, Outstanding Debts, Today's Revenue, Monthly Revenue, Today's Profit, Monthly Profit, Low Stock Items, Expiring Soon Items
3. Super Admin selects specific branch from dashboard branch selector, dashboard statistics update to show data for selected branch only
4. Super Admin selects All Branches option, dashboard statistics update to show data across all branches
5. Branch Admin logs into system, views dashboard with branch selector locked to assigned branch, sees role badge and branch name
6. Lab Staff logs into system, views dashboard with branch selector locked to assigned branch, sees role badge and branch name
7. Lab Staff registers new patient, branch selector pre-filled with assigned branch and locked
8. Super Admin registers new patient, selects branch from branch selector dropdown
9. System saves patient record with branch_id automatically tagged from user profile
10. Lab Staff views patient list, sees only patients from assigned branch
11. Super Admin views patient list, selects All Branches option, sees patients from all branches
12. Lab Staff orders tests for patient, branch selector pre-filled with assigned branch and locked
13. Super Admin orders tests for patient, selects branch from branch selector dropdown
14. System checks inventory stock availability for tests requiring consumables or reagents
15. System displays out-of-stock warning if required inventory items are unavailable
16. System saves test order with branch_id automatically tagged from user profile
17. Branch Admin views billing list, sees only billing records from assigned branch
18. Super Admin views billing list, selects specific branch, sees billing records for selected branch only
19. Lab Staff accesses Patient Treatment & Payment module, sees treatment list for assigned branch
20. Lab Staff clicks New Patient Treatment & Payment, selects patient from patient list
21. Lab Staff enters Patient Treatment Information: Diagnosis, Treatment Given, Clinical Notes, Patient Phone Number
22. Lab Staff adds medicine in Medicine Dispensing section, Medicine Name dropdown populated from inventory items with category Medicines
23. System displays current available stock quantity next to medicine name
24. System checks inventory stock availability for selected medicine in real time
25. System displays out-of-stock warning if medicine is unavailable
26. Lab Staff enters medicine quantity exceeding available stock, system displays insufficient stock error
27. System prevents dispensing more than available stock
28. Lab Staff enters medicine details: Quantity, Dose per Time, Frequency, Duration (Days), Total Doses Required, Route
29. Lab Staff adds multiple medicines using Add Medicine button
30. Lab Staff adds injection in Injection Monitoring section: Injection Name, Total Injections Prescribed, Injections Given, Remaining Injections, Next Injection Date, Completion Status
31. Lab Staff adds multiple injections using Add Injection button
32. Lab Staff enters Payment Information: Total Cost, Amount Paid, Balance, Payment Status
33. System auto-calculates Balance as (Total Cost - Amount Paid)
34. System auto-calculates Remaining Injections as (Total Injections Prescribed - Injections Given)
35. System auto-calculates Completion Status (Completed when Remaining Injections = 0)
36. Lab Staff clicks Save Record button
37. System performs automatic inventory deduction in same database transaction
38. System reduces dispensed quantity from Pharmacy Inventory using exact medicine selected
39. System updates remaining stock immediately
40. System records stock movement in Inventory Transactions table with: Medicine Name, Quantity Dispensed, Previous Stock, Remaining Stock, Date & Time, Patient Name, Treatment Payment ID, User who dispensed
41. System saves treatment record with branch_id automatically tagged from user profile
42. System displays success confirmation
43. If inventory update fails, system rolls back transaction and treatment record is not saved
44. System displays error message if inventory update fails
45. Lab Staff views treatment list, sees all treatment records for assigned branch
46. Lab Staff edits existing treatment record, updates treatment information
47. System saves updated treatment record
48. Super Admin deletes treatment record, receives confirmation prompt
49. Lab Staff attempts to delete treatment record, receives permission error
50. Lab Staff accesses Injection Follow-up Report, views all patients with pending injections for assigned branch
51. Injection Follow-up Report displays: Patient Name, Patient Phone Number, Injection Name, Total Injections Prescribed, Injections Given, Remaining Injections, Next Injection Date, Days Overdue, Branch Name
52. System auto-calculates Days Overdue as (current date - next injection date, if positive)
53. System displays alert for overdue injections
54. Lab Staff records injection given, system updates Injections Given count
55. System auto-updates Remaining Injections and Completion Status
56. Dashboard displays Patients With Pending Injections count
57. Dashboard displays Patients With Missed Doses count
58. Dashboard displays Low Stock Items count
59. Dashboard displays Expiring Soon Items count
60. Dashboard immediately reflects new stock balance after automatic inventory deduction
61. System generates notification if patient misses scheduled injection
62. Lab Staff views patient details, sees Treatment History section with all treatment records
63. Lab Staff views patient details, sees medicine dispensing records and injection monitoring records
64. Super Admin accesses Patient Notification Center, selects branch from branch selector, views notifications for selected branch
65. Branch Admin accesses Patient Notification Center, views notifications only for assigned branch
66. Super Admin accesses Advanced Reports and Analysis, selects branch from branch selector, Laboratory Register table updates to show data for selected branch
67. Super Admin exports Laboratory Register as PDF, PDF includes data for selected branch only
68. Super Admin exports Laboratory Register as Excel, Excel includes data for selected branch only
69. Lab Staff accesses Advanced Reports and Analysis, views Laboratory Register for assigned branch only
70. Super Admin accesses Master Patient Reports and Batch Printing, selects branch from branch selector
71. System displays patient registration summary table for selected branch
72. Super Admin downloads all reports as one PDF, PDF includes patients from selected branch only
73. Branch Admin attempts to access Master Patient Reports and Batch Printing, receives permission error
74. Super Admin accesses Branch Management, views list of all branches
75. Super Admin creates new branch, enters branch information, saves branch record
76. Super Admin edits existing branch, updates branch information
77. Super Admin deletes branch, receives confirmation prompt
78. Branch Admin attempts to access Branch Management, receives permission error
79. Super Admin accesses User Management, creates new user, assigns role (super_admin/branch_admin/technician/receptionist/viewer) and branch
80. Super Admin edits existing user, changes role and branch assignment
81. Super Admin deletes user, receives confirmation prompt
82. User logs in after branch assignment change, views data for new assigned branch
83. Super Admin queries data with null branch_id, system includes records with null branch_id in results
84. Super Admin filters data by specific branch, system excludes records with null branch_id from filtered results
85. Branch Admin attempts to change branch selector, system blocks operation and displays locked message
86. Super Admin generates PDF report for patient, report includes branch name
87. Super Admin views dashboard statistics for specific branch, statistics show data for selected branch only
88. Super Admin views dashboard statistics for all branches, statistics show aggregated data across all branches
89. Branch Admin views dashboard statistics, statistics show data for assigned branch only
90. Super Admin exports patient registration summary as Excel, Excel includes branch name column
91. Super Admin exports patient registration summary as CSV, CSV includes branch name column
92. Super Admin views report archive, selects branch from branch selector, views archived reports for selected branch
93. Branch Admin views report archive, views archived reports for assigned branch only
94. Super Admin re-downloads archived report, report includes data for original branch
95. System maintains backward compatibility with existing records without branch_id
96. Super Admin accesses Monthly Financial Analysis Dashboard, selects year from year selector
97. Super Admin selects branch from branch selector (Main Branch, Individual Branch, All Branches Combined)
98. System displays Monthly Summary Table with 12 rows (January to December) showing Total Revenue, Total Expenses, Net Profit/Loss, Number of Patients, Number of Tests Performed
99. System displays Annual Summary Table with totals across all 12 months
100. System displays Revenue Trend Chart showing monthly revenue trend
101. System displays Expense Trend Chart showing monthly expense trend
102. System displays Profit/Loss Trend Chart showing monthly profit/loss trend
103. Super Admin exports Monthly Financial Analysis report as PDF, PDF includes Monthly Summary Table, Annual Summary Table, and Trend Charts
104. Super Admin exports Monthly Financial Analysis report as Excel, Excel includes Monthly Summary Table and Annual Summary Table
105. Super Admin exports Monthly Financial Analysis report as CSV, CSV includes Monthly Summary Table and Annual Summary Table
106. Branch Admin accesses Monthly Financial Analysis Dashboard, branch selector locked to assigned branch
107. Branch Admin views Monthly Financial Analysis Dashboard for assigned branch, sees financial data for assigned branch only
108. Lab Staff attempts to access Monthly Financial Analysis Dashboard, receives permission error
109. Lab Staff attempts to access billing module, receives permission error
110. Receptionist attempts to access result entry, receives permission error
111. Receptionist attempts to access patient treatment module, receives permission error
112. Viewer attempts to edit patient record, receives permission error
113. Super Admin creates user with branch_admin role, assigns branch
114. Branch Admin logs in, sees role badge Branch Admin and assigned branch name
115. Branch Admin accesses financial reports for assigned branch
116. Branch Admin attempts to access User Management, receives permission error
117. Branch Admin attempts to access Branches management, receives permission error
118. Branch Admin attempts to access Test Price Management, receives permission error
119. Branch Admin attempts to access Wallpaper Management, receives permission error
120. Branch Admin attempts to access SMS/WhatsApp Settings, receives permission error
121. Branch Admin attempts to access Message Templates Management, receives permission error
122. Sidebar navigation hides financial/branch management items for Branch Admin
123. Sidebar navigation hides billing, payments, expenses items for Lab Staff
124. Sidebar navigation hides patient treatment module for Receptionist
125. Dashboard displays Today's Revenue for selected branch
126. Dashboard displays Monthly Revenue for selected branch
127. Dashboard displays Today's Profit for selected branch
128. Dashboard displays Monthly Profit for selected branch
129. Dashboard displays Outstanding Debts for selected branch
130. Super Admin accesses Patient Financial Reports page from sidebar
131. Patient Financial Reports page displays branch selector dropdown
132. Patient Financial Reports page displays patient selector dropdown
133. Patient Financial Reports page displays Individual Patient Reports section and Summary Reports section
134. Super Admin selects patient from patient selector, clicks Print Patient Report button
135. System generates full financial summary for selected patient including patient information, all billing records, all treatment payments, all other payments
136. Patient Report displays Total Cost, Amount Paid, Balance, Payment Status for each transaction
137. Patient Report displays overall Total Cost, Amount Paid, Balance, Payment Status
138. System triggers browser print dialog for Patient Report
139. Super Admin clicks Download Patient Report PDF button, system generates PDF file and provides download option
140. Super Admin clicks Print Receipt button, system generates payment receipt for selected patient
141. Receipt displays patient information, transaction details, payment date, payment method, Total Cost, Amount Paid, Balance, Payment Status
142. System triggers browser print dialog for Receipt
143. Super Admin clicks Download Receipt PDF button, system generates PDF file and provides download option
144. Super Admin clicks Print Treatment History button, system generates treatment history report for selected patient
145. Treatment History displays all treatment records with diagnosis, treatment given, medicines dispensed, injections monitored
146. Treatment History displays Total Cost, Amount Paid, Balance, Payment Status for each treatment
147. Treatment History displays overall Total Cost, Amount Paid, Balance, Payment Status
148. System triggers browser print dialog for Treatment History
149. Super Admin clicks Download Treatment History PDF button, system generates PDF file and provides download option
150. Super Admin clicks Print Payment History button, system generates payment history report for selected patient
151. Payment History displays all payments made by patient with payment date, payment method, amount
152. Payment History displays Total Cost, Amount Paid, Balance, Payment Status for each payment
153. Payment History displays overall Total Cost, Amount Paid, Balance, Payment Status
154. System triggers browser print dialog for Payment History
155. Super Admin clicks Download Payment History PDF button, system generates PDF file and provides download option
156. Super Admin clicks Print Lab Test Results Report button, system generates lab test results report for selected patient
157. Lab Test Results Report displays patient details: name, patient ID, date of birth, phone
158. Lab Test Results Report displays laboratory name and branch information
159. Lab Test Results Report displays report date and time
160. Lab Test Results Report displays all test results for patient in table format with columns: Test Name, Result Value, Unit, Reference Range, Interpretation
161. Lab Test Results Report displays Interpretation values: Normal, High, Low, Critical
162. Lab Test Results Report includes authorized signature field (blank line with label)
163. Lab Test Results Report includes laboratory stamp placeholder (dashed box with label)
164. System triggers browser print dialog for Lab Test Results Report
165. Super Admin clicks Download Lab Test Results Report PDF button, system generates PDF file and provides download option
166. Super Admin selects printing scope: Selected Patients, system displays patient multi-select dropdown
167. Super Admin selects multiple patients, clicks Print Patient Report button
168. System generates patient reports for all selected patients
169. Super Admin selects printing scope: All Patients, clicks Print Patient Report button
170. System generates patient reports for all patients in selected branch
171. Super Admin clicks Daily Revenue Report button in Summary Reports section
172. System generates revenue report for current date including all billing records, treatment payments, other payments for selected branch
173. Daily Revenue Report displays Total Cost, Amount Paid, Balance, Payment Status for each transaction
174. Daily Revenue Report displays overall Total Cost, Amount Paid, Balance, Payment Status
175. Daily Revenue Report displays summary statistics: total transactions, total revenue, total outstanding balance
176. System triggers browser print dialog for Daily Revenue Report
177. Super Admin clicks Download Daily Revenue Report PDF button, system generates PDF file and provides download option
178. Super Admin clicks Weekly Revenue Report button, system generates revenue report for current week (Monday to Sunday)
179. Weekly Revenue Report displays same content structure as Daily Revenue Report
180. Super Admin clicks Monthly Revenue Report button, system generates revenue report for current month
181. Monthly Revenue Report displays same content structure as Daily Revenue Report
182. Super Admin clicks Branch Revenue Report button, system displays custom date range selector
183. Super Admin selects custom date range, system generates revenue report for selected branch and date range
184. Branch Revenue Report displays same content structure as Daily Revenue Report
185. Branch Admin accesses Patient Financial Reports page, branch selector locked to assigned branch
186. Branch Admin views patient financial reports for assigned branch only
187. Receptionist accesses Patient Financial Reports page, branch selector locked to assigned branch
188. Receptionist views patient financial reports for assigned branch only
189. Lab Staff attempts to access Patient Financial Reports page, receives permission error
190. Viewer attempts to access Patient Financial Reports page, receives permission error
191. Super Admin generates patient report for patient with no billing records, system displays message indicating no billing records available
192. Super Admin generates lab test results report for patient with no test results, system displays message indicating no test results available
193. Super Admin generates daily revenue report for date with no transactions, system displays message indicating no transactions for selected date
194. System calculates Balance as (Total Cost - Amount Paid) for all financial reports
195. System determines Payment Status based on Balance value: Paid (Balance = 0), Partial (0 < Balance < Total Cost), Unpaid (Balance = Total Cost)
196. All patient financial reports filtered by selected branch
197. Super Admin selects All Branches option, views patient financial reports across all branches
198. System queries test results from results/test_results Supabase table joined to selected patient
199. Lab Test Results Report displays test results with correct interpretation values
200. Super Admin accesses Inventory & Stock Management module from sidebar
201. Inventory Dashboard displays branch selector dropdown
202. Inventory Dashboard displays inventory summary cards: Total Inventory Items, Total Stock Value, Low Stock Items Count, Expiring Soon Items Count, Out of Stock Items Count
203. Inventory Dashboard displays quick access buttons: Add Inventory Item, Add Stock, View Low Stock Alerts, View Expiry Alerts
204. Inventory Dashboard displays recent stock movements table
205. Inventory Dashboard immediately reflects new stock balance after automatic inventory deduction
206. Super Admin clicks Add Inventory Item button
207. System displays Add Inventory Item form with branch selector dropdown
208. Super Admin enters inventory item information: Photo (image upload), Barcode/QR (optional), Name, Brand, Category (Kits/Reagents/Test Strips/Medicines/Consumables), Unit (Box/Bottle/Pack/Vial/Strip/Test/Piece), Supplier, Buying Price, Selling Price, Batch Number, Expiry Date, Minimum Stock Level, Current Stock Quantity
209. System saves inventory item record to database with branch_id
210. System displays success confirmation
211. Super Admin views Inventory List, sees all inventory items for selected branch
212. Inventory List displays: Photo, Name, Category, Brand, Unit, Current Stock Quantity, Minimum Stock Level, Buying Price, Selling Price, Batch Number, Expiry Date, Supplier, Branch Name
213. Inventory List displays stock status indicator (In Stock, Low Stock, Out of Stock)
214. Inventory List immediately reflects new stock balance after automatic inventory deduction
215. Super Admin searches inventory by name, brand, batch number, or supplier
216. Super Admin filters inventory by category, expiry date range, stock status
217. Super Admin clicks Edit button for inventory item
218. System loads existing inventory item details
219. Super Admin modifies inventory item information
220. System updates inventory item record in database
221. System displays success confirmation
222. Super Admin clicks Delete button for inventory item
223. System displays confirmation prompt
224. System deletes inventory item record from database
225. System displays success confirmation
226. Super Admin clicks Add Stock button for inventory item
227. System displays Add Stock form with current stock quantity
228. Super Admin enters quantity to add, batch number (optional), expiry date (optional)
229. System saves stock addition record to stock movement history with branch_id
230. System updates current stock quantity in inventory item record
231. System displays success confirmation
232. Super Admin clicks Remove Stock button for inventory item
233. System displays Remove Stock form with current stock quantity
234. Super Admin enters quantity to remove, selects reason (Damaged/Expired/Lost/Other)
235. System saves stock removal record to stock movement history with branch_id
236. System updates current stock quantity in inventory item record
237. System displays success confirmation
238. Super Admin clicks Stock Adjustment button for inventory item
239. System displays Stock Adjustment form with current stock quantity
240. Super Admin enters new stock quantity, enters reason for adjustment
241. System saves stock adjustment record to stock movement history with branch_id
242. System updates current stock quantity in inventory item record
243. System displays success confirmation
244. Lab Staff orders test requiring consumables
245. System checks inventory stock availability for required consumables
246. System displays out-of-stock warning if consumables are unavailable
247. System blocks test order if consumables are out of stock
248. Lab Staff enters test result requiring reagents
249. System checks inventory stock availability for required reagents
250. System displays out-of-stock warning if reagents are unavailable
251. System blocks result entry if reagents are out of stock
252. System automatically deducts inventory stock quantity for consumables and reagents used in test
253. System records stock deduction in stock movement history with type Used
254. Lab Staff dispenses medicine in treatment record
255. System checks inventory stock availability for selected medicine
256. System displays out-of-stock warning if medicine is unavailable
257. System blocks medicine dispensing if medicine is out of stock
258. System automatically deducts medicine stock quantity when treatment record is saved
259. System records stock deduction in stock movement history with type Used
260. System records stock movement in Inventory Transactions table with: Medicine Name, Quantity Dispensed, Previous Stock, Remaining Stock, Date & Time, Patient Name, Treatment Payment ID, User who dispensed
261. Super Admin views Stock Movement History
262. Stock Movement History displays: Date, Inventory Item Name, Movement Type (Added/Used/Removed/Adjusted/Expired), Quantity, Reason, Performed By, Branch Name
263. Stock Movement History includes automatic inventory deduction records with movement type Used
264. Super Admin searches stock movement history by inventory item name or performed by user
265. Super Admin filters stock movement history by movement type, date range
266. Super Admin exports stock movement history to PDF and Excel
267. Super Admin views Low Stock Alert List
268. Low Stock Alert List displays all inventory items with current stock quantity below minimum stock level
269. Low Stock Alert List displays: Photo, Name, Category, Current Stock Quantity, Minimum Stock Level, Difference, Branch Name
270. Low Stock Alert List immediately reflects new stock balance after automatic inventory deduction
271. Super Admin clicks Add Stock action for low stock item
272. System displays Add Stock form
273. Super Admin views Expiry Alert List
274. Expiry Alert List displays all inventory items expiring within 30 days
275. Expiry Alert List displays: Photo, Name, Category, Batch Number, Expiry Date, Days Until Expiry, Current Stock Quantity, Branch Name
276. Super Admin clicks Remove Stock action for expired item
277. System displays Remove Stock form
278. Super Admin clicks Print Inventory Report button
279. System generates inventory report for selected branch including: header, report date, total inventory items, total stock value, all inventory items with details
280. System triggers browser print dialog
281. Inventory Report immediately reflects new stock balance after automatic inventory deduction
282. Super Admin clicks Download Inventory Report PDF button
283. System generates PDF file of inventory report
284. System provides PDF download option
285. Inventory Report PDF immediately reflects new stock balance after automatic inventory deduction
286. Super Admin clicks Export Inventory Report Excel button
287. System exports inventory list as Excel (XLSX) format filtered by selected branch
288. System provides download option
289. Inventory Report Excel immediately reflects new stock balance after automatic inventory deduction
290. Super Admin views Stock Usage Report
291. Stock Usage Report displays stock usage for selected period and branch
292. Stock Usage Report displays: Inventory Item Name, Category, Total Used Quantity, Usage Date Range, Branch Name
293. Stock Usage Report includes automatic inventory deduction records
294. Super Admin filters stock usage report by date range and category
295. Super Admin exports stock usage report to PDF and Excel
296. Dashboard displays Low Stock Items count
297. Dashboard displays Expiring Soon Items count
298. Lab Staff views Inventory List, sees inventory stock levels for assigned branch
299. Lab Staff attempts to add inventory item, receives permission error
300. Lab Staff attempts to edit inventory item, receives permission error
301. Lab Staff attempts to delete inventory item, receives permission error
302. Lab Staff attempts to add stock, receives permission error
303. Lab Staff attempts to remove stock, receives permission error
304. Lab Staff attempts to adjust stock, receives permission error
305. Receptionist views Inventory List, sees inventory stock levels for assigned branch
306. Receptionist attempts to add inventory item, receives permission error
307. Receptionist attempts to edit inventory item, receives permission error
308. Receptionist attempts to delete inventory item, receives permission error
309. Receptionist attempts to add stock, receives permission error
310. Receptionist attempts to remove stock, receives permission error
311. Receptionist attempts to adjust stock, receives permission error
312. Viewer views Inventory List, sees inventory stock levels for assigned branch
313. Viewer attempts to add inventory item, receives permission error
314. Viewer attempts to edit inventory item, receives permission error
315. Viewer attempts to delete inventory item, receives permission error
316. Viewer attempts to add stock, receives permission error
317. Viewer attempts to remove stock, receives permission error
318. Viewer attempts to adjust stock, receives permission error
319. Branch Admin accesses Inventory & Stock Management module
320. Branch Admin views inventory items for assigned branch only
321. Branch Admin adds inventory item for assigned branch
322. Branch Admin edits inventory item for assigned branch
323. Branch Admin deletes inventory item for assigned branch
324. Branch Admin adds stock for inventory item in assigned branch
325. Branch Admin removes stock for inventory item in assigned branch
326. Branch Admin adjusts stock for inventory item in assigned branch
327. Branch Admin views stock movement history for assigned branch
328. Branch Admin views low stock alert list for assigned branch
329. Branch Admin views expiry alert list for assigned branch
330. Branch Admin generates inventory reports for assigned branch
331. System calculates Total Stock Value as Sum of (Current Stock Quantity × Buying Price) for all inventory items
332. System displays Total Stock Value on Inventory Dashboard
333. System runs lint and fixes all errors
334. No manual inventory adjustment required after dispensing medicines
335. Drug Sales Report immediately reflects new stock balance after automatic inventory deduction
336. Stock Alerts immediately reflect new stock balance after automatic inventory deduction

## 7. Out of Scope for This Release

- Patient appointment scheduling
- Integration with external laboratory equipment
- Payment processing integration
- Multi-language support
- Patient self-service portal
- Audit logs and activity tracking
- Data export to external formats (beyond PDF, Excel, CSV)
- Advanced analytics and reporting dashboards (beyond current modules)
- Barcode or QR code generation for patient identification
- Integration with accounting software
- Automatic backup and recovery functionality
- Real-time report generation notifications
- Scheduled automatic report generation
- Report sharing via email or link
- Custom report templates
- Data visualization beyond monthly statistics charts
- Bulk edit or delete of patient records
- Automatic report archiving based on retention policy
- Report version control and change tracking
- Custom report filters beyond period selection and branch filtering
- Integration with external reporting tools
- Wallpaper animation or video backgrounds
- Wallpaper scheduling (auto-change based on time or date)
- Multiple wallpaper themes or presets
- Wallpaper blur or filter effects (beyond opacity and dark overlay)
- Wallpaper position adjustment (center, stretch, tile, etc.)
- Wallpaper history or version control
- Wallpaper sharing between users
- Wallpaper approval workflow
- Wallpaper usage analytics
- Email notifications to patients
- SMS notifications via other providers (beyond Beem Africa)
- WhatsApp Business API integration (beyond basic configuration)
- Notification scheduling (send at specific time)
- Notification templates customization by technician
- Notification delivery retry mechanism
- Notification cost tracking and billing
- Notification analytics dashboard (beyond basic statistics)
- Notification preferences per patient
- Notification opt-out functionality
- Notification delivery reports export
- Integration with other messaging platforms (Telegram, Viber, etc.)
- Automated notification reminders
- Notification A/B testing
- Notification personalization beyond patient name
- SMS credit auto-recharge
- SMS credit purchase integration
- SMS credit usage alerts via email or SMS
- Multi-user SMS credit allocation
- SMS credit usage reports by user or department
- Message template approval workflow
- Message template version control
- Message template usage analytics
- Message template sharing between users
- Message template categories or tags
- Message template search and filter
- Message template import/export
- Message template scheduling
- Message template A/B testing
- Per-patient notification preferences
- Per-patient notification opt-out
- Per-patient notification delivery reports export
- Per-patient notification analytics
- Per-patient notification reminders
- Per-patient notification scheduling
- Branch hierarchy or multi-level branch structure
- Branch-specific pricing or test configurations
- Branch performance comparison reports
- Branch-to-branch data transfer or sharing
- Branch-specific user roles or permissions (beyond current RBAC)
- Branch consolidation or merging functionality
- Branch-specific wallpapers or branding
- Branch-specific notification templates
- Branch-specific API credentials
- Automatic branch assignment based on user location
- Branch capacity management
- Branch resource allocation
- Branch-specific equipment tracking
- Medicine expiry date tracking (beyond inventory expiry alerts)
- Medicine supplier management (beyond supplier field in inventory)
- Medicine purchase orders
- Medicine batch tracking (beyond batch number field in inventory)
- Medicine barcode scanning
- Medicine prescription integration
- Medicine interaction warnings
- Medicine allergy alerts
- Medicine dosage calculation based on patient weight or age
- Medicine administration reminders
- Medicine refill notifications
- Medicine usage analytics (beyond stock usage report)
- Medicine cost tracking (beyond buying/selling price in inventory)
- Multi-year financial comparison charts
- Financial forecasting and projections
- Budget planning and tracking
- Financial KPI dashboards
- Financial alerts and notifications
- Financial data drill-down by category or department
- Financial data comparison between branches
- Financial data export to accounting software
- Financial audit trail
- Financial report scheduling and automation
- Role hierarchy or custom role creation
- Permission granularity beyond current role definitions
- User activity logs and audit trails
- User session management and timeout
- Password reset and recovery functionality
- Two-factor authentication (2FA)
- Single sign-on (SSO) integration
- User profile customization
- User preferences and settings
- User notification preferences
- User dashboard customization
- User role change history
- User branch assignment history
- Automatic injection reminder notifications via SMS or WhatsApp
- Injection scheduling calendar view
- Injection history export
- Injection statistics and analytics
- Treatment plan templates
- Treatment protocol management
- Clinical decision support
- Drug interaction checking
- Allergy management
- Vital signs tracking
- Patient progress notes
- Treatment outcome tracking
- Clinical audit reports
- Treatment cost analysis
- Insurance claim integration
- Prescription printing
- E-prescription integration
- Pharmacy integration
- Lab test ordering from treatment module
- Imaging integration
- Referral management
- Follow-up appointment scheduling from treatment module
- Patient education materials
- Treatment consent forms
- Clinical pathways
- Quality metrics tracking
- Adverse event reporting
- Clinical research data collection
- Telemedicine integration
- Mobile app for patients
- Patient portal for treatment history
- Wearable device integration
- Remote patient monitoring
- AI-powered treatment recommendations
- Predictive analytics for treatment outcomes
- Natural language processing for clinical notes
- Voice-to-text for clinical documentation
- Automated coding and billing from treatment records
- Integration with electronic health records (EHR) systems
- HIPAA compliance features
- Data anonymization for research
- Clinical trial management
- Genomic data integration
- Personalized medicine recommendations
- Population health management
- Care coordination tools
- Social determinants of health tracking
- Patient engagement tools
- Health literacy assessment
- Cultural competency tools
- Language translation services
- Accessibility features for patients with disabilities
- Financial report customization beyond current templates
- Financial report scheduling and automation
- Financial report email distribution
- Financial report access control beyond role-based permissions
- Financial report version control
- Financial report approval workflow
- Financial report audit trail
- Financial report data validation
- Financial report reconciliation
- Financial report variance analysis
- Financial report trend analysis
- Financial report forecasting
- Financial report budgeting
- Financial report cost allocation
- Financial report profitability analysis
- Financial report cash flow analysis
- Financial report accounts receivable aging
- Financial report accounts payable aging
- Financial report bad debt analysis
- Financial report collection rate analysis
- Financial report payment method analysis
- Financial report payer mix analysis
- Financial report service line analysis
- Financial report provider productivity analysis
- Financial report patient volume analysis
- Financial report revenue cycle metrics
- Financial report key performance indicators (KPIs)
- Financial report benchmarking
- Financial report dashboard widgets
- Financial report drill-down capabilities
- Financial report data export to business intelligence tools
- Financial report integration with accounting software
- Financial report integration with ERP systems
- Financial report integration with CRM systems
- Financial report integration with payroll systems
- Financial report integration with procurement systems
- Financial report integration with supply chain systems
- Financial report integration with asset management systems
- Financial report integration with facilities management systems
- Financial report integration with human resources systems
- Financial report integration with time and attendance systems
- Financial report integration with project management systems
- Financial report integration with contract management systems
- Financial report integration with vendor management systems
- Inventory forecasting and demand planning
- Inventory reorder point calculation
- Automatic purchase order generation
- Supplier performance tracking
- Inventory cost analysis
- Inventory turnover rate calculation
- Inventory aging report
- Inventory valuation methods (FIFO, LIFO, Weighted Average)
- Inventory cycle counting
- Inventory physical count reconciliation
- Inventory transfer between branches
- Inventory consignment management
- Inventory lot tracking
- Inventory serial number tracking
- Inventory warranty tracking
- Inventory maintenance scheduling
- Inventory calibration tracking
- Inventory quality control
- Inventory compliance tracking
- Inventory audit trail
- Inventory integration with procurement systems
- Inventory integration with accounting systems
- Inventory integration with supplier systems
- Inventory barcode scanning for stock operations
- Inventory QR code scanning for stock operations
- Inventory RFID tracking
- Inventory mobile app for stock operations
- Inventory real-time synchronization across branches
- Inventory predictive analytics
- Inventory AI-powered recommendations
- Inventory automated alerts via email or SMS
- Inventory dashboard customization
- Inventory report customization
- Inventory data export to external systems
- Inventory integration with laboratory equipment
- Inventory integration with pharmacy systems
- Inventory integration with supply chain management systems