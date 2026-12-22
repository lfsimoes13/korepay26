export interface LegalDocumentSection {
  heading: string;
  paragraphs: string[];
}

export interface LegalDocument {
  id: 'esign' | 'card_terms' | 'privacy_policy' | 'authorized_user' | 'virtual_account_terms';
  title: string;
  subtitle: string;
  lastUpdated: string;
  externalUrl?: string;
  sections: LegalDocumentSection[];
}

export const LEGAL_DOCUMENTS: Record<LegalDocument['id'], LegalDocument> = {
  esign: {
    id: 'esign',
    title: 'E-Sign & Electronic Communications Notice',
    subtitle: 'KorePay Electronic Signature and Disclosure Consent',
    lastUpdated: 'May 7, 2026',
    externalUrl: 'https://legal.raincards.xyz/legal/electronic-communications-notice',
    sections: [
      {
        heading: 'Your Consent to Electronic Delivery',
        paragraphs: [
          'You are applying to access KorePay Products. If you consent to this E-Sign & Electronic Communications Notice (“Notice”) for KorePay Products, it applies even if you do not obtain access to (or are not approved for) a KorePay Product.',
          'Your affirmative consent to this Notice (“Your Consent”) permits us to provide you with Communications electronically, enables you to sign and authorize Communications electronically through the use of dashboards or application platform interfaces provided by KorePay (the “Platform”), and allows KorePay and its partners to collect such electronic signatures and authorizations. If you do not consent to electronic delivery of Communications, you will not be able to use the Platform or access KorePay Products.',
          'By using the Platform, registering for a KorePay account, or accessing a KorePay Product, you agree that such actions constitute Your Consent to us providing notices to you, including those required by law. You understand that Your Consent has the same legal effect as a physical signature.',
          'You have the right to receive legal disclosures, notices, and communications (together, the “Covered Items”) in paper form by mail, including, without limitation, servicing and collection Communications on your account, legal disclosures, notices and communications that KorePay is required to provide in writing regarding your account. We may instead provide these Covered Items to you electronically if you: (1) give us Your Consent to do so and (2) satisfy the System Requirements (as defined below).'
        ]
      },
      {
        heading: 'Definitions',
        paragraphs: [
          '“Communications” means all disclosures, notices, agreements, amendments, statements, correspondence, and other information or documents that we are required or choose to provide to you in connection with any KorePay Product, whether required by law or otherwise, including without limitation account opening disclosures, periodic statements, privacy notices, fee disclosures, and any other records relating to the servicing, collection, or administration of your account.',
          '“KorePay” means KorePay and its program partners, affiliates, successors, or assigns, including its authorized card issuing and payment infrastructure partners.',
          '“KorePay Products” means products or services offered by us, including, without limitation, virtual accounts, credit cards, prepaid cards, or KorePay Spend Card accounts.',
          '“We,” “us,” and “our” refer to KorePay and our service providers.'
        ]
      },
      {
        heading: 'Duration of Consent',
        paragraphs: [
          'Your Consent will remain effective until: (1) you or we have terminated your access to the KorePay Products you are applying for; or (2) you opt-out of electronic communications.',
          'If you terminate any KorePay Product, your Consent will still continue with respect to the pre-termination rights of KorePay (including rights created by Your Consent to this Notice). See your applicable user agreement for information on how to terminate your KorePay Product.'
        ]
      },
      {
        heading: 'Methods of Providing Covered Items',
        paragraphs: [
          'In this document, “provide” means to deliver, give, make available, send, notify of, present, or similar terms. We may provide the Covered Items electronically through our Platform, via email, or through files, including those in PDF format, downloaded from our website or app. It is your responsibility to review the Covered Items promptly, so you can take appropriate action.'
        ]
      },
      {
        heading: 'Access to Paper Copies',
        paragraphs: [
          'You may make copies of the Covered Items by using the “print” or “save” functionality of the application in which you are viewing the Covered Items (e.g., Web browser, Adobe Reader software). We retain copies of the Covered Items for the time periods required by law and will provide you with copies upon request within those time periods. Save or print copies of Covered Items to ensure you have them when needed.',
          'You may request a paper copy at no cost of any Covered Item by contacting KorePay Support through our official Telegram channel at @supp_korepaybot (https://t.me/supp_korepaybot).'
        ]
      },
      {
        heading: 'Updating Your Contact Information',
        paragraphs: [
          'You agree to keep your electronic contact information current so that we can communicate with you electronically. If your email address or other electronic contact information changes, you must promptly update it within your KorePay account settings or by contacting KorePay Support on Telegram (@supp_korepaybot — https://t.me/supp_korepaybot). If we send a Communication to the email address you provided and it is returned as undeliverable, we are not responsible for any Communications you fail to receive because your contact information is outdated or inaccurate.'
        ]
      },
      {
        heading: 'Our Right to Send Paper',
        paragraphs: [
          'We reserve the right to provide the Covered Items in paper form at all times at our discretion even if you have given us Consent to provide them electronically, such as in the event of a system outage or suspected fraud.'
        ]
      },
      {
        heading: 'Hardware and Software Requirements',
        paragraphs: [
          'To access and retain the Covered Items, you must have a computing or communications device with all of the following (the “System Requirements”): (a) working Internet access; (b) a Web browser that supports 128-bit encryption (latest version of Chrome, Firefox, Microsoft Edge, or Safari); (c) 16 MB of available memory (32 MB recommended); and (d) a program that can view, save, and print PDF files (such as Adobe Reader 4.0 or higher).',
          'By providing us Your Consent, you confirm you meet the System Requirements. If we change these requirements in a way that creates a material risk you will be unable to access or retain subsequent electronic Communications, we will notify you of the revised requirements and your right to withdraw Your Consent at no cost.'
        ]
      },
      {
        heading: 'Withdrawing Your Consent',
        paragraphs: [
          'You are free to withdraw Your Consent at any time and at no charge to you. If you withdraw Your Consent (“Your Withdrawal”) before you obtain access to or are approved for a KorePay Product, Your Withdrawal will prevent you from receiving any of the benefits of KorePay Products. To withdraw Your Consent, contact KorePay Support on Telegram at @supp_korepaybot (https://t.me/supp_korepaybot). Your Withdrawal will have no effect on the validity or enforceability of any prior electronic Communications.'
        ]
      },
      {
        heading: 'Acknowledging Your Ability to Access and Consenting',
        paragraphs: [
          'By providing Your Consent: (1) you confirm that you have read and agreed to the terms of this Notice; (2) you confirm that you have access to hardware and software that meets the System Requirements; (3) you agree to receive Covered Items electronically; and (4) you confirm that you are able to access, print, or store Covered Items provided to you.'
        ]
      }
    ]
  },

  card_terms: {
    id: 'card_terms',
    title: 'KorePay Card Terms',
    subtitle: 'International Consumer Spend Cardholder Agreement',
    lastUpdated: 'November 2025',
    sections: [
      {
        heading: '1. Program Overview & Eligibility',
        paragraphs: [
          'These KorePay Card Terms (“Card Terms”) govern your application for, activation, and use of the KorePay Spend Card (“Card”) offered through the KorePay platform (“KorePay”) and issued by our authorized Visa card issuer and program infrastructure partner (“Issuer”).',
          'To be eligible for a KorePay Spend Card, you must be at least 18 years old (or the age of legal majority in your jurisdiction), reside in an eligible international jurisdiction, complete identity verification (KYC/AML screening), and provide truthful, accurate, and complete registration information.'
        ]
      },
      {
        heading: '2. Card Issuance & Authorized Use',
        paragraphs: [
          'The KorePay Spend Card is a Visa-branded virtual and/or physical payment card linked to your KorePay digital account balance. Your Card may be used for lawful personal and consumer purchases at participating merchants worldwide that accept Visa, subject to available balance, spending limits, and applicable network rules.',
          'You are the sole authorized user of your Card. You may not share your Card number, CVV, PIN, or account credentials with any third party, nor use the Card for illegal, sanctioned, fraudulent, or prohibited transactions.'
        ]
      },
      {
        heading: '3. Funding, Settlement & Foreign Currency Transactions',
        paragraphs: [
          'Card purchases are funded by your available USDT/USD balance held in your KorePay account. When you initiate a transaction, an authorization hold may be placed on your available balance until the merchant settles the charge.',
          'Transactions made in currencies other than USD are converted to USD using the applicable Visa network exchange rate plus any disclosed foreign exchange or operational processing fees displayed in the KorePay app.'
        ]
      },
      {
        heading: '4. Fees, Limits & Disclosures',
        paragraphs: [
          'Applicable fees, spending limits, withdrawal network fees, and transaction minimums are transparently disclosed inside the KorePay app prior to confirming any action. KorePay reserves the right to adjust spending limits or apply temporary security holds to protect your account against unauthorized activity.'
        ]
      },
      {
        heading: '5. Security, Lost Credentials & Unauthorized Transactions',
        paragraphs: [
          'You must maintain the confidentiality of your device, biometric credentials, PIN, and Card details. You may freeze or unfreeze your Card instantly at any time inside the KorePay app. If you believe your Card or account has been compromised or notice an unauthorized charge, you must freeze your Card immediately and notify KorePay Support without delay.'
        ]
      },
      {
        heading: '6. Compliance, Sanctions & Suspension',
        paragraphs: [
          'KorePay and the Issuer comply with international Anti-Money Laundering (AML), Counter-Terrorist Financing (CTF), and sanctions regulations (including OFAC). We reserve the right to request additional verification, decline transactions, or suspend or terminate your Card if required by law, compliance monitoring, or breach of these Card Terms.'
        ]
      },
      {
        heading: '7. Independent Application & No Unauthorized Solicitation',
        paragraphs: [
          'By applying for the KorePay Spend Card, you confirm that you are requesting the Card on your own initiative and that your application does not constitute unauthorized solicitation in your jurisdiction. You also certify that all information provided during onboarding and KYC is accurate and complete.'
        ]
      },
      {
        heading: '8. Amendments & Termination',
        paragraphs: [
          'We may update these Card Terms from time to time by providing electronic notice in accordance with the E-Sign Consent. Continued use of your KorePay Spend Card after the effective date of any update constitutes acceptance of the revised Card Terms. You may close your Card at any time via the KorePay app or by contacting KorePay Support on Telegram at @supp_korepaybot (https://t.me/supp_korepaybot).'
        ]
      }
    ]
  },

  privacy_policy: {
    id: 'privacy_policy',
    title: 'Issuer Privacy Policy',
    subtitle: 'Rain / Signify Holdings, Inc. & Issuing Partners Privacy Policy',
    lastUpdated: 'July 16, 2026',
    externalUrl: 'https://legal.raincards.xyz/legal/privacy-policy',
    sections: [
      {
        heading: 'At a Glance',
        paragraphs: [
          'Who we are: “Rain” refers to Signify Holdings, Inc. and its affiliates, successors, assigns, and subsidiaries, including without limitation Nimbus LLC, doing business as Third National and Third National LLC, Rain Liquidity LLC, Rain Payments Services, Inc., and Rain Products, Inc. Rain is a financial technology provider. We are not a bank and do not hold deposits.',
          'What we collect: Identifiers (name, email), government IDs, financial/transaction data, and wallet addresses.',
          'Why we collect it: To provide services, verify your identity (KYC), prevent fraud, and comply with financial regulations.',
          'Your choice: You have rights to access, delete, or correct your data depending on where you live.',
          'Blockchain: Some data (wallet addresses, transaction amounts) is recorded permanently on public blockchains and cannot be deleted.'
        ]
      },
      {
        heading: 'Scope, Applicability & Entity Roles',
        paragraphs: [
          'This Privacy Policy applies to Rain services (Signify Holdings, Inc. and operating subsidiaries), Third National services (Nimbus LLC d/b/a Third National, a licensed lender, money transmitter and Visa-authorized card issuer), and related partner-branded card programs.',
          'Signify is a financial technology company. Signify and its affiliates are not banks, exchanges, or asset custodians and do not provide FDIC insurance or hold deposits. For card issuance and customer account services, Nimbus LLC generally acts as a controller and may share information with program managers, card networks, payment processors, and partners (including KorePay) where necessary to provide card services.'
        ]
      },
      {
        heading: 'Personal Information We Collect',
        paragraphs: [
          'Identifiers and Contact Information: Name, email address, phone number, date of birth, residential address, shipping address, and account credentials.',
          'Government Identification Information: Government-issued identification numbers, passport, driver’s license, national ID, and related KYC verification records.',
          'Financial, Transaction & Wallet Information: Account balances, transaction history, merchant details, card usage, wallet addresses, and on-chain settlement metadata.',
          'Biometric Information: Facial geometry or biometric identifiers derived from government identification documents and live selfie images where used for identity verification.',
          'Device & Technical Data: Browser type, device identifiers, IP address, operating system, and security/fraud-prevention telemetry.'
        ]
      },
      {
        heading: 'How and Why We Use Personal Information',
        paragraphs: [
          'We use personal information to establish and maintain accounts; verify identity and perform KYC, AML, sanctions screening, and fraud detection; assess eligibility and issue payment cards; authorize, settle, and monitor transactions; provide customer support and legal notices; conduct audits; and comply with legal, regulatory, tax, and reporting obligations.'
        ]
      },
      {
        heading: 'Biometric Information Notice',
        paragraphs: [
          'Where biometric verification is used, facial geometry may be collected and processed by a third-party identity verification provider using encryption and strict security safeguards solely to verify identity, prevent fraud, and comply with KYC/AML laws. We do not sell biometric information. Biometric data is retained only as long as necessary for verification or as required by applicable law.'
        ]
      },
      {
        heading: 'Blockchain, Stablecoin & Digital Asset Disclosures',
        paragraphs: [
          'Blockchain networks are distributed ledgers that are generally immutable, and on-chain transaction details such as wallet addresses, timestamps, and stablecoin amounts (e.g., USDC, USDT) may be recorded permanently. We do not publish your legal name or government ID to public blockchains. We may share wallet addresses and transaction data with blockchain analytics providers for sanctions compliance and fraud prevention.'
        ]
      },
      {
        heading: 'How We Share Personal Information',
        paragraphs: [
          'We share personal information only as permitted or required by law with: Rain entities; identity verification, fraud monitoring, cloud, and customer support service providers; Visa card networks and payment processors; issuing banks and banking partners; partner platforms (such as KorePay); blockchain analytics providers; and regulators, courts, or law enforcement when legally required.'
        ]
      },
      {
        heading: 'International Transfers, Retention & Security',
        paragraphs: [
          'We may transfer, store, or process personal information in the United States and other jurisdictions using recognized transfer safeguards (including Standard Contractual Clauses and ANPD-approved mechanisms for Brazil/LGPD, EEA, UK, and Switzerland).',
          'Customer identification records, transaction records, and regulated financial records may be retained for five (5) years or longer following account closure where required by applicable law.',
          'We maintain administrative, technical, and physical safeguards designed to protect personal information, including encryption in transit and at rest, access controls, PCI DSS-aligned payment card infrastructure, and SOC 2 Type II certification.'
        ]
      },
      {
        heading: 'Your Privacy Rights & Contact',
        paragraphs: [
          'Depending on your jurisdiction (including Brazil LGPD, EEA/UK GDPR, and U.S. State privacy laws), you may have rights to access, correct, delete, or port your personal information, subject to legal retention obligations.',
          'For full details or to exercise your privacy rights with the Issuer, please review the official policy at https://legal.raincards.xyz/legal/privacy-policy.'
        ]
      }
    ]
  },

  authorized_user: {
    id: 'authorized_user',
    title: 'KorePay Authorized User Agreement',
    subtitle: 'Corporate Spend Card Authorized User Terms',
    lastUpdated: 'May 7, 2026',
    externalUrl: '/legal/authorized-user-agreement',
    sections: [
      {
        heading: '1. Authorization & Scope of Use',
        paragraphs: [
          'By accepting this Authorized User Agreement (“Agreement”) and activating or using a corporate KorePay Spend Card issued under your company’s KorePay Business account (“Company”), you (“Authorized User”) confirm that you have been duly designated by an authorized administrator of the Company to initiate commercial and business expenses up to the assigned periodic spending limit.',
          'Each corporate card remains the property of the Company and our authorized Visa card issuer partner (“Issuer”). Use of the corporate card is strictly restricted to legitimate business-related purchases, SaaS subscriptions, travel, and permitted commercial expenses authorized by the Company.'
        ]
      },
      {
        heading: '2. Card Security, Credentials & Safekeeping',
        paragraphs: [
          'You are personally responsible for safeguarding your card number (PAN), expiration date, security verification code (CVV), PIN, and KorePay access credentials. You may not share card secrets, screenshots, or credentials with unauthorized third parties, nor permit another individual to transact on your issued card.',
          'If you suspect unauthorized use, loss, theft, or compromise of your corporate card credentials, you must freeze the card immediately inside the KorePay Business Authorized User portal and notify both your Company administrator and KorePay Support without delay.'
        ]
      },
      {
        heading: '3. Spending Limits, Approvals & Company Liability',
        paragraphs: [
          'Transactions are subject to the periodic spending limit configured by your Company administrator (per 30-day period or custom rule), merchant category controls, available Company collateral, and applicable network and program limits.',
          'The Company remains financially liable to KorePay and the Issuer for all authorized transactions, foreign exchange conversions, network fees, and settled obligations incurred through your Authorized User corporate card.'
        ]
      },
      {
        heading: '4. Compliance, Sanctions & Prohibited Transactions',
        paragraphs: [
          'You agree to comply with the KorePay Card Terms, applicable anti-money laundering (AML), counter-terrorist financing (CTF), sanctions regulations (including OFAC), and card network rules. You confirm you are not located in, organized in, or ordinarily resident in a sanctioned or restricted jurisdiction.',
          'The corporate card may never be used for illegal goods or services, cash-equivalent quasi-cash abuse, personal peer-to-peer transfers, gambling, sanctioned merchants, or any prohibited activity defined by the Company, KorePay, or the Issuer.'
        ]
      },
      {
        heading: '5. Electronic Communications & Privacy Notice',
        paragraphs: [
          'By accepting this Agreement, you consent to receive transaction alerts, card disclosures, security notices, and updates electronically through the KorePay platform and your registered corporate email address, and acknowledge the Issuer Privacy Policy governing card issuance and payment processing.',
          'KorePay and the Issuer retain acceptance records, timestamps, IP metadata, and card transaction telemetry for regulatory compliance, auditability, and fraud prevention for at least five (5) years as required by law.'
        ]
      },
      {
        heading: '6. Disputed Transactions & Expense Reporting',
        paragraphs: [
          'You agree to promptly review transaction notifications and statements in your Authorized User Card Wallet and report any unrecognized, duplicate, or erroneous charges to your Company administrator and KorePay Support so timely chargeback or dispute workflows can be initiated under Visa rules.',
          'Receipts, invoices, and business justification documentation must be retained and submitted in accordance with your Company’s internal expense policies.'
        ]
      },
      {
        heading: '7. Revocation, Suspension & Governing Terms',
        paragraphs: [
          'Your Company administrator, KorePay, or the Issuer may freeze, reduce spending limits on, suspend, or permanently terminate your Authorized User card access at any time, with or without prior notice, including upon termination of your employment or relationship with the Company.',
          'Upon termination or revocation, you must immediately cease all use of the corporate card (including recurring merchant authorizations and subscriptions tied to the card number).'
        ]
      }
    ]
  },

  virtual_account_terms: {
    id: 'virtual_account_terms',
    title: 'KorePay Virtual Account Terms & Disclosures',
    subtitle: 'USD Virtual Account (ACH & Wire) Program Terms — Banking Services by SSB, Member FDIC',
    lastUpdated: 'December 22, 2026',
    externalUrl: '/legal/virtual-account-terms',
    sections: [
      {
        heading: '1. Program Overview & Banking Services by SSB, Member FDIC',
        paragraphs: [
          'KorePay is a financial technology company and is not a bank. Banking services for USD Virtual Accounts are provided by SSB, Member FDIC. Customer USD funds deposited at SSB are held in one or more custodial accounts established for the benefit of eligible customers.',
          'Funds on deposit at SSB are eligible for pass-through FDIC insurance up to $250,000 per depositor, per insured bank, for each ownership category, subject to applicable FDIC limitations, aggregation rules, and proper account titling and recordkeeping. FDIC insurance protects against the failure of SSB only — it does not protect against the failure of KorePay or cover digital assets.'
        ]
      },
      {
        heading: '2. Eligibility & Approved KYC',
        paragraphs: [
          'To open and maintain a USD Virtual Account, you must complete identity verification (KYC/AML screening) and receive approval from KorePay and our program partners. You agree to provide accurate, complete, and up-to-date personal, contact, and residential information.',
          'Virtual Account access may be limited to eligible jurisdictions and authorized accounts during controlled rollouts. We reserve the right to suspend or revoke access if eligibility requirements are no longer met.'
        ]
      },
      {
        heading: '3. Inbound USD Transfers (ACH / Wire & Micro-Deposits)',
        paragraphs: [
          'Your USD Virtual Account provides dedicated US domestic banking credentials (Routing Number and Account Number) supporting eligible ACH and FedWire transfers. International SWIFT transfers and unsupported rails are not accepted and may be rejected or returned.',
          'The practical minimum deposit amount is $2.00 USD. Incoming USD deposits below $2.00 USD are recorded as micro-deposits (microDeposit.received) and are not converted into stablecoin or credited as a transfer. Standard bank settlement windows and US banking cutoff times apply.'
        ]
      },
      {
        heading: '4. Outbound USD Withdrawals (Payment Accounts & Refund Address)',
        paragraphs: [
          'To withdraw funds to an external US bank account, you must register a valid external fiat payment account (ACH or Wire) and specify a valid EVM refund address on the Base network. If an outbound payout fails or is returned by the receiving bank, converted funds are returned to your designated refund address.',
          'You are responsible for ensuring the accuracy of all routing numbers, account numbers, beneficiary names, and payment rail selections. Mismatched rails or invalid ABA routing numbers are rejected automatically.'
        ]
      },
      {
        heading: '5. Compliance Screening, Holds (pending_review) & Returns (refunded)',
        paragraphs: [
          'Every incoming and outgoing transfer is screened under anti-money laundering (AML), sanctions (OFAC), fraud prevention, and partner-managed program limits. Transfers flagged for manual compliance review will display the status pending_review until released or returned.',
          'Transfers that cannot be cleared or exceed permitted rules may be returned to the sender and recorded with the status refunded along with the applicable refund reason. KorePay and its partners are not liable for delays resulting from compliance checks or intermediary bank processing.'
        ]
      },
      {
        heading: '6. Stablecoin Distinction (Non-FDIC Insured)',
        paragraphs: [
          'Digital assets and stablecoins (including USDT and USDC) are not bank deposits, are not obligations of SSB, are not guaranteed by SSB, and are not FDIC insured. Once fiat funds are converted into stablecoins and delivered on-chain, they are governed by blockchain network finality and are no longer eligible for FDIC pass-through coverage.'
        ]
      },
      {
        heading: '7. Account Closure, Electronic Notices & Support',
        paragraphs: [
          'Closing or deleting a payment route deactivates the associated virtual banking credentials. Funds sent to a closed virtual account cannot be processed automatically and require manual recovery assistance. Always notify senders before closing a route.',
          'All disclosures, status updates, and terms modifications are delivered electronically through the KorePay platform. For assistance regarding your Virtual Account, contact KorePay Support on Telegram at @supp_korepaybot (https://t.me/supp_korepaybot).'
        ]
      }
    ]
  }
};
