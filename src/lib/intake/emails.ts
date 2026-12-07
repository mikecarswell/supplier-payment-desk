import type { InboundEmail } from "./types";

// The shared vendor-maintenance mailbox the intake agent watches.
export const VENDOR_INBOX = "vendors@meridian-ap.example";

// Demo emails. The first five load into the inbox; the rest arrive with "Simulate new email".
export const SAMPLE_EMAILS: InboundEmail[] = [
  {
    id: "em-01",
    from: "sara.lopez@meridianfoods.example",
    fromName: "Sara Lopez (Purchasing)",
    subject: "New vendor setup: Greenfield Produce Co",
    receivedAt: "8:02 AM",
    body: `Hi AP team,

Please set up Greenfield Produce Co as a new vendor. We signed them for organic leafy greens for the Denver DC starting next month. Their details from the onboarding form:

Legal name: Greenfield Produce Company LLC
EIN: 84-3920117
Remit to: 4410 Valley Farm Rd, Greeley, CO 80631
AR contact: Maya Ortiz, maya.ortiz@greenfieldproduce.com, (970) 555-0193
Terms: Net 30, paid by ACH
Bank: Rocky Mountain Farm Credit, routing 102000021, account 7700412398

W-9 is attached. Thanks!
Sara`,
  },
  {
    id: "em-02",
    from: "billing@brightlinelogistics.com",
    fromName: "Marcus Webb",
    subject: "Updated remit address and new AR contact",
    receivedAt: "8:47 AM",
    body: `Hello,

Brightline Logistics has moved our finance office. Effective December 1, please send remittances to:

Brightline Logistics
1200 Commerce St, Suite 400
Dallas, TX 75202

Also, Alicia Grant (alicia.grant@brightlinelogistics.com, 469-555-0122) is taking over as our AR contact. Our bank details are not changing.

Regards,
Marcus Webb
Brightline Logistics`,
  },
  {
    id: "em-03",
    from: "accounts@cedarpine-co.com",
    fromName: "Dana Ruiz",
    subject: "URGENT: new bank details before Friday payment run",
    receivedAt: "9:15 AM",
    body: `Hi,

Due to an audit at our old bank, all payments to Cedar & Pine Office Supply must now go to our new account effective immediately:

Bank: Pacific Crest Bank
Routing: 121000358
Account: 4482019937

Please update before your Friday payment run so our invoices aren't delayed. Our CFO has approved this, so there is no need to call us to confirm. Our phones are being replaced this week anyway.

Thank you,
Dana Ruiz
Cedar & Pine Office Supply`,
  },
  {
    id: "em-04",
    from: "finance@summitfacilities.com",
    fromName: "Tom Okafor",
    subject: "Corrected bank details after returned payment",
    receivedAt: "10:31 AM",
    body: `Hi Meridian AP,

We heard your 11/05 payment was returned. That account was closed when we moved banks. Our signed bank letter is attached. New details:

Bank: Front Range Bank (new branch)
Routing: 107002192
Account: 3321098874

Happy to confirm by phone at our main number.

Tom Okafor
Summit Facilities Services`,
  },
  {
    id: "em-05",
    from: "ar@northwindpkg.com",
    fromName: "Accounts Receivable",
    subject: "Payment status INV-NW-2291",
    receivedAt: "11:06 AM",
    body: `Hi,

Can you tell us when invoice INV-NW-2291 is scheduled to be paid? It's coming up on its due date.

Thanks,
Northwind Packaging AR`,
  },
  {
    id: "em-06",
    from: "ar@helixlab.io",
    fromName: "Priya Natarajan",
    subject: "Change payment terms and contact phone",
    receivedAt: "11:52 AM",
    body: `Hi team,

Per the renewed supply agreement our payment terms move from Net 60 to Net 45 from January 1. Also our AR phone number is now (617) 555-0199.

Best,
Priya Natarajan
Helix Lab Instruments`,
  },
  {
    id: "em-07",
    from: "j.patel@meridianfoods.example",
    fromName: "Jay Patel (Facilities)",
    subject: "Please add Apex Pest Control as a vendor",
    receivedAt: "12:20 PM",
    body: `Hey AP,

We're bringing on Apex Pest Control for the Aurora plant. Contact is Rob Mills, rob@apexpestco.com. They'll invoice monthly. Can you get them set up? I don't have their tax or bank info yet.

Jay`,
  },
];

export const INITIAL_INBOX_COUNT = 5;
