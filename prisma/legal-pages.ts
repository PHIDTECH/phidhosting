/**
 * Real legal page content, published by prisma/sync-pages.ts.
 * Keep in sync with actual business practice — these are contractual.
 */

export const TERMS_OF_SERVICE_HTML = `
<h2>1. Agreement</h2>
<p>These Terms of Service ("Terms") govern the use of services provided by PHIDHOSTING ("we", "us"), operated by PHIDTECH, reachable at phidhosting.com. By creating an account, ordering or using any service you agree to these Terms, our <a href="/acceptable-use">Acceptable Use Policy</a>, <a href="/privacy">Privacy Policy</a>, <a href="/domain-policy">Domain Registration Policy</a> and <a href="/refund-policy">Refund &amp; Cancellation Policy</a>.</p>

<h2>2. Services</h2>
<p>We provide shared web hosting (cPanel), business email hosting, domain registration, renewal and transfer, and related add-on services. Hosting is provisioned on servers operated by our upstream infrastructure partners; domain registrations are placed with accredited registrars on your behalf (see the Domain Registration Policy for the registrar arrangement per extension).</p>

<h2>3. Accounts</h2>
<ul>
  <li>You must provide accurate registration and contact details and keep them up to date. Domain contact details are used for registry records.</li>
  <li>You are responsible for all activity under your account and for keeping your credentials secure.</li>
  <li>You must be at least 18 years old or have the consent of a parent/guardian to open an account.</li>
</ul>

<h2>4. Billing, Renewal &amp; Automatic Invoicing</h2>
<ul>
  <li>Services are prepaid for the selected billing period (monthly, annually or biennially) and are payable in the currency shown at checkout.</li>
  <li><strong>Renewal pricing:</strong> services renew at the regular price shown on the pricing page at the time of invoicing. Promotional or first-term discounts apply only to the initial term unless stated otherwise.</li>
  <li><strong>Auto-renewal invoices:</strong> our system automatically generates a renewal invoice approximately <strong>14 days before expiry</strong> and emails it to your account address. Renewal reminders are sent at 14, 7, 3 and 1 days before expiry.</li>
  <li><strong>Payment methods:</strong> we accept payments through our payment partners (currently Selcom — mobile money and cards). Payment receipts are emailed to you automatically.</li>
  <li>If you do not want a service to renew, cancel it from your dashboard (or request cancellation) <em>before</em> the renewal invoice is paid. Paid renewals are final (see the Refund Policy).</li>
</ul>

<h2>5. Suspension &amp; Termination</h2>
<ul>
  <li><strong>Non-payment:</strong> if a service is not renewed by its expiry date, it enters a short grace period, after which it is automatically <strong>suspended</strong>. Suspended websites and mailboxes stop working but data is retained for a limited further period before the account may be <strong>terminated</strong> and data deleted.</li>
  <li>Settling the outstanding invoice reactivates a suspended service, normally within minutes.</li>
  <li><strong>Abuse:</strong> we may suspend or terminate services immediately for violations of the Acceptable Use Policy (spam, malware, phishing, illegal content, resource abuse) or where required by law or a registry.</li>
  <li>We may terminate an account for serious or repeated breach of these Terms. Where practicable we will give notice and an opportunity to retrieve your data.</li>
</ul>

<h2>6. Service Levels</h2>
<p>We target 99.9% monthly uptime for hosting and email services. Our commitments, exclusions and the credit process are described in the <a href="/sla">Service Level Agreement</a>.</p>

<h2>7. Your Content &amp; Backups</h2>
<ul>
  <li>You retain all rights to your content. You grant us the limited rights needed to host and transmit it.</li>
  <li>You are responsible for maintaining your own backups. We take infrastructure backups for disaster recovery but do not guarantee restore of any specific file or point in time.</li>
</ul>

<h2>8. Acceptable Use &amp; Resources</h2>
<p>Shared services are subject to fair-use limits on CPU, memory, disk I/O, inodes and outbound email volume. Services that consistently exceed fair use may be throttled, suspended or required to upgrade. Details are in the Acceptable Use Policy.</p>

<h2>9. Limitation of Liability</h2>
<p>To the maximum extent permitted by law, our total liability for any claim relating to the services is limited to the fees you paid for the affected service in the 12 months preceding the claim. We are not liable for indirect or consequential losses (lost profits, data, business) except where law does not allow such exclusion. Domain registration is governed by the rules of the responsible registry, which we pass through to you.</p>

<h2>10. Changes</h2>
<p>We may update these Terms; material changes are announced by email or dashboard notice at least 14 days before taking effect. Continued use after the effective date constitutes acceptance.</p>

<h2>11. Contact</h2>
<p>PHIDHOSTING — PHIDTECH, Dar es Salaam, Tanzania. Email <a href="mailto:support@phidhosting.com">support@phidhosting.com</a> or call/WhatsApp <a href="tel:+255744741874">+255 744 741 874</a>. Support is available 24/7.</p>
`;

export const PRIVACY_POLICY_HTML = `
<h2>1. What We Collect</h2>
<ul>
  <li><strong>Account data:</strong> name, email address, phone number, password (stored only as a cryptographic hash).</li>
  <li><strong>Billing data:</strong> invoices, amounts, payment status and transaction references. Card/mobile-money details are processed by our payment partner (Selcom) — we never see or store your full card or wallet credentials.</li>
  <li><strong>Service data:</strong> domains you register (including registrant contact details required by registries), hosting usage metrics (disk, bandwidth), support tickets and correspondence.</li>
  <li><strong>Technical data:</strong> IP addresses, browser/device information, and audit logs of account actions for security.</li>
</ul>

<h2>2. How We Use It</h2>
<ul>
  <li>To provision, operate, bill and support your services.</li>
  <li>To send transactional email: invoices, payment receipts, renewal reminders, suspension and activation notices, and security alerts.</li>
  <li>To detect fraud, abuse and security incidents.</li>
  <li>To meet registry, tax and legal obligations.</li>
</ul>
<p>We do not sell your personal data and we do not use it for third-party advertising.</p>

<h2>3. Who We Share It With</h2>
<ul>
  <li><strong>Registries and registrars:</strong> domain registrations require us to transmit registrant details to the responsible registry/registrar (e.g. the .tz registry for .tz domains, or the relevant gTLD registrar for .com/.net/.africa). WHOIS/RDAP visibility is governed by the registry's rules and applicable data-protection law.</li>
  <li><strong>Infrastructure providers:</strong> hosting runs on our upstream server partners; your website files and email physically reside on those servers.</li>
  <li><strong>Payment processors:</strong> Selcom processes payments under its own privacy terms.</li>
  <li><strong>Email delivery:</strong> transactional email is sent via our email delivery provider (currently SMTP2GO and our own mail servers).</li>
  <li><strong>Law enforcement:</strong> only where legally compelled.</li>
</ul>

<h2>4. Retention</h2>
<p>We keep account and billing records for as long as your account is active and afterwards as required by tax and company law. Deleted accounts' personal data is removed or anonymised, except records we must legally retain and anonymised audit logs.</p>

<h2>5. Security</h2>
<p>We use TLS everywhere, encrypted storage for API credentials, hashed passwords, least-privilege access and audit logging. No system is perfectly secure; if a breach affects your data we will notify you and the relevant authority as required by law.</p>

<h2>6. Your Rights</h2>
<p>You may access, correct or export your personal data from your dashboard, or by emailing us. You may request deletion of your account — we will delete data we are not legally required to keep. Registrar/registry data already published (e.g. historical WHOIS) cannot always be recalled.</p>

<h2>7. Cookies</h2>
<p>We use cookies only for authentication sessions and security (no third-party advertising trackers).</p>

<h2>8. Contact</h2>
<p>Privacy questions: <a href="mailto:support@phidhosting.com">support@phidhosting.com</a> or +255 744 741 874.</p>
`;

export const ACCEPTABLE_USE_HTML = `
<h2>1. Purpose</h2>
<p>This Acceptable Use Policy ("AUP") defines prohibited uses of PHIDHOSTING services. It protects our network, other customers and the public. Violations may lead to suspension or termination without refund (see Terms of Service §5).</p>

<h2>2. Prohibited Content &amp; Activity</h2>
<ul>
  <li>Illegal content or activity under Tanzanian or applicable international law.</li>
  <li><strong>Spam / unsolicited bulk email</strong>, purchased mailing lists, or open mail relays.</li>
  <li>Malware, viruses, botnets, phishing pages, or distribution of them.</li>
  <li>Hacking, port scanning, brute-forcing, or unauthorized access attempts against any system (ours or third parties').</li>
  <li>Child sexual abuse material — reported immediately to authorities.</li>
  <li>Copyright/trademark infringement, including "piracy" sites and unlicensed streaming.</li>
  <li>Defamatory, fraudulent or deceptive content (including fake shops and impersonation).</li>
  <li>Cryptocurrency mining, public proxies/VPN exits, or similar high-load/abuse-prone workloads on shared hosting.</li>
  <li>Interference with our network: DoS/DDoS participation, packet spoofing, or bypassing resource limits.</li>
</ul>

<h2>3. Email Rules</h2>
<ul>
  <li>Outbound mail is subject to per-hour/per-day sending limits. Marketing mail may only go to recipients who opted in; every bulk message must include a working unsubscribe.</li>
  <li>Accounts used primarily for spam are suspended immediately.</li>
</ul>

<h2>4. Resource Fair Use</h2>
<ul>
  <li>Shared hosting is for normal website/email use — not file storage, backup archives, or compute jobs.</li>
  <li>Persistent excessive CPU, memory, I/O or inode usage may be throttled or require an upgrade.</li>
</ul>

<h2>5. Reporting Abuse</h2>
<p>Report abuse to <a href="mailto:support@phidhosting.com">support@phidhosting.com</a> with the URL/domain and evidence. We investigate all reports; false reporting is itself a violation.</p>

<h2>6. Enforcement</h2>
<p>We may suspend first and investigate, where needed to protect the network. We aim to contact you before action except for urgent cases (malware, spam runs, legal orders). Repeated violations lead to termination.</p>
`;

export const DOMAIN_POLICY_HTML = `
<h2>1. How Domain Registration Works Here</h2>
<p>PHIDHOSTING registers domains on your behalf through accredited registrar partners. Different extensions are handled through different registrars — this matters because some management actions happen at the registrar level:</p>
<ul>
  <li><strong>.tz extensions</strong> (.co.tz, .or.tz, .ac.tz, .go.tz, .ne.tz, .sc.tz, .me.tz, .tz, …) — registered through our .tz reseller channel with the national registry (tzNIC) via our registrar partner.</li>
  <li><strong>Generic extensions</strong> (.com, .net, .org, .africa, …) — registered through our international registrar partner (Spaceship).</li>
</ul>
<p>You remain the registrant/owner of record for domains registered through us. Your account contact details are used for the registration record — keep them accurate.</p>

<h2>2. Registration Process</h2>
<ul>
  <li>A registration is submitted to the registry immediately after payment. Registrations are <strong>instant and irreversible</strong> at registry level — check the spelling carefully before ordering (see the Refund Policy).</li>
  <li>Registration periods: 1–10 years depending on the extension.</li>
  <li>Some .tz zones have eligibility rules (e.g. .go.tz for government, .ac.tz for academic institutions) — orders may be rejected or require documentation per registry rules.</li>
</ul>

<h2>3. Renewal &amp; Expiry</h2>
<ul>
  <li>Renewal invoices are generated automatically ~14 days before expiry and emailed to you; reminders follow at 14, 7, 3 and 1 days.</li>
  <li><strong>Renewal price</strong> is the price listed for that extension at invoice time — it can differ from the first-year promo price.</li>
  <li>Auto-renewal is ON by default in your dashboard — that controls whether the system generates the renewal invoice; an unpaid invoice means the domain is <em>not</em> renewed.</li>
  <li><strong>Expiry sequence:</strong> domain expires → services on it stop resolving → registry grace period (renew at normal price) → redemption period (recovery possible but expensive, if the registry supports it) → deletion and public re-release.</li>
  <li>We strongly recommend keeping auto-renew on and contact details current so reminders reach you.</li>
</ul>

<h2>4. Transfers</h2>
<ul>
  <li><strong>Transfer in:</strong> requires the domain to be unlocked at the current registrar plus a valid EPP/Auth code. Transfer adds at least 1 year to the registration (per registry rules).</li>
  <li><strong>Transfer out:</strong> request the EPP code from your dashboard or support. We do not block legitimate transfers out.</li>
  <li>Domains cannot be transferred within 60 days of registration or a previous transfer (registry rule).</li>
</ul>

<h2>5. Nameservers &amp; DNS</h2>
<ul>
  <li>New registrations default to our nameservers so hosting works immediately.</li>
  <li>You may change nameservers to any provider at any time; DNS management is included when our nameservers are used.</li>
  <li>Private/branded nameservers require glue records registered at the registrar — contact support and we'll set it up.</li>
</ul>

<h2>6. WHOIS Data</h2>
<p>Registrant details are submitted to the registry as required. Where the registry supports privacy/redaction we apply it; some zones (including .tz) publish limited registrant data per national rules.</p>

<h2>7. Disputes</h2>
<p>Domain disputes follow the responsible registry's dispute policy (e.g. UDRP for gTLDs; tzNIC rules for .tz). Court or registry orders override these terms.</p>
`;

export const SLA_HTML = `
<h2>1. Commitment</h2>
<p>PHIDHOSTING targets <strong>99.9% monthly uptime</strong> for shared web hosting and business email services, measured per calendar month per service.</p>

<h2>2. What "Uptime" Covers</h2>
<ul>
  <li>Availability of the hosting/email platform itself — your site or mailbox being reachable and functional from the public internet.</li>
  <li>Monitored continuously on our infrastructure; per-server metrics are retained for reporting.</li>
</ul>

<h2>3. Exclusions</h2>
<p>Downtime does not count against the SLA when caused by:</p>
<ul>
  <li>Scheduled maintenance announced at least 24 hours in advance.</li>
  <li>Your own configuration, code, DNS changes, expired domain, or third-party services you use.</li>
  <li>Suspension for non-payment or Acceptable Use violations.</li>
  <li>Registrar/registry outages, backbone/DDoS events beyond our control, or force majeure (power, fiber cuts, natural events).</li>
</ul>

<h2>4. Service Credits</h2>
<p>If monthly uptime falls below 99.9% for a service you paid for, you may request a credit:</p>
<ul>
  <li>99.0%–99.9% → 5% of that month's fee</li>
  <li>95.0%–98.9% → 10%</li>
  <li>below 95.0% → 25%</li>
</ul>
<p>Credits are applied to your account for future invoices — they are not cash refunds. Request credits within 30 days of the affected month via a support ticket; we verify against our monitoring logs.</p>

<h2>5. Support Response Targets</h2>
<table style="width:100%;border-collapse:collapse;font-size:14px">
  <tr><td style="padding:8px;border:1px solid #e5e7eb"><strong>Critical</strong> — service down</td><td style="padding:8px;border:1px solid #e5e7eb">First response within 1 hour, 24/7</td></tr>
  <tr><td style="padding:8px;border:1px solid #e5e7eb"><strong>High</strong> — degraded function</td><td style="padding:8px;border:1px solid #e5e7eb">First response within 4 hours</td></tr>
  <tr><td style="padding:8px;border:1px solid #e5e7eb"><strong>Normal</strong> — questions, changes</td><td style="padding:8px;border:1px solid #e5e7eb">First response within 24 hours</td></tr>
</table>

<h2>6. How to Report an Outage</h2>
<p>Open a ticket from your dashboard (fastest), email <a href="mailto:support@phidhosting.com">support@phidhosting.com</a>, or WhatsApp/call <a href="tel:+255744741874">+255 744 741 874</a>. Support operates 24/7.</p>
`;
