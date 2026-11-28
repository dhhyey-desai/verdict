# Verdict

One sentence in. A running business out.

Verdict takes a business idea and tests it on 21,800 simulated customers, one for every student in Durham. It finds the version of the idea they actually choose, builds that version into a working business, launches it, runs it, and relaunches it in other cities.

Built at Entrepreneurs Durham Build Day 2, 28 November 2026.

## Why

Coding agents such as Claude Code and Codex will build any app you ask for. None of them tell you whether anyone wants it. Building is nearly free now, so the scarce thing is knowing what to build. Verdict does that part first, then builds.

## Six steps

You make the calls. All 21,800 simulated customers answer each one.

1. **The idea.** One sentence. Verdict finds the problem behind it and who has it, then asks what you would charge.
2. **Test and fix.** Everyone is offered it. You see how many would pay and why the rest walked away, then choose what to change: the price, how people pay, where it is advertised, or who it is for. The crowd answers each change at once.
3. **The verdict.** Verdict tests all 1,820 versions of the idea on every person and says build it, or don't. It shows its best version next to yours, with the reason for each difference.
4. **Build it.** The chosen version becomes a working business: a website, the product itself, a price, and an assistant that answers questions.
5. **Run it.** A simulated first week. The business reports by voice, tests its own changes on the crowd, and asks you before it changes the live site.
6. **Go global.** Pick a city. The idea is tested again on 6,000 simulated locals, with a local price and a local-language site.

## Run it

```bash
npm install
npm run build
npm start
```

Open http://localhost:3000. `npm run dev` also works, but loads more slowly.

Keys: Enter presses the gold button, 1 to 4 pick an option, right and left arrows move between steps. Add `?crowd=5000` to the link to run a smaller crowd on a slow laptop.

## What is real, and what was prepared

Worked out live, every time:

- All 21,800 people, and every decision each of them makes (`lib/sim.ts`).
- All 1,820 versions of each idea, each tested on every person (`searchIdea` in `lib/sim.ts`).
- The launch-week experiments, and the re-test in each city (`lib/global.ts`).
- One engine that renders any business from a description (`components/Storefront.tsx`).

Prepared in advance (`lib/cassette.ts`, `lib/ideas.ts`):

- The estimates behind the Durham crowd. They are estimates, not survey data.
- The five example ideas, their website copy, and the example result each product returns. A sentence typed on the first screen is matched to one of the five by its words.
- The three example cities.

With a language model connected (`ANTHROPIC_API_KEY`, see `.env.example`), business copy is written on the spot and each product answers whatever is pasted into it. That path is written but was not exercised during the build day.

Customers are simulated. The numbers rank ideas against each other; they do not promise revenue.

## Stack

Next.js 16, React 19, TypeScript. The simulation runs in the browser. Voice uses the browser's speech engine, or ElevenLabs when `ELEVENLABS_API_KEY` is set.
