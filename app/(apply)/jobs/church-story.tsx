import type { ReactNode } from "react";
import { ChevronDown } from "@/components/icons/icons";

/**
 * The church's own words and photos, below the open positions, in the look of
 * its redesigned pages (https://www.ccconbell.com/about and /serve). Change them
 * when the church changes its site.
 */

type Photo = { file: string; alt: string; title: string; text: string };

const WEEK: Photo[] = [
  {
    file: "sunday",
    alt: "A man speaking from the stage on a Sunday, with drums behind him",
    title: "Sundays at 9:30",
    text: "One gathering for every generation. Teams huddle at 9:00 to pray, then we worship with modern songs and hymns, open the Scriptures, and send people back out refueled.",
  },
  {
    file: "growth-track",
    alt: "Volunteers in Rooted shirts making sandwiches at a long table",
    title: "Growth Track",
    text: "Alpha for exploring questions about faith, Rooted for growing in Christ and joining as a Covenant Member, and the Planter Course for launching Missional Communities.",
  },
  {
    file: "kids",
    alt: "Three young boys sitting together on a blanket",
    title: "Kids and students",
    text: "Bible teaching and groups for kids from birth through 5th grade, and a youth ministry for 6th through 12th grade.",
  },
  {
    file: "outreach",
    alt: "A large crowd in orange 6K shirts raising their hands in a park",
    title: "Out in the Circle",
    text: "We partner with local ministries to meet real needs, run Greater Goods, our thrift and community center, and support missionaries around the world.",
  },
];

const PLACES: Photo[] = [
  {
    file: "hometown",
    alt: "Neighbors in lawn chairs at an outdoor concert on a downtown street",
    title: "Hometown vibes",
    text: "Historic downtowns, weekend festivals, and Friday night football. Neighbors wave when you pull in the driveway, and people know their barista by name.",
  },
  {
    file: "explore",
    alt: "A dirt path through a sunlit green forest",
    title: "Room to explore",
    text: "15,000 acres of forest preserve for hiking, biking, and horseback riding, plus orchards and pumpkin farms every fall.",
  },
  {
    file: "city",
    alt: "The Chicago skyline and lakefront at dusk, seen from above",
    title: "The city",
    text: "Forty-five minutes to the Loop: Wrigley, Soldier Field, the Art Institute, the lakefront, and some of the best food anywhere.",
  },
  {
    file: "lake",
    alt: "A sandy Lake Michigan shore with wooded dunes, seen from above",
    title: "Lake Michigan and beyond",
    text: "Within two hours you can hike the Indiana Dunes, unwind in a southwest Michigan lake town, or cross into Wisconsin for the weekend.",
  },
];

const PILLARS = [
  { verb: "Gather", rest: "faithfully", text: "Every Sunday at 9:30, every generation worships Jesus together. Sunday is where our church gets refueled for mission." },
  { verb: "Grow", rest: "intentionally", text: "Our Growth Track is a set of courses that takes people from their first questions about faith to leading others." },
  { verb: "Go", rest: "missionally", text: "We serve our neighbors across The Circle, the 15 or so communities around us, and partner with ministries from Joliet to South Sudan." },
];

const WORK = [
  { title: "Room to build", text: "If God puts something on your heart, there's space to chase it. Staff here have real freedom to try new things and rethink how things are done." },
  { title: "Leaders who make leaders", text: "We'd rather train three new leaders than be the best on the team. You'll be invested in, and you'll invest in others." },
  { title: "Gather, grow, go together", text: "Teams huddle before they serve. Staff pray, plan, and grow side by side, and every role serves the whole church, not just one ministry." },
  { title: "Healthy and whole", text: "We care about who you are, not just what you produce. We look for disciples of Jesus who are grounded in daily disciplines and keep maturing in faith." },
];

/** A link inside a sentence: underlined, so it is not told apart by colour alone. */
function Inline({ href, children }: { href: string; children: ReactNode }) {
  return (
    // Inline padding makes a 44px target without moving the lines around it.
    <a href={href} className="py-[13px] font-semibold text-text underline underline-offset-4 [overflow-wrap:anywhere]">
      {children}
    </a>
  );
}

const QUESTIONS: { question: string; answer: ReactNode }[] = [
  { question: "How do I apply?", answer: "Each job description lists what to send. Choose a position on this page and click Apply." },
  {
    question: "How do I know if I'm a fit?",
    answer: (
      <>
        Fit matters to us. Before you apply, watch <Inline href="https://ccconbell.churchcenter.com/channels/25507/series/97688">Committed, our most recent vision series</Inline>, read our{" "}
        <Inline href="https://www.ccconbell.com/about">About page</Inline>, and come visit if you&apos;re nearby. Then ask yourself honestly: Do I want to go where Christ Community is going? If the answer is
        no, it&apos;s not a fit, and that&apos;s okay.
      </>
    ),
  },
  {
    question: "Can I visit before I apply?",
    answer: (
      <>
        Absolutely. We gather every Sunday at 9:30 AM at 13400 Bell Road in Lemont, and you can watch online any time at{" "}
        <Inline href="https://www.ccconbell.com/watch">ccconbell.com/watch</Inline>. If you let us know you&apos;re coming, we&apos;d love to say hello.
      </>
    ),
  },
  {
    question: "What happens after I apply?",
    answer:
      "We try to be up front about our process. While every role requires a unique approach, in general, you can expect to fill out a written interview that helps you better think about the role and your fit on our team. If it looks like a good fit, we'll reach out to set up a first conversation, usually by phone or video. From there, finalists spend time with our staff and leaders in person, including a Sunday with us, so you can see the room and we can get to know you. Either way, we'll let you know where things stand.",
  },
];

function PhotoGrid({ items, leaf = false }: { items: Photo[]; leaf?: boolean }) {
  return (
    <ul className="m-0 mt-10 grid list-none gap-x-8 gap-y-10 p-0 min-[560px]:grid-cols-2 min-[960px]:grid-cols-4">
      {items.map((item) => (
        <li key={item.file}>
          {/* eslint-disable-next-line @next/next/no-img-element -- a resized static file */}
          <img src={`/careers/${item.file}.webp`} alt={item.alt} width={800} height={800} loading="lazy" className={`h-auto w-full object-cover ${leaf ? "church-leaf aspect-square max-w-[320px]" : "aspect-[4/3]"}`} />
          <h3 className="mt-5 text-2xl font-bold leading-tight">{item.title}</h3>
          <p className="mt-2 text-[17px]">{item.text}</p>
        </li>
      ))}
    </ul>
  );
}

export function ChurchStory() {
  return (
    <>
      <section aria-labelledby="who-title" className="on-dark bg-[#5F483D] text-[#F7F2EB]">
        <div className="relative isolate flex min-h-[420px] flex-col justify-end min-[760px]:min-h-[640px]">
          {/* eslint-disable-next-line @next/next/no-img-element -- a resized static file */}
          <img src="/careers/carrier.webp" alt="An aircraft carrier at sea, its deck full of planes" width={1600} height={1075} loading="lazy" className="absolute inset-0 -z-20 size-full object-cover object-[50%_40%]" />
          <div aria-hidden="true" className="absolute inset-0 -z-10 bg-[linear-gradient(180deg,rgba(43,33,28,0.15)_30%,rgba(95,72,61,0.85)_78%,#5F483D_100%)]" />
          <h2 id="who-title" className="church-title max-w-[15em] px-5 pt-52 min-[760px]:px-12">
            We believe God has called us to be an aircraft carrier
          </h2>
        </div>
        <div className="px-5 pb-16 pt-8 min-[760px]:px-12 min-[760px]:pb-24">
          <div className="grid gap-x-16 gap-y-5 text-lg min-[900px]:grid-cols-2">
            <p className="church-lead">An aircraft carrier doesn&apos;t measure success by how many are on board. It equips, launches, and refuels so the mission can go everywhere else.</p>
            <div className="flex flex-col gap-4">
              <p>
                In 1959, 24 families came together with one goal: help their neighbors find the love of Christ. Buildings, names, and leaders have changed since then, but the heart of Christ Community
                beats the same. We still exist to love our neighbors and point people to Jesus.
              </p>
              <p>That shapes every staff role here. You equip people for the kitchens, break rooms, and sidelines where they already spend their week, and you cheer them on when they go.</p>
            </div>
          </div>
        </div>
      </section>

      <section aria-label="What we celebrate" className="church-band bg-[#EBE0C9]">
        <p className="church-metric max-w-[22em]">We celebrate not just how many people are coming in, but how many are going out.</p>
      </section>

      <section aria-labelledby="work-title" className="church-band">
        <h2 id="work-title" className="church-title">
          What it&apos;s like to work here
        </h2>
        <p className="church-lead mt-5 max-w-[36em]">
          We&apos;re a small staff with a big mission, so every role touches the whole church. You won&apos;t be handed a box to stay inside. You&apos;ll be handed a mission and room to run with it.
        </p>
        <ul className="m-0 mt-12 grid list-none gap-x-16 gap-y-9 p-0 min-[760px]:grid-cols-2">
          {WORK.map(({ title, text }) => (
            <li key={title} className="border-t-2 border-[#302F2E] pt-5">
              <h3 className="text-2xl font-bold leading-tight">{title}</h3>
              <p className="mt-2 text-lg">{text}</p>
            </li>
          ))}
        </ul>
        <h3 className="mt-16 text-2xl font-bold leading-tight">What we do together</h3>
        <ol className="m-0 mt-6 grid list-none gap-x-10 gap-y-8 p-0 min-[760px]:grid-cols-3">
          {PILLARS.map(({ verb, rest, text }) => (
            <li key={verb}>
              <h4 className="text-xl font-medium leading-tight">
                <span className="block text-[clamp(2.625rem,4.2vw,3.625rem)] font-black uppercase leading-none tracking-[-0.01em] text-[#955733]">{verb}</span> {rest}
              </h4>
              <p className="mt-3 text-[17px]">{text}</p>
            </li>
          ))}
        </ol>
      </section>

      <section aria-labelledby="week-title" className="church-band bg-[#EBE0C9]">
        <h2 id="week-title" className="church-title">
          A week in the life
        </h2>
        <p className="church-lead mt-5 max-w-[34em]">There&apos;s a lot more to Christ Community than Sunday morning.</p>
        <PhotoGrid items={WEEK} />
      </section>

      <section aria-labelledby="places-title" className="church-band">
        <h2 id="places-title" className="church-title max-w-[14em]">
          Why we love southwest Chicagoland
        </h2>
        <p className="church-lead mt-5 max-w-[38em]">
          Christ Community sits right where Lemont, Homer Glen, Palos, and Orland meet. Live here and you get the best of both worlds: real hometowns and open space all around you, and one of the
          greatest cities in the world just up the road.
        </p>
        <PhotoGrid items={PLACES} leaf />
      </section>

      <section aria-labelledby="questions-title" className="church-band bg-[#EBE0C9]">
        <h2 id="questions-title" className="church-title">
          Thinking about applying?
        </h2>
        <div className="church-faq mt-10 border-b-2 border-[#302F2E]">
          {QUESTIONS.map(({ question, answer }) => (
            <details key={question} className="border-t-2 border-[#302F2E]">
              <summary className="flex min-h-16 cursor-pointer items-center justify-between gap-4 py-4 text-xl font-bold leading-snug">
                {question}
                <ChevronDown size={24} className="shrink-0" />
              </summary>
              <p className="max-w-[46em] pb-7 text-lg">{answer}</p>
            </details>
          ))}
        </div>
      </section>

      <section aria-labelledby="no-role-title" className="church-band on-dark rounded-b-[18px] bg-[#526753] text-[#F7F2EB]">
        <h2 id="no-role-title" className="church-title">
          Don&apos;t see a role that fits?
        </h2>
        <p className="church-lead mt-5 max-w-[34em]">We&apos;re always glad to meet people who love the church. Send us a note and tell us a little about yourself.</p>
        <a href="mailto:jobs@ccconbell.com" className="church-button mt-7">
          Email jobs@ccconbell.com
        </a>
      </section>
    </>
  );
}
