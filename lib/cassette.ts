// The cassette: a hand-built market frame and hand-written business copy.
//
// With no model connected, Cambrian still runs end to end on this data. The
// evolution and every customer decision are computed for real; what the
// cassette replaces is only the part a language model would write.

import type { City, Frame, Spec } from "./types";

const UK_NAMES = [
  "Tom", "Priya", "Amara", "Jonny", "Ellie", "Hamza", "Sophie", "Wei", "Callum", "Aisha",
  "Ben", "Chloe", "Olu", "Freya", "Arjun", "Megan", "Jack", "Zainab", "Harry", "Mei",
  "Dan", "Isla", "Kofi", "Hannah", "Raj", "Lucy", "Yusuf", "Emily", "Sam", "Niamh",
  "Luca", "Grace", "Omar", "Katie", "Jia", "Will", "Tolu", "Rosie", "Dev", "Alice",
];

export const DURHAM: Frame = {
  id: "durham",
  market: "Durham University students",
  place: "Durham, UK",
  size: 21800,
  currency: { code: "GBP", symbol: "£" },
  ladder: [0.99, 1.49, 1.99, 2.49, 2.99, 3.99, 4.99, 5.99, 6.99, 7.99, 9.99, 11.99, 14.99],
  source: "cassette",
  note: "Illustrative frame written by hand. Shares and intensities are estimates, not survey data.",
  names: UK_NAMES,
  segments: [
    { id: "fresher", name: "First-years in college", share: 0.27, budget: [25, 70], priceSens: 0.7, scepticism: 0.45, tech: 0.8, group: [3, 6], ages: [18, 19], blurb: "Catered or self-catered in college, about to choose housemates and a house for next year." },
    { id: "liveout", name: "Second-years living out", share: 0.24, budget: [30, 80], priceSens: 0.65, scepticism: 0.5, tech: 0.78, group: [4, 7], ages: [19, 21], blurb: "First shared house. First bills, first landlord, first spreadsheet." },
    { id: "finalist", name: "Finalists", share: 0.2, budget: [30, 90], priceSens: 0.6, scepticism: 0.55, tech: 0.75, group: [3, 6], ages: [20, 23], blurb: "Dissertation and job hunt at the same time." },
    { id: "intl", name: "International students", share: 0.12, budget: [40, 140], priceSens: 0.45, scepticism: 0.6, tech: 0.8, group: [1, 4], ages: [18, 26], blurb: "New country, new rules, higher stakes on every form." },
    { id: "pgt", name: "Taught postgraduates", share: 0.11, budget: [35, 110], priceSens: 0.55, scepticism: 0.6, tech: 0.72, group: [1, 3], ages: [21, 30], blurb: "One intense year, job search from week one." },
    { id: "phd", name: "Research postgraduates", share: 0.06, budget: [45, 120], priceSens: 0.5, scepticism: 0.7, tech: 0.7, group: [1, 2], ages: [23, 34], blurb: "Here for years, sceptical of anything that sounds like an app." },
  ],
  pains: [
    {
      id: "tenancy", shared: true, name: "Signing a tenancy they don't understand",
      line: "I'm about to sign a twelve-page contract and I don't know what half of it means.",
      workaround: "Ask a parent and hope", spend: 0.5,
      by: { fresher: [0.78, 0.8], liveout: [0.55, 0.6], finalist: [0.3, 0.45], intl: [0.7, 0.85], pgt: [0.5, 0.6], phd: [0.3, 0.45] },
      names: ["Fine Print", "ClauseCheck", "SignSafe", "Keystone"],
    },
    {
      id: "bills", shared: true, name: "Splitting bills and chasing housemates",
      line: "Every month I'm the one chasing four people for the gas money.",
      workaround: "A spreadsheet and awkward messages", spend: 4,
      by: { fresher: [0.15, 0.3], liveout: [0.8, 0.75], finalist: [0.7, 0.65], intl: [0.4, 0.5], pgt: [0.35, 0.45], phd: [0.3, 0.4] },
      names: ["Squarely", "Evens", "Housepot", "Fairshare"],
    },
    {
      id: "jobs", name: "Internship and graduate applications",
      line: "Forty applications, three replies. Each one takes an evening.",
      workaround: "Careers appointments and a lot of copy and paste", spend: 1,
      by: { fresher: [0.25, 0.35], liveout: [0.6, 0.65], finalist: [0.85, 0.9], intl: [0.7, 0.85], pgt: [0.8, 0.8], phd: [0.35, 0.5] },
      names: ["Shortlist", "Callback", "Applywise", "Offerly"],
    },
    {
      id: "modules", name: "Choosing modules and supervisors blind",
      line: "I picked my modules off a two-line description and a rumour.",
      workaround: "Ask the year above", spend: 0,
      by: { fresher: [0.55, 0.5], liveout: [0.6, 0.55], finalist: [0.35, 0.5], intl: [0.5, 0.55], pgt: [0.45, 0.55], phd: [0.1, 0.3] },
      names: ["Pathfinder", "Syllabus", "Options", "Second Opinion"],
    },
    {
      id: "socadmin", shared: true, name: "Running a society on spreadsheets",
      line: "I'm treasurer, which means I own a spreadsheet nobody else understands.",
      workaround: "Shared spreadsheets and group chats", spend: 0.5,
      by: { fresher: [0.06, 0.4], liveout: [0.22, 0.6], finalist: [0.2, 0.6], intl: [0.08, 0.4], pgt: [0.06, 0.4], phd: [0.04, 0.3] },
      names: ["Quorum", "Treasurer", "Exec", "Standing Order"],
    },
    {
      id: "food", shared: true, name: "Cooking decently on a budget",
      line: "I've had pesto pasta four nights running.",
      workaround: "Meal deals and takeaway", spend: 12,
      by: { fresher: [0.3, 0.35], liveout: [0.7, 0.6], finalist: [0.6, 0.5], intl: [0.6, 0.6], pgt: [0.6, 0.5], phd: [0.5, 0.45] },
      names: ["Scran", "Big Shop", "Batch", "Tea"],
    },
    {
      id: "deadlines", name: "Keeping on top of summatives",
      line: "Three summatives land in the same week and I find out on the Sunday.",
      workaround: "A wall planner they stop updating", spend: 0,
      by: { fresher: [0.6, 0.55], liveout: [0.65, 0.55], finalist: [0.7, 0.65], intl: [0.6, 0.6], pgt: [0.7, 0.65], phd: [0.4, 0.5] },
      names: ["Sunday", "Week Six", "Due", "Summative"],
    },
    {
      id: "visa", name: "Visa and immigration paperwork",
      line: "One wrong form and I can't stay. Nobody will give me a straight answer.",
      workaround: "Forums and an overbooked advice desk", spend: 3,
      by: { fresher: [0.02, 0.3], liveout: [0.02, 0.3], finalist: [0.03, 0.3], intl: [0.85, 0.9], pgt: [0.35, 0.8], phd: [0.3, 0.75] },
      names: ["Clearance", "Paperwork", "Stamp", "Good Standing"],
    },
  ],
  channels: [
    { id: "chat", name: "College and house group chats", reach: { fresher: 0.7, liveout: 0.6, finalist: 0.45, intl: 0.4, pgt: 0.2, phd: 0.1 }, cost: 0.01 },
    { id: "soc", name: "Society and JCR partnerships", reach: { fresher: 0.5, liveout: 0.45, finalist: 0.35, intl: 0.3, pgt: 0.15, phd: 0.08 }, cost: 0.03 },
    { id: "social", name: "Paid Instagram and TikTok", reach: { fresher: 0.6, liveout: 0.6, finalist: 0.5, intl: 0.55, pgt: 0.45, phd: 0.3 }, cost: 0.14 },
    { id: "email", name: "Department newsletters", reach: { fresher: 0.3, liveout: 0.3, finalist: 0.4, intl: 0.5, pgt: 0.5, phd: 0.55 }, cost: 0.02 },
    { id: "posters", name: "Posters in colleges and the library", reach: { fresher: 0.45, liveout: 0.25, finalist: 0.3, intl: 0.3, pgt: 0.2, phd: 0.15 }, cost: 0.04 },
  ],
  forms: [
    { id: "check", name: "Instant document check", does: "reads the document and flags what matters in seconds", build: 0.95, effort: 0.15, fit: { tenancy: 0.9, visa: 0.7, jobs: 0.45, modules: 0.2, bills: 0.15, socadmin: 0.2, food: 0.05, deadlines: 0.15 } },
    { id: "draft", name: "Drafts it for you", does: "writes the first version so you only have to edit", build: 0.9, effort: 0.25, fit: { jobs: 0.8, tenancy: 0.55, visa: 0.55, socadmin: 0.5, modules: 0.2, bills: 0.3, deadlines: 0.25, food: 0.1 } },
    { id: "plan", name: "Personal planner", does: "builds a plan around your week and keeps it current", build: 0.85, effort: 0.35, fit: { food: 0.8, deadlines: 0.85, modules: 0.5, jobs: 0.45, bills: 0.35, socadmin: 0.4, tenancy: 0.1, visa: 0.3 } },
    { id: "match", name: "Matches you to the right option", does: "compares the options against what you care about", build: 0.75, effort: 0.3, fit: { modules: 0.9, jobs: 0.55, tenancy: 0.3, food: 0.3, visa: 0.2, bills: 0.2, socadmin: 0.2, deadlines: 0.2 } },
    { id: "split", name: "Fair-split calculator and chaser", does: "works out who owes what and does the chasing", build: 0.8, effort: 0.4, fit: { bills: 0.92, socadmin: 0.6, food: 0.25, tenancy: 0.2, jobs: 0.05, modules: 0.05, deadlines: 0.05, visa: 0.05 } },
    { id: "autopilot", name: "Runs the admin on autopilot", does: "takes the recurring admin off your hands entirely", build: 0.5, effort: 0.55, fit: { socadmin: 0.9, bills: 0.7, deadlines: 0.5, visa: 0.45, jobs: 0.5, tenancy: 0.25, food: 0.2, modules: 0.15 } },
  ],
  voices: {
    price: ["{price}? Not on my own.", "I'd pay if the whole house split it.", "That's two meal deals. No.", "Free version or I'm out.", "Maybe at half that."],
    trust: ["Who checks the checker?", "Sounds great. Is it legit though?", "I'd want to try it before paying.", "Has anyone at Durham actually used this?"],
    need: ["Not my problem, honestly.", "I don't have that issue.", "Wouldn't use it."],
    effort: ["Can't be bothered setting that up.", "If it takes more than a minute, no.", "Another app? No thanks."],
    rival: ["Went with {rival} instead.", "{rival} does it for less.", "Already picked {rival}."],
    yes: ["Sorted. Take my money.", "{each} to stop the stress? Yes.", "Sending this to the house chat now.", "Finally. Yes.", "Cheaper than getting it wrong."],
  },
};

export const CITIES: City[] = [
  {
    id: "blr", city: "Bengaluru", country: "India", lat: 12.97, lon: 77.59, lang: "en-IN",
    currency: { code: "INR", symbol: "₹" }, fx: 107,
    ladder: [19, 29, 49, 79, 99, 149, 199, 299, 399, 499],
    budgetMul: 34, priceSensShift: 0.12, scepticismShift: 0.05, size: 180000,
    market: "students and young renters in Bengaluru",
    channels: ["WhatsApp groups", "College clubs and fests", "Instagram ads", "Campus newsletters", "Posters in PGs and hostels"],
  },
  {
    id: "los", city: "Lagos", country: "Nigeria", lat: 6.52, lon: 3.38, lang: "en-NG",
    currency: { code: "NGN", symbol: "₦" }, fx: 2050,
    ladder: [200, 300, 500, 800, 1000, 1500, 2000, 3000, 5000],
    budgetMul: 420, priceSensShift: 0.15, scepticismShift: 0.1, size: 250000,
    market: "students and young renters in Lagos",
    channels: ["WhatsApp groups", "Campus associations", "Instagram ads", "Telegram communities", "Posters around campus"],
  },
  {
    id: "sao", city: "São Paulo", country: "Brazil", lat: -23.55, lon: -46.63, lang: "pt-BR",
    currency: { code: "BRL", symbol: "R$" }, fx: 7.3,
    ladder: [2.9, 4.9, 7.9, 9.9, 14.9, 19.9, 24.9, 29.9, 39.9],
    budgetMul: 3.6, priceSensShift: 0.08, scepticismShift: 0.04, size: 300000,
    market: "students and young renters in São Paulo",
    channels: ["Grupos de WhatsApp", "Atléticas e centros acadêmicos", "Anúncios no Instagram", "E-mails da faculdade", "Cartazes nas repúblicas"],
  },
];

export const HOME = { city: "Durham", lat: 54.78, lon: -1.57 };

// ------------------------------------------------------------ business copy

const SAMPLE_CONTRACT = `12.1 The Tenant shall pay six months' rent in advance prior to the commencement of the tenancy.
14.3 A renewal administration fee of £150 per tenant is payable upon any extension.
17.2 The Landlord or his agents may enter the Property at any time without notice for inspection.
21.1 The deposit of £650 per tenant shall be held by the Landlord in his personal account for the duration of the tenancy.
23.4 This agreement is for a fixed term of 12 months and the Tenant may not end it early under any circumstances.
26.1 The Tenant shall keep the Property clean and report any disrepair promptly.`;

const SAMPLE_CONTRACT_REPORT = `## Verdict
Four clauses in this agreement can't be enforced under the law in England as it stands from 1 May 2026. Don't sign until they are changed.

## Clause 12.1: six months' rent in advance
**Not allowed.** Since 1 May 2026 a landlord can't ask for or accept more than one month's rent in advance (Renters' Rights Act 2025).
> Say: "Rent in advance is now capped at one month, so we'll pay monthly from the start date."

## Clause 14.3: £150 renewal fee
**Not allowed.** Renewal and admin fees are prohibited payments under the Tenant Fees Act 2019. A landlord who charges one can be fined and has to repay it.
> Say: "Renewal fees are banned under the Tenant Fees Act, so please remove clause 14.3."

## Clause 17.2: entry at any time without notice
**Not allowed.** You have a right to live in the property undisturbed. Except in an emergency, a landlord must give at least 24 hours' written notice and come at a reasonable time.
> Say: "Please change this to 24 hours' written notice, except in an emergency."

## Clause 21.1: deposit held in the landlord's own account
**Not allowed.** A deposit must be protected in a government-approved scheme within 30 days, and you must be told which one. If it isn't, a court can award you between one and three times the deposit.
> Say: "Which scheme will protect our deposit, and when will we get the certificate?"

## Clause 23.4: twelve-month fixed term with no exit
**No longer works this way.** Fixed terms ended for most private tenancies on 1 May 2026. Your tenancy rolls month to month and you can leave by giving two months' notice. Purpose-built student halls can be exempt; a shared house is not.

## Clause 26.1: keep it clean, report disrepair
**Fine.** A normal, fair term.

## Message to send
Hi, thanks for sending the agreement over. Before we sign, four clauses need changing to match current law: 12.1 (rent in advance is capped at one month), 14.3 (renewal fees are banned), 17.2 (24 hours' notice for visits) and 21.1 (the deposit has to go into an approved scheme). Could you send an updated version? Thanks.

## When to bring in a person
If the agent refuses to change these, take this report to your students' union advice service before you sign anything.`;

const SAMPLE_HOUSE = "Five of us. Amara has the box room. Jonny has the big room with the en suite. Priya is home in Leeds most weekends. Tom works from home three days a week. Ellie is average on everything.";
const SAMPLE_BILLS = "Rent £2,750. Gas and electricity £310. Broadband £42. Water £48.";

const SAMPLE_SPLIT_REPORT = `## The split
- **Amara** pays **£530.39** a month. Box room, so a smaller share of the rent.
- **Jonny** pays **£728.39**. Largest room with its own bathroom.
- **Priya** pays **£617.11**. Away most weekends, so less of the energy bill.
- **Tom** pays **£644.73**. Home three working days a week, so more of the energy bill.
- **Ellie** pays **£629.39**. The baseline.

## How it was worked out
**Rent, £2,750.** Weighted by room: box room 0.82, en suite 1.18, the other three 1.00. That gives £451, £649 and £550 each.
**Gas and electricity, £310.** Weighted by time at home: Priya 0.8, Tom 1.25, everyone else 1.0. That gives £49.11, £76.73 and £61.39 each.
**Broadband £42 and water £48.** Split evenly: £18.00 each.
The five totals add up to £3,150.01. The extra penny is rounding.

## If someone disagrees
Change a weight and the whole split updates for everyone. The usual argument is the en suite: at 1.10 instead of 1.18, Jonny pays £694.23 and the other four pay between £7 and £9 more each.

## Reminders, ready to send
> Hi Jonny, your share for March is £728.39 (rent £649, energy £61.39, broadband and water £18). Due Friday. Working is in the house link if you want to check it.

> Hi Priya, your share for March is £617.11. You're on the lower energy rate because you're away at weekends. Due Friday.`;

const SAMPLE_ADVERT = "Graduate Analyst, regional energy consultancy, Newcastle. You will build models in Excel and Python, write short client reports, and present findings to non-specialists. We want numeracy, clear writing and evidence you can finish things.";
const SAMPLE_CV = "BSc Geography, Durham, predicted 2:1. Dissertation on flood risk using GIS. Treasurer of the hiking society, managed a £4,000 budget. Summer job at a garden centre. Python module in second year.";

const SAMPLE_APPLICATION_REPORT = `## What this employer is really asking for
Three things, in their words: numeracy, clear writing, and proof you finish things. Your CV has all three. It just doesn't say so yet.

## Your experience, rewritten for this role
- **Before:** "Dissertation on flood risk using GIS."
  **After:** "Built a flood-risk model for a 40 km² catchment in Python and GIS, and wrote up the findings for a non-specialist reader."
- **Before:** "Treasurer of the hiking society, managed a £4,000 budget."
  **After:** "Managed a £4,000 annual budget for a 120-member society; closed the year with every trip paid for and a surplus."
- **Before:** "Summer job at a garden centre."
  **After:** "Customer-facing role explaining technical product choices to people with no background in them."

Check the numbers before you send: I've assumed 40 km² and 120 members. Replace them with the real figures.

## Cover note
I'm a final-year geographer at Durham who likes turning messy data into a clear answer. For my dissertation I built a flood-risk model in Python and then had to explain it to people who had never opened a spreadsheet, which is most of what this role describes. As society treasurer I ran a £4,000 budget to the penny. I'd like to do the same kind of work on energy problems, in the North East, with you.

## What they will ask at interview
- "Tell us about a model you built and one thing that was wrong with it." Have the flood model's weakest assumption ready.
- "Explain a technical finding to someone who isn't technical." Practise the dissertation in three sentences.
- "When did you finish something difficult?" Use the treasurer year-end.`;

const DISCLAIMER = "Information to help you decide, not professional advice.";

/** Hand-written businesses for the pains most likely to win in Durham. */
export const SPEC_BANK: Record<string, Omit<Spec, "slug" | "name">> = {
  tenancy: {
    kind: "Tenancy contract check",
    tagline: "Know what you're signing before you sign it.",
    palette: { bg: "#EEF1FF", ink: "#14163A", accent: "#3D4BFF", soft: "#DDE1FF" },
    hero: {
      title: "Know what you're signing before you sign it.",
      sub: "Paste your tenancy agreement. In about twenty seconds you get the clauses the law no longer allows, the rest in plain English, and the message to send your landlord.",
      cta: "Check my contract",
    },
    points: [
      { title: "Built for the 2026 rules", body: "Checks against the Renters' Rights Act, the Tenant Fees Act and deposit protection law, so you know which clauses a landlord can't enforce." },
      { title: "One report for the whole house", body: "Check it once and share the report with everyone named on the contract." },
      { title: "Words you can send", body: "Every flag comes with a short, polite message to paste to your letting agent." },
    ],
    faq: [
      { q: "Is this legal advice?", a: "No. It's information to help you ask better questions. For a dispute, your students' union advice service or Shelter can act for you, and the report tells you when to go to them." },
      { q: "Why would I trust it?", a: "Every flag names the law it relies on, so you can check it yourself. If a housing adviser finds something we missed, you get your money back." },
      { q: "What happens to my contract?", a: "It's used to write your report and then deleted. We don't keep it." },
      { q: "My landlord says it's a standard contract.", a: "Standard contracts written before May 2026 often still contain terms the new law overrides. That's the most common thing we flag." },
    ],
    service: {
      title: "Check a contract",
      intro: "Paste the whole agreement, or just the clauses that worry you.",
      fields: [
        { id: "contract", label: "Tenancy agreement", type: "textarea", placeholder: "Paste the agreement here", sample: SAMPLE_CONTRACT },
        { id: "situation", label: "Anything we should know?", type: "text", placeholder: "Five of us, moving in July, landlord wants six months upfront", sample: "Five of us, shared house in Durham, moving in on 1 July." },
      ],
      button: "Check my contract",
      system:
        "You check residential tenancy agreements for student renters in England. Apply the law as in force from 1 May 2026: the Renters' Rights Act 2025 (periodic tenancies, tenants may leave on two months' notice, rent in advance capped at one month, no rental bidding, with an exemption for qualifying purpose-built student accommodation), the Tenant Fees Act 2019 (prohibited payments), tenancy deposit protection under the Housing Act 2004 (approved scheme within 30 days, penalty of one to three times the deposit), and the landlord's duty to give 24 hours' written notice before entering except in an emergency. Write a report with these sections: a one-paragraph Verdict; one section per clause quoted from the agreement, starting with a bold status (Not allowed, Unfair or unclear, or Fine), a plain-English reason naming the law, and a short quoted line the tenant can send; then a Message to send; then When to bring in a person. Use '## ' headings, '**bold**' for the status, and '> ' for the suggested wording. Do not invent law. If a clause depends on facts you don't have, say what you would need to know. This is information, not legal advice.",
      resultTitle: "Your report",
      sample: SAMPLE_CONTRACT_REPORT,
    },
    staff: {
      name: "Maya",
      greeting: "Hi, I'm Maya. Ask me anything about checking a tenancy agreement.",
      persona: "Warm, direct, on the tenant's side. Explains housing law in plain English and never pretends to be a solicitor.",
    },
    pricing: { unit: "check", group: "house", note: "Pay once. Check as many drafts of the same agreement as you need." },
    disclaimer: DISCLAIMER,
  },
  bills: {
    kind: "Fair bill splitting for shared houses",
    tagline: "Split the bills without splitting the house.",
    palette: { bg: "#EDFAF2", ink: "#0F2A1D", accent: "#0B9455", soft: "#CFF0DD" },
    hero: {
      title: "Split the bills without splitting the house.",
      sub: "Say who lives there and what the bills are. You get a split everyone can live with, the working behind it, and the reminders written for you.",
      cta: "Work out our split",
    },
    points: [
      { title: "Fair, not just equal", body: "The box room pays less rent. The housemate who's away every weekend pays less heating. Everyone sees the working, so nobody has to argue." },
      { title: "It does the chasing", body: "Reminders go out with the amount and the reason, so it's never you asking." },
      { title: "Your bills stay yours", body: "No bundled package and no markup. You keep your own suppliers and tariffs." },
    ],
    faq: [
      { q: "Why not just use a spreadsheet?", a: "You can. This is for the house where the spreadsheet has one owner and four people who ignore it." },
      { q: "Is this a bills package?", a: "No. Bills packages add a markup to your energy. This doesn't touch your bills, only who pays what." },
      { q: "What if someone refuses the split?", a: "Everyone sees the same working. Change an assumption and the split updates for all of you." },
      { q: "Do you hold our money?", a: "No. Payments go straight between housemates." },
    ],
    service: {
      title: "Work out a split",
      intro: "Describe the house the way you'd explain it to a friend.",
      fields: [
        { id: "house", label: "Who lives there, and what's different about their rooms or habits?", type: "textarea", placeholder: "Five of us. One box room, one en suite…", sample: SAMPLE_HOUSE },
        { id: "bills", label: "Monthly bills", type: "textarea", placeholder: "Rent, energy, broadband, water", sample: SAMPLE_BILLS },
      ],
      button: "Work out our split",
      system:
        "You work out fair splits of rent and household bills for shared houses. From the description, assign each housemate a rent weight based on their room and a usage weight for energy based on time at home; split fixed services evenly unless told otherwise. Show: a section 'The split' with one bullet per person giving their monthly total in bold and a one-line reason; a section 'How it was worked out' with the weights and the arithmetic for each bill; a section 'If someone disagrees' showing how one changed weight would move the numbers; and a section 'Reminders, ready to send' with two short, friendly messages as quotes. Check that the totals add up to the bills and say so. Use '## ' headings, '- ' bullets, '**bold**' and '> ' quotes. Use the currency in the input.",
      resultTitle: "Your split",
      sample: SAMPLE_SPLIT_REPORT,
    },
    staff: {
      name: "Jas",
      greeting: "Hi, I'm Jas. Tell me about your house and I'll explain how a fair split would work.",
      persona: "Easy-going and practical. Good at defusing money arguments between friends.",
    },
    pricing: { unit: "month", group: "house", note: "One price covers everyone in the house. Cancel any time." },
    disclaimer: "A suggested split, not a contract. Your tenancy agreement decides who is legally liable.",
  },
  jobs: {
    kind: "Application tailoring for students",
    tagline: "Forty applications, three replies. Change the ratio.",
    palette: { bg: "#FFF3EA", ink: "#2B1408", accent: "#E4520B", soft: "#FFDCC6" },
    hero: {
      title: "Forty applications, three replies. Change the ratio.",
      sub: "Paste a job advert and your CV. You get your real experience rewritten for that role, a cover note, and the questions they will ask at interview.",
      cta: "Tailor my application",
    },
    points: [
      { title: "Tailored, not made up", body: "It only uses what's true about you. It reorders and rewords your real experience in the employer's language." },
      { title: "An evening back per application", body: "The first draft takes a minute. You spend your time checking it, not starting it." },
      { title: "Ready for the interview too", body: "Every draft comes with the three questions this advert makes most likely." },
    ],
    faq: [
      { q: "Will it sound like AI?", a: "Recruiters object to generic applications, not edited ones. It keeps your facts and shows every change it makes, so the final words are yours." },
      { q: "Is this cheating?", a: "It's what a careers adviser does: help you say what you've done in the employer's terms." },
      { q: "What if it gets a detail wrong?", a: "Anything it had to assume is flagged for you to check before you send." },
      { q: "Does it apply for me?", a: "No. You stay in control of what gets sent and where." },
    ],
    service: {
      title: "Tailor an application",
      intro: "Paste the advert and whatever CV you have. Rough is fine.",
      fields: [
        { id: "advert", label: "Job advert", type: "textarea", placeholder: "Paste the advert", sample: SAMPLE_ADVERT },
        { id: "cv", label: "Your CV or notes", type: "textarea", placeholder: "Paste your CV, or just list what you've done", sample: SAMPLE_CV },
      ],
      button: "Tailor my application",
      system:
        "You help students tailor job applications. Never invent experience. From the advert, name the two or three things the employer is really asking for. Then write: a section 'What this employer is really asking for'; a section 'Your experience, rewritten for this role' with before and after bullets, flagging any number or detail you had to assume so the student can correct it; a section 'Cover note' of about ninety words in a natural first-person voice; and a section 'What they will ask at interview' with three likely questions and what to prepare for each. Use '## ' headings, '- ' bullets and '**bold**'.",
      resultTitle: "Your tailored application",
      sample: SAMPLE_APPLICATION_REPORT,
    },
    staff: {
      name: "Rowan",
      greeting: "Hi, I'm Rowan. Ask me how tailoring works or what makes an application land.",
      persona: "Encouraging and specific, like the best careers adviser you've met. Honest about what recruiters notice.",
    },
    pricing: { unit: "month", group: "house", note: "Unlimited applications while you're searching. Cancel the day you get the offer." },
    disclaimer: "Check every draft before you send it. You are responsible for what you submit.",
  },
};

/** Local copy for the flagship business. Other businesses fall back to English with the local price. */
export const LOCALE_BANK: Record<string, Record<string, { hero: { title: string; sub: string; cta: string }; tagline: string; localPain: string; greeting: string }>> = {
  tenancy: {
    blr: {
      hero: {
        title: "Know what you're signing before you pay ten months' deposit.",
        sub: "Paste your rental agreement. You get the lock-in clauses, deposit deductions and painting charges to push back on before you sign.",
        cta: "Check my agreement",
      },
      tagline: "Know what you're signing before you pay the deposit.",
      localPain: "Deposits of five to ten months' rent, lock-in periods, and painting charges taken on the way out.",
      greeting: "Namaskara! I'm Maya. Paste your rental agreement and I'll tell you what to push back on.",
    },
    los: {
      hero: {
        title: "Know what you're signing before you pay a year upfront.",
        sub: "Paste your tenancy agreement. You get the agency and legal fees, caution-fee terms and notice clauses to question before you pay.",
        cta: "Check my agreement",
      },
      tagline: "Know what you're signing before you pay.",
      localPain: "A year or two of rent upfront, plus agency, legal and caution fees on top.",
      greeting: "Hello! I'm Maya. Send me your tenancy agreement before you pay anything.",
    },
    sao: {
      hero: {
        title: "Saiba o que você está assinando antes de assinar.",
        sub: "Cole seu contrato de aluguel. Você recebe as multas, os reajustes e as exigências de garantia que vale negociar antes de assinar.",
        cta: "Analisar meu contrato",
      },
      tagline: "Saiba o que você está assinando.",
      localPain: "Exigência de fiador ou caução, reajuste anual e multa por rescisão antecipada.",
      greeting: "Olá! Eu sou a Maya. Cole seu contrato de aluguel e eu digo o que negociar antes de assinar.",
    },
  },
};
