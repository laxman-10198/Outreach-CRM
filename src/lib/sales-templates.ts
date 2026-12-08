/**
 * Ready-made sales emails, one per Lead Search category plus a general follow-up sequence. They are added as
 * platform templates (shared with every company) by the seed, and any company can copy one and make it its own.
 * Variables are filled in per lead when sending: {{business_name}}, {{city}}, {{contact_name}}, {{sender_name}}…
 */

type Pitch = {
  name: string;
  category: string;
  subject: string;
  preheader: string;
  headline: string;
  intro: string;
  points: [string, string][];
  offer: string;
  cta: string;
  closing?: string;
};

const TEAL = "#0f766e";

/** Builds an email-client-safe HTML body (tables + inline styles) from the pieces of a pitch. */
function emailHtml(p: Pitch) {
  const points = p.points
    .map(
      ([title, text]) => `
          <tr>
            <td width="28" valign="top" style="padding:6px 0;font-size:16px;line-height:22px;color:${TEAL};">&#10004;</td>
            <td valign="top" style="padding:6px 0;font-size:15px;line-height:22px;color:#334155;"><strong style="color:#0f172a;">${title}</strong> ${text}</td>
          </tr>`,
    )
    .join("");
  return `<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${p.preheader}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f1f5f9;font-family:Arial,Helvetica,sans-serif;">
  <tr>
    <td align="center" style="padding:24px 10px;">
      <table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px;background:#ffffff;border-radius:12px;overflow:hidden;border:1px solid #e2e8f0;">
        <tr>
          <td style="background:linear-gradient(120deg,#082544 0%,#0b3a62 45%,#0d5f7a 100%);background-color:#0b3a62;padding:28px 30px;">
            <div style="font-size:12px;letter-spacing:1px;text-transform:uppercase;color:#99f6e4;font-weight:bold;">For {{business_name}}, {{city}}</div>
            <div style="font-size:24px;line-height:32px;color:#ffffff;font-weight:bold;margin-top:8px;">${p.headline}</div>
          </td>
        </tr>
        <tr>
          <td style="padding:28px 30px 8px 30px;font-size:15px;line-height:24px;color:#334155;">
            <p style="margin:0 0 14px 0;">Hi {{contact_name}},</p>
            <p style="margin:0 0 16px 0;">${p.intro}</p>
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0">${points}
            </table>
          </td>
        </tr>
        <tr>
          <td style="padding:18px 30px 6px 30px;">
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f0fdfa;border:1px solid #99f6e4;border-radius:10px;">
              <tr>
                <td style="padding:16px 18px;font-size:15px;line-height:22px;color:#115e59;">&#127873; <strong>${p.offer}</strong></td>
              </tr>
            </table>
          </td>
        </tr>
        <tr>
          <td align="center" style="padding:24px 30px 10px 30px;">
            <a href="mailto:{{sender_email}}?subject=Re:%20{{business_name}}" style="display:inline-block;background:${TEAL};color:#ffffff;text-decoration:none;font-weight:bold;font-size:15px;padding:13px 30px;border-radius:8px;">${p.cta}</a>
            <div style="font-size:13px;color:#64748b;margin-top:10px;">Or simply reply to this email.</div>
          </td>
        </tr>
        <tr>
          <td style="padding:20px 30px 26px 30px;font-size:15px;line-height:24px;color:#334155;">
            <p style="margin:0 0 14px 0;">${p.closing ?? "Happy to share examples of work we've done for businesses like yours, with no obligation."}</p>
            <p style="margin:0;">Warm regards,<br><strong style="color:#0f172a;">{{sender_name}}</strong><br><a href="mailto:{{sender_email}}" style="color:${TEAL};text-decoration:none;">{{sender_email}}</a></p>
          </td>
        </tr>
        <tr>
          <td style="background:#f8fafc;border-top:1px solid #e2e8f0;padding:14px 30px;font-size:12px;line-height:18px;color:#94a3b8;text-align:center;">
            You're receiving this because {{business_name}} is listed publicly as a business in {{city}}.<br>
            Not interested? <a href="{{unsubscribe_url}}" style="color:#64748b;">Unsubscribe</a> and we won't email again.
          </td>
        </tr>
      </table>
    </td>
  </tr>
</table>`;
}

const PITCHES: Pitch[] = [
  // ─── General sequence (any business) ───
  {
    name: "General – First introduction",
    category: "Any business",
    subject: "A quick idea to bring {{business_name}} more customers",
    preheader: "3 simple ways to win more customers online in {{city}}.",
    headline: "More customers for {{business_name}}, without more effort",
    intro: "I came across <strong>{{business_name}}</strong> while looking at the best {{category}} businesses in {{city}}. You clearly have happy customers, and there's room to reach many more people who are searching online right now.",
    points: [
      ["Show up first on Google.", "Get found when people nearby search for what you offer."],
      ["A fast, modern website.", "Built for mobile, so visitors turn into calls and enquiries."],
      ["WhatsApp and social media.", "Stay in touch with customers and bring them back again and again."],
    ],
    offer: "Free 15-minute growth review for {{business_name}}: we'll show you exactly where you're losing customers online.",
    cta: "Book my free review",
  },
  {
    name: "General – Follow-up (after 3 days)",
    category: "Any business",
    subject: "Following up: {{business_name}}",
    preheader: "Just checking you saw my last email.",
    headline: "Did you get a chance to look?",
    intro: "I wrote to you a few days ago about helping <strong>{{business_name}}</strong> win more customers online. I know running a business keeps you busy, so here's the short version:",
    points: [
      ["No big upfront cost.", "We start small and grow with you."],
      ["Results you can see.", "More calls, enquiries and walk-ins from people in {{city}}."],
      ["We do the work.", "You focus on your customers; we handle the online side."],
    ],
    offer: "Reply with a good time and I'll send you a free, personalised plan for {{business_name}}.",
    cta: "Send me the free plan",
    closing: "If now isn't the right time, just let me know and I'll check back later.",
  },
  {
    name: "General – Last follow-up",
    category: "Any business",
    subject: "Should I close your file, {{contact_name}}?",
    preheader: "Last note from me. The free offer is still open.",
    headline: "One last note from me",
    intro: "I haven't heard back, so I'll assume the timing isn't right for <strong>{{business_name}}</strong>. Before I close your file, I wanted to leave the offer open:",
    points: [
      ["Free growth review.", "A clear picture of how customers find you today."],
      ["Quick wins list.", "Simple changes you can make yourself, even if we don't work together."],
      ["No pressure.", "Take it, use it, and decide later."],
    ],
    offer: "Just reply \"YES\" and the free review for {{business_name}} is yours.",
    cta: "Yes, send it",
    closing: "Thanks for your time, and all the best with {{business_name}}.",
  },
  {
    name: "General – Free website & Google audit",
    category: "Any business",
    subject: "Free audit: how {{business_name}} appears on Google",
    preheader: "We checked how {{business_name}} shows up online. Here's what we found.",
    headline: "Your free online audit is ready",
    intro: "We took a quick look at how <strong>{{business_name}}</strong> appears to customers searching online in {{city}}. There are a few easy fixes that could bring you noticeably more enquiries.",
    points: [
      ["Google Business Profile.", "Photos, hours, and reviews that make people choose you."],
      ["Website speed and mobile view.", "Most of your visitors are on phones."],
      ["Local search ranking.", "Where you appear when people search near you."],
    ],
    offer: "Get the full audit report for {{business_name}} free, explained on a short call.",
    cta: "Get my audit report",
  },
  {
    name: "General – Festive season offer",
    category: "Any business",
    subject: "Festive offer for {{business_name}}: grow before the rush",
    preheader: "Get ready for the festive season with a special offer.",
    headline: "Get ready for the festive rush",
    intro: "The festive season is when customers in {{city}} spend the most, and most of them search online first. Let's make sure they find <strong>{{business_name}}</strong>.",
    points: [
      ["Festive campaign.", "Eye-catching offers on Google, Instagram and WhatsApp."],
      ["Fresh website banner.", "Promote your best festive deals."],
      ["More repeat customers.", "Reach your past customers with timely reminders."],
    ],
    offer: "Special festive pricing for {{business_name}}, available for a limited time.",
    cta: "Claim festive offer",
  },

  // ─── One per Lead Search category ───
  {
    name: "Restaurant – More orders & table bookings",
    category: "Restaurant",
    subject: "More orders and table bookings for {{business_name}}",
    preheader: "Fill more tables and get direct online orders, without commission.",
    headline: "Fill more tables at {{business_name}}",
    intro: "Food lovers in {{city}} decide where to eat on their phones. We help restaurants like <strong>{{business_name}}</strong> turn those searches into bookings and orders.",
    points: [
      ["Direct online ordering.", "Your own ordering page: keep the margin you lose to aggregator commissions."],
      ["Table bookings in one tap.", "From Google, Instagram and WhatsApp."],
      ["Mouth-watering menu website.", "With photos, reviews and directions."],
    ],
    offer: "Free mock-up of an online menu and ordering page for {{business_name}}.",
    cta: "Show me my menu page",
  },
  {
    name: "Cafe – Become the go-to cafe",
    category: "Cafe",
    subject: "Making {{business_name}} the go-to cafe in {{city}}",
    preheader: "More footfall, more regulars, more Instagram love.",
    headline: "Turn {{business_name}} into everyone's favourite spot",
    intro: "Cafes win on vibe and visibility. <strong>{{business_name}}</strong> has the vibe; let's make sure everyone nearby sees it.",
    points: [
      ["Instagram-ready content.", "Reels and posts that bring in young crowds."],
      ["Loyalty on WhatsApp.", "Offers that turn first-timers into regulars."],
      ["Top of \"cafe near me\".", "Rank higher on Google Maps in {{city}}."],
    ],
    offer: "Free content plan with 10 post ideas made for {{business_name}}.",
    cta: "Send my content plan",
  },
  {
    name: "Bar – Packed weekends",
    category: "Bar",
    subject: "Packed weekends at {{business_name}}",
    preheader: "Promote events, happy hours and bookings online.",
    headline: "Packed nights, every weekend",
    intro: "People plan their nights out online. We help bars like <strong>{{business_name}}</strong> fill up on quiet nights and sell out on weekends.",
    points: [
      ["Event promotion.", "Live music, DJ nights and match screenings that people actually see."],
      ["Group bookings.", "Easy reservations from Google, Instagram and WhatsApp."],
      ["Happy-hour campaigns.", "Bring the crowd in on slower days."],
    ],
    offer: "Free promotion plan for your next event at {{business_name}}.",
    cta: "Plan my next event",
  },
  {
    name: "Bakery – Orders for cakes & celebrations",
    category: "Bakery",
    subject: "More cake orders for {{business_name}}",
    preheader: "Take custom cake and party orders online.",
    headline: "Sweet growth for {{business_name}}",
    intro: "Birthdays, anniversaries, festivals: every celebration in {{city}} needs a bakery. Let's make sure people order from <strong>{{business_name}}</strong>.",
    points: [
      ["Online cake ordering.", "Customers pick designs, flavours and delivery slots."],
      ["Beautiful product gallery.", "Your best creations on display."],
      ["WhatsApp order updates.", "Fewer calls, happier customers."],
    ],
    offer: "Free design of an online cake catalogue for {{business_name}}.",
    cta: "Create my catalogue",
  },
  {
    name: "Hotel – Direct bookings",
    category: "Hotel",
    subject: "More direct bookings for {{business_name}}",
    preheader: "Cut OTA commissions with direct bookings.",
    headline: "More direct bookings, less commission",
    intro: "Travellers to {{city}} compare hotels online before they book. We help hotels like <strong>{{business_name}}</strong> win more direct bookings and pay fewer commissions to booking sites.",
    points: [
      ["Booking-engine website.", "Guests book rooms directly, 24/7."],
      ["Google Hotel visibility.", "Appear when travellers search for stays in {{city}}."],
      ["Guest messaging.", "Pre-arrival and review requests on WhatsApp."],
    ],
    offer: "Free direct-booking review: how much commission {{business_name}} could save.",
    cta: "Get my savings review",
  },
  {
    name: "Gym – More memberships",
    category: "Gym",
    subject: "More memberships for {{business_name}} this month",
    preheader: "Fill your trial slots and keep members longer.",
    headline: "More members, fewer drop-outs",
    intro: "Most people looking for a gym in {{city}} search online first. We help gyms like <strong>{{business_name}}</strong> turn that interest into paying members.",
    points: [
      ["Free-trial campaigns.", "Ads and landing pages that fill trial slots."],
      ["Membership reminders.", "Automatic renewal messages on WhatsApp."],
      ["Transformation stories.", "Social content that builds trust."],
    ],
    offer: "Free 30-day membership growth plan for {{business_name}}.",
    cta: "Get my growth plan",
  },
  {
    name: "Beauty Salon – Fully booked calendar",
    category: "Beauty Salon",
    subject: "A fully booked calendar for {{business_name}}",
    preheader: "Online appointments and repeat clients on autopilot.",
    headline: "Keep {{business_name}} fully booked",
    intro: "Clients in {{city}} want to book beauty appointments in seconds. We help salons like <strong>{{business_name}}</strong> fill every slot.",
    points: [
      ["Online appointment booking.", "From Google, Instagram and WhatsApp."],
      ["Before & after showcase.", "Content that makes clients choose you."],
      ["Repeat visit reminders.", "Automatic messages bring clients back on time."],
    ],
    offer: "Free setup of online booking for {{business_name}}'s first month.",
    cta: "Set up my bookings",
  },
  {
    name: "Hair Salon – More walk-ins & bookings",
    category: "Hair Salon",
    subject: "More bookings for {{business_name}}",
    preheader: "Be the first salon people find nearby.",
    headline: "Be the first salon people find",
    intro: "When someone searches \"hair salon near me\" in {{city}}, <strong>{{business_name}}</strong> should be the first name they see.",
    points: [
      ["Top Google Maps ranking.", "More walk-ins from your neighbourhood."],
      ["Instant online booking.", "No missed calls, no lost clients."],
      ["Style gallery and reviews.", "Show off your best work."],
    ],
    offer: "Free local-ranking check for {{business_name}}: see where you stand today.",
    cta: "Check my ranking",
  },
  {
    name: "Spa – Premium clients",
    category: "Spa",
    subject: "Attract more premium clients to {{business_name}}",
    preheader: "A premium online presence for a premium experience.",
    headline: "A premium online experience for {{business_name}}",
    intro: "Spa clients choose by look and feel before they ever walk in. We help spas like <strong>{{business_name}}</strong> look as relaxing online as they feel in person.",
    points: [
      ["Elegant website.", "Treatments, packages and gift vouchers."],
      ["Online booking and gift cards.", "Sell even when you're closed."],
      ["Membership and package offers.", "Bring clients back every month."],
    ],
    offer: "Free design concept for {{business_name}}'s treatment menu page.",
    cta: "See my design concept",
  },
  {
    name: "Dentist – More new patients",
    category: "Dentist",
    subject: "More new patients for {{business_name}}",
    preheader: "Help local patients find and trust your clinic.",
    headline: "More new patients for your clinic",
    intro: "Patients in {{city}} search online and read reviews before choosing a dentist. We help clinics like <strong>{{business_name}}</strong> earn that trust.",
    points: [
      ["Online appointment booking.", "Patients book check-ups and treatments in seconds."],
      ["5-star reviews strategy.", "Turn happy patients into Google reviews."],
      ["Treatment pages.", "Clear information on implants, braces, whitening and more."],
    ],
    offer: "Free patient-growth review for {{business_name}}.",
    cta: "Get my free review",
  },
  {
    name: "Doctor – Easy appointments",
    category: "Doctor",
    subject: "Easier appointments for {{business_name}}'s patients",
    preheader: "Online appointments and fewer phone calls.",
    headline: "Easier appointments, happier patients",
    intro: "Patients want to book a doctor without waiting on the phone. We help practices like <strong>{{business_name}}</strong> make that simple.",
    points: [
      ["Online appointment booking.", "Patients choose a slot that suits them."],
      ["WhatsApp reminders.", "Fewer missed appointments."],
      ["Trusted clinic profile.", "Qualifications, timings and reviews on Google."],
    ],
    offer: "Free setup consultation for online appointments at {{business_name}}.",
    cta: "Book a consultation",
  },
  {
    name: "Hospital – Patient trust & enquiries",
    category: "Hospital",
    subject: "More patient enquiries for {{business_name}}",
    preheader: "Build trust online and handle enquiries faster.",
    headline: "More patients choose {{business_name}}",
    intro: "Families in {{city}} research hospitals carefully online. We help hospitals like <strong>{{business_name}}</strong> present their care, doctors and facilities with confidence.",
    points: [
      ["Doctor and department pages.", "Easy for patients to find the right specialist."],
      ["Appointment and enquiry system.", "Online, with WhatsApp follow-ups."],
      ["Health camps and campaigns.", "Reach the community with targeted outreach."],
    ],
    offer: "Free digital presence report for {{business_name}}.",
    cta: "Get my report",
  },
  {
    name: "Pharmacy – Home delivery orders",
    category: "Pharmacy",
    subject: "Medicine home-delivery orders for {{business_name}}",
    preheader: "Take prescription orders on WhatsApp.",
    headline: "Take orders on WhatsApp, deliver faster",
    intro: "Customers in {{city}} increasingly order medicines from their phones. We help pharmacies like <strong>{{business_name}}</strong> take those orders directly.",
    points: [
      ["WhatsApp ordering.", "Customers send prescriptions and get quick confirmations."],
      ["Refill reminders.", "Bring regular customers back every month."],
      ["Local Google visibility.", "Be the pharmacy people find nearby."],
    ],
    offer: "Free WhatsApp ordering setup for {{business_name}}.",
    cta: "Set up WhatsApp orders",
  },
  {
    name: "Real Estate – More qualified buyers",
    category: "Real Estate Agency",
    subject: "More qualified buyer leads for {{business_name}}",
    preheader: "Leads for your listings, delivered to WhatsApp.",
    headline: "More serious buyers for your listings",
    intro: "Buyers and tenants in {{city}} start their search online. We help agencies like <strong>{{business_name}}</strong> get qualified leads, not just clicks.",
    points: [
      ["Property listing website.", "Search, filters, photos and virtual tours."],
      ["Targeted lead campaigns.", "Reach buyers by budget and location."],
      ["Instant WhatsApp alerts.", "Respond to every enquiry within minutes."],
    ],
    offer: "Free lead-generation plan for {{business_name}}'s current listings.",
    cta: "Get my lead plan",
  },
  {
    name: "Lawyer – More client enquiries",
    category: "Lawyer",
    subject: "More client enquiries for {{business_name}}",
    preheader: "Be the trusted name people find when they need legal help.",
    headline: "Be the trusted name people find",
    intro: "People searching for legal help in {{city}} want expertise and trust. We help law practices like <strong>{{business_name}}</strong> show both, professionally.",
    points: [
      ["Professional practice website.", "Practice areas, experience and consultations."],
      ["Consultation booking.", "Clients schedule a call online."],
      ["Local search visibility.", "Appear for searches in your practice areas."],
    ],
    offer: "Free online presence review for {{business_name}}.",
    cta: "Request my review",
  },
  {
    name: "Accounting – More business clients",
    category: "Accounting",
    subject: "More business clients for {{business_name}}",
    preheader: "Win more GST, tax and bookkeeping clients.",
    headline: "Win more clients for your firm",
    intro: "Businesses in {{city}} look online for help with GST, tax filing and bookkeeping. We help firms like <strong>{{business_name}}</strong> become their first call.",
    points: [
      ["Service-focused website.", "GST, ITR, audit and bookkeeping clearly explained."],
      ["Deadline reminder campaigns.", "Reach clients before every filing date."],
      ["Lead capture and follow-up.", "Every enquiry tracked and answered."],
    ],
    offer: "Free client-acquisition plan for {{business_name}} before the next filing season.",
    cta: "Get my plan",
  },
  {
    name: "Car Dealer – More test drives",
    category: "Car Dealer",
    subject: "More test drives for {{business_name}}",
    preheader: "Turn online car shoppers into showroom visits.",
    headline: "More test drives, more sales",
    intro: "Car buyers in {{city}} research online for weeks before visiting a showroom. We help dealers like <strong>{{business_name}}</strong> win those buyers early.",
    points: [
      ["Inventory website.", "New and used cars with photos, prices and EMI calculators."],
      ["Test-drive booking.", "One-tap booking from ads and WhatsApp."],
      ["Lead follow-up.", "Automatic WhatsApp follow-ups until the sale."],
    ],
    offer: "Free test-drive campaign plan for {{business_name}}.",
    cta: "Plan my campaign",
  },
  {
    name: "Car Repair – More service bookings",
    category: "Car Repair",
    subject: "More service bookings for {{business_name}}",
    preheader: "Be the garage people trust in {{city}}.",
    headline: "Be the garage everyone trusts",
    intro: "When a car needs service, drivers in {{city}} search \"car repair near me\". We help workshops like <strong>{{business_name}}</strong> get that call.",
    points: [
      ["Online service booking.", "Customers book a slot and pick-up online."],
      ["Service reminders.", "WhatsApp alerts when the next service is due."],
      ["Reviews and ratings.", "Build trust with every happy customer."],
    ],
    offer: "Free service-reminder setup for {{business_name}}'s existing customers.",
    cta: "Set up reminders",
  },
  {
    name: "Clothing Store – Sell online too",
    category: "Clothing Store",
    subject: "Take {{business_name}} online",
    preheader: "Sell your collection on WhatsApp and Instagram.",
    headline: "Your store, open 24/7",
    intro: "Shoppers in {{city}} browse Instagram before they visit a store. Let's bring them to <strong>{{business_name}}</strong>, in person and online.",
    points: [
      ["Online catalogue and shop.", "Sell through your own site, WhatsApp and Instagram."],
      ["New-arrival campaigns.", "Tell customers the moment new stock lands."],
      ["Festive and sale promotions.", "Drive footfall when it matters most."],
    ],
    offer: "Free WhatsApp catalogue setup for {{business_name}}'s best sellers.",
    cta: "Create my catalogue",
  },
  {
    name: "Electronics Store – More sales & enquiries",
    category: "Electronics Store",
    subject: "More sales enquiries for {{business_name}}",
    preheader: "Compete with online stores and win local buyers.",
    headline: "Win local buyers from online stores",
    intro: "Electronics shoppers compare prices online. We help stores like <strong>{{business_name}}</strong> win them with local trust, offers and fast service.",
    points: [
      ["Product catalogue with offers.", "Show prices, EMI and exchange deals."],
      ["Local search ranking.", "Appear when people search for phones, laptops and appliances nearby."],
      ["WhatsApp enquiries.", "Answer buyers instantly and close the sale."],
    ],
    offer: "Free local sales campaign plan for {{business_name}}.",
    cta: "Get my sales plan",
  },
  {
    name: "Furniture Store – More showroom visits",
    category: "Furniture Store",
    subject: "More showroom visits for {{business_name}}",
    preheader: "Show your collection online and bring buyers in.",
    headline: "Bring more buyers to your showroom",
    intro: "Furniture buyers in {{city}} browse online for ideas before they visit. We help stores like <strong>{{business_name}}</strong> inspire them first.",
    points: [
      ["Inspiring online catalogue.", "Room-by-room collections with prices."],
      ["Visit booking and enquiries.", "Customers book a showroom visit or a home measurement."],
      ["Targeted home-owner ads.", "Reach new homeowners and renovators nearby."],
    ],
    offer: "Free catalogue website mock-up for {{business_name}}.",
    cta: "See my mock-up",
  },
  {
    name: "Supermarket – Home delivery & loyalty",
    category: "Supermarket",
    subject: "Home delivery and loyalty for {{business_name}}",
    preheader: "Take grocery orders on WhatsApp and keep customers loyal.",
    headline: "Groceries ordered from home, from you",
    intro: "Families in {{city}} love ordering groceries from their phones. We help stores like <strong>{{business_name}}</strong> keep those orders local.",
    points: [
      ["WhatsApp grocery orders.", "Simple ordering with quick delivery updates."],
      ["Weekly offers broadcast.", "Share deals with all your customers in one tap."],
      ["Loyalty rewards.", "Keep families shopping with you."],
    ],
    offer: "Free WhatsApp ordering and offers setup for {{business_name}}.",
    cta: "Start WhatsApp orders",
  },
  {
    name: "School – More admissions",
    category: "School",
    subject: "More admission enquiries for {{business_name}}",
    preheader: "Reach parents in {{city}} before admissions open.",
    headline: "More admissions this session",
    intro: "Parents in {{city}} research schools online long before admissions open. We help schools like <strong>{{business_name}}</strong> stand out to them.",
    points: [
      ["Admissions website.", "Facilities, results, fees and online application forms."],
      ["Parent outreach campaigns.", "Reach families in your area at the right time."],
      ["Enquiry follow-up on WhatsApp.", "Never miss an interested parent."],
    ],
    offer: "Free admissions campaign plan for {{business_name}}.",
    cta: "Get my admissions plan",
  },
  {
    name: "Travel Agency – More bookings",
    category: "Travel Agency",
    subject: "More holiday bookings for {{business_name}}",
    preheader: "Sell more packages with WhatsApp and Instagram.",
    headline: "Sell more holidays, all year round",
    intro: "Travellers in {{city}} dream on Instagram and book on WhatsApp. We help agencies like <strong>{{business_name}}</strong> be there for both.",
    points: [
      ["Package showcase website.", "Beautiful itineraries with enquiry buttons."],
      ["Seasonal campaigns.", "Summer, honeymoon, pilgrimage and festive packages."],
      ["WhatsApp quotes and follow-ups.", "Convert enquiries into bookings faster."],
    ],
    offer: "Free campaign plan for {{business_name}}'s next season packages.",
    cta: "Plan my season",
  },
];

export const SALES_TEMPLATES = PITCHES.map((p) => ({ name: p.name, category: p.category, subject: p.subject, html: emailHtml(p) }));
