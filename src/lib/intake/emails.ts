import type { InboundEmail } from "./types";

// The shared vendor-maintenance mailbox the intake agent watches.
export const VENDOR_INBOX = "vendors@meridian-ap.example";

// Demo emails, all supplier change requests except one payment question.
// The first five load into the inbox; the rest arrive with "Simulate new email".
export const SAMPLE_EMAILS: InboundEmail[] = [
  {
    id: "em-02",
    from: "billing@brightlinelogistics.com",
    fromName: "Marcus Webb",
    subject: "Updated remit address and new AR contact",
    receivedAt: "8:02 AM",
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
    id: "em-09",
    from: "j.chen@northwindpkg.com",
    fromName: "Jenny Chen",
    subject: "New AR contact for Northwind Packaging",
    receivedAt: "8:40 AM",
    body: `Hi Meridian AP,

Please add Luis Ortega as our accounts receivable contact for remittance advices: luis.ortega@northwindpkg.com. Nothing else is changing on our account.

Thanks,
Jenny Chen
Northwind Packaging Ltd`,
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
    id: "em-08",
    from: "northwind.billing@gmail.com",
    fromName: "Northwind Packaging Billing",
    subject: "Bank account update - Northwind Packaging",
    receivedAt: "11:41 AM",
    body: `Hello,

We are writing from our backup email while our company mail server is being migrated. Northwind Packaging Ltd has changed banks. Please update our ACH details for all open invoices, including INV-NW-2291:

Bank: Great Lakes Digital Bank
Routing: 072413829
Account: 9100245563

Please reply to this address to confirm once updated.

Best regards,
Northwind Packaging Billing Team`,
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
];

export const INITIAL_INBOX_COUNT = 5;
