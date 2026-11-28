# Cambrian

One sentence in. A running business out.

Cambrian takes a business idea and tests it on 21,800 simulated customers, one for every student in Durham. It finds the version of the idea they actually choose, builds that version into a working business, launches it, runs it, and relaunches it in other cities.

Built at Entrepreneurs Durham Build Day 2, 28 November 2026.

## The seven steps

1. **The idea.** An idea as its founder first describes it: the problem, the price, how people pay, where it is advertised, who it is for.
2. **The customers.** 21,800 simulated students, one for every student in Durham, each with their own budget, housemates and worries.
3. **First test.** Everyone is offered the idea as described. You see who buys, who walks away, and why.
4. **Improve.** Every version of the idea is tested on the same crowd: 13 prices, 4 ways to pay, 5 places to advertise, 7 audiences, 1,820 versions in all. The winner is explained as the shortest list of changes from the first guess.
5. **Build.** The winning version becomes a working business: a website, the product itself, a price, and an assistant that answers questions.
6. **Launch.** A simulated first week. The business reports by voice, tests its own changes on the crowd, and asks before it changes the live site.
7. **Go global.** The same idea is tested again on a local crowd in each new city, with a local price and a local-language site.

## Run it

```bash
npm install
npm run dev
```

Open http://localhost:3000. For a presentation, the production build loads faster:

```bash
npm run build
npm start
```

Keys: right and left arrows move between steps, space bar toggles auto-play. Add `&manual=1` to a link to start with auto-play off.

## What is real, and what was prepared

Worked out live, every time:

- All 21,800 people, and every decision each of them makes (`lib/sim.ts`).
- All 1,820 versions of each idea, each tested on every person (`searchIdea` in `lib/sim.ts`).
- The launch-week experiments, and the re-test in each city (`lib/global.ts`).
- One engine that renders any business from a description (`components/Storefront.tsx`).

Prepared in advance (`lib/cassette.ts`, `lib/ideas.ts`):

- The estimates behind the Durham crowd. They are estimates, not survey data.
- The five example ideas, their website copy, and the example result each product returns.
- The three example cities.

With a language model connected (`ANTHROPIC_API_KEY`, see `.env.example`), business copy is written on the spot and each product answers whatever is pasted into it. That path is written but was not exercised during the build day.

Customers are simulated. The numbers rank ideas against each other; they do not promise revenue.

## Stack

Next.js 16, React 19, TypeScript. The simulation runs in the browser. Voice uses the browser's speech engine, or ElevenLabs when `ELEVENLABS_API_KEY` is set.
