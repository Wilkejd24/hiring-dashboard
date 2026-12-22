import type { ReactNode } from "react";
import { ChevronDown, Hammer, Heart, RefreshCw, Users } from "@/app/ui/icons";

/**
 * The church's own words and photos from https://www.ccconbell.com/jobs, below
 * the open positions. Change them when the church changes its page. Only "How do
 * I apply?" differs: applications come in here, not by email.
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
    title: "Kids & Students",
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
    title: "Hometown Vibes",
    text: "Historic downtowns, weekend festivals, and Friday night football. Neighbors wave when you pull in the driveway, and people know their barista by name.",
  },
  {
    file: "explore",
    alt: "A dirt path through a sunlit green forest",
    title: "Room to Explore",
    text: "15,000 acres of forest preserve for hiking, biking, and horseback riding, plus orchards and pumpkin farms every fall.",
  },
  {
    file: "city",
    alt: "The Chicago skyline and lakefront at dusk, seen from above",
    title: "The City",
    text: "Forty-five minutes to the Loop: Wrigley, Soldier Field, the Art Institute, the lakefront, and some of the best food anywhere.",
  },
  {
    file: "lake",
    alt: "A sandy Lake Michigan shore with wooded dunes, seen from above",
    title: "Lake Michigan and Beyond",
    text: "Within two hours you can hike the Indiana Dunes, unwind in a southwest Michigan lake town, or cross into Wisconsin for the weekend.",
  },
];

const PILLARS = [
  { title: "Gather Faithfully", text: "Every Sunday at 9:30, every generation worships Jesus together. Sunday is where our church gets refueled for mission." },
  { title: "Grow Intentionally", text: "Our Growth Track moves people from curious to committed: Alpha, Rooted, the Planter Course, and Missional Communities." },
  { title: "Go Missionally", text: "We serve our neighbors across The Circle, the 15 or so communities around us, and partner with ministries from Joliet to South Sudan." },
];

const WORK = [
  { icon: Hammer, title: "Room to Build", text: "If God puts something on your heart, there's space to chase it. Staff here have real freedom to try new things and rethink how things are done." },
  { icon: Users, title: "Leaders Who Make Leaders", text: "We'd rather train three new leaders than be the best on the team. You'll be invested in, and you'll invest in others." },
  { icon: RefreshCw, title: "Gather, Grow, Go Together", text: "Teams huddle before they serve. Staff pray, plan, and grow side by side, and every role serves the whole church, not just one ministry." },
  { icon: Heart, title: "Healthy & Whole", text: "We care about who you are, not just what you produce. We look for disciples of Jesus who are grounded in daily disciplines and keep maturing in faith." },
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
        Absolutely. We gather every Sunday at 9:30a at 13400 Bell Road in Lemont, and you can watch online any time at{" "}
        <Inline href="https://www.ccconbell.com/watch">ccconbell.com/watch</Inline>. If you let us know you&apos;re coming, we&apos;d love to say hello.
      </>
    ),
  },
  {
    question: "What happens after I apply?",
    answer:
      "We try to be up front about our process. While every role requires a unique approach, in general, you can expect to fill out a written interview that helps you better think about the role and your fit on our team. If it looks like a good fit, we'll reach out to set up a first conversation, usually by phone or video. From there, finalists spend time with our staff and leaders in person, including a Sunday with us, so you can see the room and we can get to know you. Either way, we'll let you know where things stand.",
  },
  {
    question: "I don't see a role that fits. Can I still reach out?",
    answer: (
      <>
        Yes. We&apos;re always glad to meet people who love the church. Send a note to <Inline href="mailto:jobs@ccconbell.com">jobs@ccconbell.com</Inline>, and in the meantime, serving on a team is one
        of the best ways to get to know us. Find a team at <Inline href="https://www.ccconbell.com/serve">ccconbell.com/serve</Inline>.
      </>
    ),
  },
];

function Heading({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-3 text-center">
      <h2 id={id} className="church-title">
        {title}
      </h2>
      <p className="max-w-[860px] text-base min-[760px]:text-lg">{children}</p>
    </div>
  );
}

function PhotoGrid({ items }: { items: Photo[] }) {
  return (
    <ul className="m-0 grid list-none gap-x-4 gap-y-8 p-0 min-[560px]:grid-cols-2 min-[960px]:grid-cols-4">
      {items.map((item) => (
        <li key={item.file} className="mx-auto flex w-full max-w-[400px] flex-col items-center gap-3 text-center">
          {/* eslint-disable-next-line @next/next/no-img-element -- a resized static file */}
          <img src={`/careers/${item.file}.webp`} alt={item.alt} width={800} height={800} loading="lazy" className="aspect-square h-auto w-full rounded-[18px] object-cover shadow-card" />
          <h3 className="text-2xl font-extrabold leading-tight">{item.title}</h3>
          <p className="text-base min-[760px]:text-lg">{item.text}</p>
        </li>
      ))}
    </ul>
  );
}

export function ChurchStory() {
  return (
    <>
      <section aria-labelledby="who-title" className="on-dark grid gap-8 rounded-[18px] bg-[#5F483D] px-5 py-10 text-[#E8E6DC] min-[900px]:grid-cols-2 min-[900px]:gap-12 min-[900px]:px-16 min-[900px]:py-20">
        <div className="flex flex-col gap-4">
          <p className="text-[13px] font-bold uppercase text-[#E4BF8B]">Who we are</p>
          <h2 id="who-title" className="church-title uppercase text-white">
            An aircraft carrier, not a cruise ship.
          </h2>
          <p>
            In 1959, 24 families came together with one goal: help their neighbors find the love of Christ. Buildings, names, and leaders have changed since then, but the heart of Christ Community beats
            the same. We still exist to love our neighbors and point people to Jesus.
          </p>
          <p>
            That&apos;s why we&apos;re an aircraft carrier kind of church. An aircraft carrier doesn&apos;t measure success by how many are on board. It equips, launches, and refuels so the mission can go
            everywhere else. We celebrate not just how many people are coming in, but how many are going out: into kitchens, break rooms, and sidelines across The Circle.
          </p>
          <p>
            That shapes every staff role here. Your job isn&apos;t to do all the ministry yourself. It&apos;s to equip ordinary people to do it right where God has placed them, and to cheer them on when
            they go.
          </p>
        </div>
        <ol className="m-0 flex list-none flex-col gap-4 p-0">
          {PILLARS.map((pillar, index) => (
            <li key={pillar.title} className="flex gap-4 rounded-[14px] border border-[rgba(232,230,220,0.14)] bg-[rgba(232,230,220,0.06)] p-5">
              <span aria-hidden="true" className="flex size-11 shrink-0 items-center justify-center rounded-full bg-[#D89B4E] text-lg font-extrabold text-[#2D3338]">
                {String(index + 1).padStart(2, "0")}
              </span>
              <div>
                <h3 className="church-serif text-xl uppercase text-white">{pillar.title}</h3>
                <p className="mt-1 text-[15px]">{pillar.text}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>

      <section aria-labelledby="week-title" className="flex flex-col gap-8">
        <Heading id="week-title" title="A Week in the Life">
          There&apos;s a lot more to Christ Community than Sunday morning.
        </Heading>
        <PhotoGrid items={WEEK} />
      </section>

      <section aria-labelledby="work-title" className="flex flex-col gap-10 rounded-[18px] bg-[#EFE9DA] px-5 py-10 min-[760px]:px-10 min-[760px]:py-14">
        <Heading id="work-title" title="What It's Like to Work Here">
          We&apos;re a small staff with a big mission, so every role touches the whole church. You won&apos;t be handed a box to stay inside. You&apos;ll be handed a mission and room to run with it.
        </Heading>
        <ul className="m-0 grid list-none gap-8 p-0 min-[560px]:grid-cols-2 min-[960px]:grid-cols-4">
          {WORK.map(({ icon: Icon, title, text }) => (
            <li key={title} className="flex flex-col items-center gap-3 text-center">
              <Icon size={24} className="text-[#955733]" />
              <h3 className="text-2xl font-extrabold leading-tight">{title}</h3>
              <p className="text-base min-[760px]:text-lg">{text}</p>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="places-title" className="flex flex-col gap-8">
        <Heading id="places-title" title="Why We Love Southwest Chicagoland">
          Christ Community sits right where Lemont, Homer Glen, Palos, and Orland meet. Live here and you get the best of both worlds: real hometowns and open space all around you, and one of the
          greatest cities in the world just up the road.
        </Heading>
        <PhotoGrid items={PLACES} />
      </section>

      <section aria-labelledby="questions-title" className="flex flex-col gap-8">
        <Heading id="questions-title" title="Thinking About Applying?">
          Quick answers to the questions we hear most.
        </Heading>
        <div className="church-faq flex flex-col gap-3">
          {QUESTIONS.map(({ question, answer }) => (
            <details key={question} className="rounded-[14px] bg-[#EFE9DA] shadow-card">
              <summary className="flex min-h-14 cursor-pointer items-center justify-between gap-4 rounded-[14px] px-5 py-3 text-base font-bold">
                {question}
                <ChevronDown size={20} className="shrink-0" />
              </summary>
              <p className="max-w-[860px] px-5 pb-5 text-base">{answer}</p>
            </details>
          ))}
        </div>
      </section>
    </>
  );
}
