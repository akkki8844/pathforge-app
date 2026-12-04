import { useRef, useState } from "react";
import * as AccordionPrimitive from "@radix-ui/react-accordion";
import { motion } from "framer-motion";
import { Link } from "react-router-dom";
import { FAQS } from "@/data/faq";
import { EASE, useCalm, useMounted } from "./motion";
import { DragSticker, NoteSticker } from "./collegeStickers";
import { NotoSticker } from "./emoji";
import { MemeWindow } from "./memes";
import { clipMax, openMax } from "./maxStore";

/**
 * Every question from /faq, each in its own white row, with a plus that turns
 * into a cross when it opens. Answers stay mounted (only their height
 * animates), so the prerendered page carries all of them.
 */
export function FaqSection() {
  const ref = useRef<HTMLElement>(null);
  const [open, setOpen] = useState("");
  const calm = useCalm();
  const mounted = useMounted();

  return (
    <section ref={ref} id="faq" aria-labelledby="lp-faq-title" className="relative scroll-mt-16 mx-auto mt-[7rem] max-w-[78rem] px-5 pb-[3rem] sm:px-6 lg:mt-[9rem]">
      <div className="text-center">
        <span className="mb-5 inline-block rounded-full border border-black/25 px-3 py-1 text-[0.75rem] font-medium uppercase tracking-[0.04em] text-[#3a3a3c]">
          faq
        </span>
        <h2 id="lp-faq-title" className="text-[2.6rem] font-medium leading-[1.05] tracking-[-0.04em] text-[#0a0a0a] sm:text-[4rem]">
          frequently asked questions
        </h2>
        <p className="mt-3 text-[1.05rem] text-[#1d1d1f] sm:text-[1.15rem]">
          what to know about pathforge, privacy, and getting started.
        </p>
      </div>

      {mounted && (
        <div className="pointer-events-none absolute inset-0 hidden xl:block [&>*]:pointer-events-auto">
          <DragSticker bounds={ref} label="sticky note" className="right-[2%] top-[14rem]" rotate={6} delay={0.3}>
            <NoteSticker>
              still stuck?
              <br />
              ask us anything
            </NoteSticker>
          </DragSticker>
          <DragSticker bounds={ref} label="thinking face" className="left-[6%] top-[22rem]" rotate={-8} delay={0.4}>
            <NotoSticker code="1f914" size={72} />
          </DragSticker>
          <DragSticker bounds={ref} label="puppy clip" className="left-[3%] top-[31rem]" rotate={-4} delay={0.45} hoverScale={1.1} onTap={() => openMax(clipMax("dogtail", "when your essay finally clicks"))}>
            <MemeWindow name="dogtail" caption="when your essay finally clicks" file="good-essay-day.mp4" w={120} h={150} />
          </DragSticker>
          <DragSticker bounds={ref} label="buffalo clip" className="right-[3%] top-[44rem]" rotate={5} delay={0.55} hoverScale={1.1} onTap={() => openMax(clipMax("buffalo", "me charging into senior year"))}>
            <MemeWindow name="buffalo" caption="me charging into senior year" file="senior-year.mp4" w={168} h={104} />
          </DragSticker>
          <DragSticker bounds={ref} label="eyes" className="right-[8%] top-[34rem]" rotate={6} delay={0.5}>
            <NotoSticker code="1f440" size={56} />
          </DragSticker>
        </div>
      )}

      <AccordionPrimitive.Root
        type="single"
        collapsible
        value={open}
        onValueChange={setOpen}
        className="mx-auto mt-12 flex max-w-[52rem] flex-col gap-2"
      >
        {FAQS.map((item, i) => {
          const isOpen = open === item.q;
          return (
            <motion.div
              key={item.q}
              initial={{ opacity: 0, y: calm ? 0 : 10 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, margin: "0px 0px -6% 0px" }}
              transition={{ duration: 0.4, delay: i * 0.04, ease: EASE }}
            >
              <AccordionPrimitive.Item value={item.q} className="rounded-[0.6rem] bg-white">
                <AccordionPrimitive.Header className="m-0">
                  <AccordionPrimitive.Trigger className="flex w-full items-center justify-between gap-6 rounded-[0.6rem] px-5 py-[1.05rem] text-left text-[1.02rem] font-normal text-[#0a0a0a] outline-none focus-visible:ring-2 focus-visible:ring-[#0b84ff] sm:text-[1.1rem]">
                    {item.q.charAt(0).toLowerCase() + item.q.slice(1)}
                    <motion.svg
                      aria-hidden="true"
                      viewBox="0 0 16 16"
                      className="size-4 shrink-0 text-[#0a0a0a]"
                      animate={{ rotate: isOpen ? 45 : 0 }}
                      transition={{ duration: 0.3, ease: EASE }}
                    >
                      <path d="M8 1.5v13M1.5 8h13" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                    </motion.svg>
                  </AccordionPrimitive.Trigger>
                </AccordionPrimitive.Header>
                <AccordionPrimitive.Content forceMount asChild>
                  <motion.div
                    className="overflow-hidden"
                    aria-hidden={!isOpen}
                    initial={false}
                    animate={{ height: isOpen ? "auto" : 0, opacity: isOpen ? 1 : 0 }}
                    transition={{
                      height: { duration: 0.4, ease: EASE },
                      opacity: { duration: isOpen ? 0.3 : 0.15, delay: isOpen ? 0.08 : 0 },
                    }}
                  >
                    <p className="px-5 pb-5 pr-12 text-[0.97rem] leading-[1.6] text-[#595959]">{item.a}</p>
                  </motion.div>
                </AccordionPrimitive.Content>
              </AccordionPrimitive.Item>
            </motion.div>
          );
        })}
      </AccordionPrimitive.Root>

      <p className="mt-8 text-center text-[0.95rem] text-[#6e6e73]">
        more in the{" "}
        <Link to="/faq" className="text-[#0a0a0a] underline decoration-black/40 underline-offset-4 hover:decoration-black">
          full faq
        </Link>
        .
      </p>
    </section>
  );
}
