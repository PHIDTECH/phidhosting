"use client";
import React, { useState } from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

type Lang = "en" | "sw";

const faqs: Record<Lang, { q: string; a: string }[]> = {
  en: [
    {
      q: "How do I register a domain?",
      a: "Search for your domain on our Domains page, add it to your order and complete checkout with mobile money or card. Registration is instant for most extensions. Local .tz domains (.co.tz, .or.tz, .ac.tz…) may require proof of Tanzanian presence or business registration.",
    },
    {
      q: "How do I purchase web hosting?",
      a: "Choose a plan on the Hosting page, create a free account and pay. Your hosting is activated automatically within minutes of confirmed payment, and your cPanel login details are emailed to you.",
    },
    {
      q: "How do I connect my domain to my hosting?",
      a: "If you registered the domain with us, it is connected automatically. For a domain registered elsewhere, update its nameservers at your current provider to the nameservers shown in your welcome email / dashboard. DNS propagation can take up to 24 hours.",
    },
    {
      q: "How do I create a professional email account?",
      a: "Order an email hosting package, then log in to your dashboard and create mailboxes like info@yourdomain.co.tz. You can also create email accounts inside cPanel if your hosting plan includes them.",
    },
    {
      q: "How do I access cPanel?",
      a: "Your cPanel URL and login details are sent to your email when your hosting is activated. You can also log in from the Hosting section of your PHIDHOSTING dashboard.",
    },
    {
      q: "How do I access Webmail?",
      a: "Open webmail from your dashboard or go to yourdomain.com/webmail and log in with your full email address and password. Webmail works on desktop and mobile browsers — no app needed.",
    },
    {
      q: "How do I renew my hosting?",
      a: "We send renewal invoices and reminders before your service expires. Log in to your dashboard → Billing → Invoices and pay the open invoice. Your service renews instantly on payment.",
    },
    {
      q: "How do I renew my domain?",
      a: "Renewal reminders are sent before expiry. In your dashboard → Domains → select the domain → Renew. You can also enable auto-renewal. Expired .tz domains can enter a grace/restore period with higher fees — renew early to avoid losing your domain.",
    },
    {
      q: "How do I migrate my existing website to PHIDHOSTING?",
      a: "Open a support ticket and our team will assess your site and assist with the migration — files, databases and email. Provide your old hosting's cPanel or FTP access details to speed things up.",
    },
    {
      q: "How do I request technical support?",
      a: "PHIDHOSTING inatoa msaada wa kiufundi saa 24 kwa siku, siku 7 kwa wiki kupitia mfumo wa support tickets — log in to your dashboard and open a ticket anytime. You can also email support@phidhosting.com. Phone and WhatsApp (+255 744 741 874) are answered during business hours.",
    },
    {
      q: "How do I contact PHIDHOSTING on WhatsApp?",
      a: "Click the green WhatsApp button at the bottom-right of any page, or open wa.me/255744741874 — it opens a chat with our team directly. WhatsApp messages are answered during business hours; for urgent technical issues at night, please open a support ticket instead.",
    },
    {
      q: "How do cancellations and refunds work?",
      a: "You can cancel any service from your dashboard or via a support ticket — cancellation stops future billing. Domain registrations and renewals are non-refundable (registry rule). Hosting and email refunds are reviewed case-by-case and, where approved, are processed within 7–14 business days to your original payment method. See the Refund & Cancellation Policy for full details.",
    },
  ],
  sw: [
    {
      q: "Ninawezaje kusajili domain?",
      a: "Tafuta domain yako kwenye ukurasa wa Domains, iweke kwenye order yako kisha malipo kwa mobile money au kadi. Usajili ni papo hapo kwa extensions nyingi. Domains za .tz (.co.tz, .or.tz, .ac.tz…) zinaweza kuhitaji uthibitisho wa kuwa Tanzania au usajili wa biashara.",
    },
    {
      q: "Ninunueje web hosting?",
      a: "Chagua plan kwenye ukurasa wa Hosting, fungua akaunti bure kisha lipa. Hosting yako huwashwa moja kwa moja ndani ya dakika baada ya malipo kuthibitishwa, na taarifa za cPanel hutumwa kwenye email yako.",
    },
    {
      q: "Ninaunganishaje domain yangu na hosting?",
      a: "Kama domain imesajiliwa nasi, huunganishwa moja kwa moja. Kwa domain iliyosajiliwa mahali pengine, badilisha nameservers zake kwa nameservers tulizokutumia kwenye welcome email au dashboard yako. DNS inaweza kuchukua hadi saa 24 kuenea.",
    },
    {
      q: "Natengenezaje akaunti ya email ya kibiashara?",
      a: "Agiza package ya email hosting, kisha ingia kwenye dashboard yako na utengeneze mailboxes kama info@domainyako.co.tz. Unaweza pia kutengeneza akaunti za email ndani ya cPanel kama hosting plan yako inajumuisha email.",
    },
    {
      q: "Naingiaje kwenye cPanel?",
      a: "URL na taarifa za kuingia kwenye cPanel hutumwa kwenye email yako hosting inapowashwa. Unaweza pia kuingia kupitia sehemu ya Hosting ya dashboard yako ya PHIDHOSTING.",
    },
    {
      q: "Naingiaje kwenye Webmail?",
      a: "Fungua webmail kutoka dashboard yako au nenda domainyako.com/webmail kisha ingia kwa email address kamili na password yako. Webmail inafanya kazi kwenye browser ya kompyuta na simu — huhitaji app.",
    },
    {
      q: "Nafanyaje renewal ya hosting?",
      a: "Hutumia invoice na reminders kabla huduma yako haisha muda. Ingia dashboard → Billing → Invoices kisha lipa invoice iliyo wazi. Huduma yako hufanya renewal mara tu baada ya malipo.",
    },
    {
      q: "Nafanyaje renewal ya domain?",
      a: "Reminders hutumwa kabla ya expiry. Kwenye dashboard → Domains → chagua domain → Renew. Unaweza pia kuweka auto-renewal. Domains za .tz zilizo-expire zinaweza kuingia kipindi cha grace/restore chenye gharama kubwa — fanya renewal mapema ili usipoteze domain yako.",
    },
    {
      q: "Ninahamishaje website yangu iliyopo kuja PHIDHOSTING?",
      a: "Fungua support ticket na timu yetu itakagua website yako na kukusaidia kuhamisha — files, databases na email. Kutoa taarifa za cPanel au FTP za hosting yako ya zamani hufanya kazi iwe haraka zaidi.",
    },
    {
      q: "Ninaombaje msaada wa kiufundi?",
      a: "PHIDHOSTING inatoa msaada wa kiufundi saa 24 kwa siku, siku 7 kwa wiki kupitia mfumo wa support tickets — ingia dashboard yako na ufungue ticket wakati wowote. Unaweza pia kututumia email support@phidhosting.com. Simu na WhatsApp (+255 744 741 874) hujibiwa wakati wa masaa ya kazi.",
    },
    {
      q: "Ninawasilianaje na PHIDHOSTING kupitia WhatsApp?",
      a: "Bonyeza kitufe chekundu cha WhatsApp kilicho kulia chini ya ukurasa wowote, au fungua wa.me/255744741874 — hufungua chat na timu yetu moja kwa moja. Ujumbe wa WhatsApp hujibiwa wakati wa masaa ya kazi; kwa shida za kiufundi za dharura usiku, tafadhali fungua support ticket.",
    },
    {
      q: "Cancellation na refunds zinafanyaje kazi?",
      a: "Unaweza ku-cancel huduma yoyote kutoka dashboard yako au kupitia support ticket — cancellation huacha malipo ya baadaye. Usajili na renewal za domain hazirudishiwi pesa (kanuni ya registry). Refunds za hosting na email hupitiwa kesi kwa kesi, na zinapokubaliwa huchakatwa ndani ya siku 7–14 za kazi kwenda kwenye njia ya malipo uliyotumia. Angalia Refund & Cancellation Policy kwa maelezo kamili.",
    },
  ],
};

export function FAQSection() {
  const [open, setOpen] = useState<number | null>(null);
  const [lang, setLang] = useState<Lang>("en");

  return (
    <section className="section bg-slate-50">
      <div className="container">
        <div className="text-center mb-10">
          <h2 className="font-heading text-3xl sm:text-4xl font-bold text-slate-900 mb-4">
            Frequently Asked Questions
          </h2>
          <p className="text-lg text-slate-500 max-w-xl mx-auto mb-6">
            Answers to the most common questions about PHIDHOSTING services.
          </p>
          <div className="inline-flex rounded-full border border-slate-200 bg-white p-1">
            {(["en", "sw"] as Lang[]).map((l) => (
              <button
                key={l}
                onClick={() => { setLang(l); setOpen(null); }}
                className={cn(
                  "px-4 py-1.5 rounded-full text-sm font-medium transition-colors",
                  lang === l ? "bg-brand-600 text-white" : "text-slate-500 hover:text-slate-800"
                )}
              >
                {l === "en" ? "English" : "Kiswahili"}
              </button>
            ))}
          </div>
        </div>
        <div className="max-w-3xl mx-auto space-y-3">
          {faqs[lang].map((faq, i) => (
            <div key={`${lang}-${i}`} className="card overflow-hidden">
              <button
                className="w-full flex items-center justify-between p-5 text-left"
                onClick={() => setOpen(open === i ? null : i)}
              >
                <span className="font-medium text-slate-900 pr-4">{faq.q}</span>
                <ChevronDown
                  className={cn(
                    "h-5 w-5 shrink-0 text-slate-400 transition-transform",
                    open === i && "rotate-180"
                  )}
                />
              </button>
              {open === i && (
                <div className="px-5 pb-5 text-sm text-slate-600 leading-relaxed border-t border-slate-100 pt-4">
                  {faq.a}
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
