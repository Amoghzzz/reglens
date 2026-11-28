/**
 * Example journeys for the policy check. They are shown as one-click examples, and a saved real result for each
 * (data/samples/<id>.json) lets a visitor see a report instantly without waiting for the AI.
 */

export interface PolicyExample {
  id: string;
  label: string;
  entity: string;
  text: string;
}

export const POLICY_EXAMPLES: PolicyExample[] = [
  {
    id: 'digital-loan-partner',
    label: 'Digital personal loan via a partner app',
    entity: 'NBFC',
    text: `Product: QuickCash instant personal loan, Rs 10,000 to Rs 2 lakh, sourced through our partner app FinFast (our lending service provider).
1. Customer downloads the FinFast app, enters PAN and mobile number and completes Aadhaar OTP e-KYC. The app asks for access to contacts and SMS to speed up approval.
2. Our rule engine approves an amount and tenor within 2 minutes.
3. The app shows the Key Fact Statement with the APR, EMI and all charges. The customer accepts it and e-signs the agreement with an OTP.
4. We transfer the loan to FinFast's nodal account, and FinFast credits the customer's bank account after deducting its platform fee of Rs 499.
5. Once disbursed, the loan cannot be cancelled.
6. EMIs are collected by FinFast through UPI AutoPay and remitted to us every Friday.`,
  },
  {
    id: 'collections-calling',
    label: 'Collections calling process',
    entity: 'NBFC',
    text: `Process: collections for overdue personal loans.
1. On day 1 past due, an SMS reminder shows the overdue amount.
2. From day 3, our tele-calling agency calls the borrower between 7:30 a.m. and 9:00 p.m., up to 6 times a day.
3. From day 15, the agency also calls the referees and family members listed in the application.
4. From day 30, a field agent visits the borrower's home carrying the agency's ID card. The borrower is not told in advance which agency has been assigned.`,
  },
  {
    id: 'bank-credit-card',
    label: 'Bank credit card campaign',
    entity: 'CB',
    text: `Product: a lifestyle credit card issued by our bank to existing savings account customers.
1. We pick savings customers with a good average balance and issue them a pre-approved credit card without any application from them.
2. The card is couriered to the customer and is activated automatically when it is first used; the joining fee of Rs 1,499 is billed in the first statement.
3. The interest rate and charges are listed on our website; no Key Fact Statement is given to the customer.
4. Requests to close the card are processed within 30 days of the request, after the customer pays all dues.`,
  },
];

/** The example whose text this is (ignoring spaces at the ends and line-ending differences), if any. */
export function exampleFor(text: string): PolicyExample | undefined {
  const norm = (t: string) => t.replace(/\r\n/g, '\n').trim();
  return POLICY_EXAMPLES.find((e) => norm(e.text) === norm(text));
}
