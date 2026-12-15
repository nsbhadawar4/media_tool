import type { Metadata } from 'next';
import { siteMetadataBase, supportEmail } from '@/lib/site';
import { notFound } from 'next/navigation';
import { ChevronDown, Mail } from 'lucide-react';
import { EnquiryForm } from '@/components/contact/EnquiryForm';
import { HeroSlider, type HeroSlide } from '@/components/marketing/HeroSlider';
import { MarketingShell } from '@/components/marketing/MarketingShell';
import { FAQ_ITEMS } from '@/components/marketing/sections';
import { getServerCatalog } from '@/lib/server/contentCatalog';
import { isSectionOn } from '@/lib/content/sections';
// This page's own theme; every rule in it is scoped to .mk-contact.
import './contact.css';

const METADATA: Metadata = {
  title: 'Contact — media_tool',
  description: 'Send us an enquiry, or find a quick answer to a common question.',
  robots: { index: true, follow: true },
  alternates: { canonical: '/contact' },
};

/** Static metadata plus an absolute base for its URLs — see siteMetadataBase in lib/site.ts. */
export async function generateMetadata(): Promise<Metadata> {
  return { ...METADATA, metadataBase: await siteMetadataBase() };
}

/** The FAQ answers most often wanted here — the same text as the home page's FAQ. */
const FAQ_PICKS = ['I forgot my password. What now?', 'Who can see my files?', 'Does it cost anything?', 'Do I need to install anything?'];

const ASK = { href: '#enquiry', label: 'Send an enquiry' };
const QUESTIONS = { href: '#questions', label: 'Common questions' };

/** The banner: one slide for each thing people write in about (the form's topics). */
const SLIDES: readonly HeroSlide[] = [
  {
    image: '/images/hero/study.jpg',
    alt: 'A smiling boy in glasses writing at a desk',
    focus: '55% 15%',
    eyebrow: 'Contact us',
    title: 'Questions?',
    highlight: 'Ask us',
    description: 'Send us your enquiry and we’ll reply by email.',
    primary: ASK,
    secondary: QUESTIONS,
  },
  {
    image: '/images/hero/classroom.jpg',
    alt: 'Two students in school uniform reading and writing at their desks',
    focus: '60% 35%',
    eyebrow: 'Courses and games',
    title: 'Help with',
    highlight: 'Learning',
    description: 'Ask about classes, subjects, lessons or Kid Games. Tell us the class and we’ll help you from there.',
    primary: ASK,
    secondary: QUESTIONS,
  },
  {
    image: '/images/hero/library.jpg',
    alt: 'A boy reading a large picture book in a library',
    flip: true,
    focus: '35% 20%',
    eyebrow: 'Files and storage',
    title: 'Help with',
    highlight: 'Your files',
    description: 'Trouble uploading, finding or restoring a photo, video or document? Tell us what happened.',
    primary: ASK,
    secondary: QUESTIONS,
  },
  {
    image: '/images/hero/reading.jpg',
    alt: 'A young girl turning the pages of a book',
    flip: true,
    focus: '30% 0%',
    eyebrow: 'Your account',
    title: 'Help with',
    highlight: 'Your account',
    description: 'For signing in, changing your details or closing your account, write to us from the email you signed up with.',
    primary: ASK,
    secondary: QUESTIONS,
  },
];

function SectionHead({ eyebrow, title, mark, body }: { eyebrow: string; title: string; mark: string; body: string }) {
  return (
    <div className="max-w-2xl">
      <p className="ct-eyebrow">
        <span aria-hidden className="ct-eyebrow-line" />
        {eyebrow}
      </p>
      <h2 className="mk-title mt-4 text-[30px] font-bold leading-[1.12] tracking-[-0.01em] text-[#111417] sm:text-[40px]">
        {title} <span className="ct-mark">{mark}</span>
      </h2>
      <p className="mt-4 text-[15px] leading-relaxed text-[#555b60] sm:text-[17px]">{body}</p>
    </div>
  );
}

/** A managed section: switched off (/admin/content/sections), the page doesn't exist. */
export default async function ContactPage() {
  const catalog = await getServerCatalog();
  if (!isSectionOn(catalog, 'contact')) notFound();
  // Read on the server from the deployment's own email settings; only the address is used.
  const email = supportEmail();
  const faqs = FAQ_PICKS.map((q) => FAQ_ITEMS.find((item) => item.q === q)).filter((item) => item !== undefined);

  return (
    <MarketingShell variant="contact">
      {/* ---- Banner ---- */}
      <section id="contact-hero" aria-label="Contact" className="relative overflow-hidden">
        <HeroSlider slides={SLIDES} />
      </section>

      {/* ---- Enquiry form ---- */}
      <section id="enquiry" className="ct-light relative scroll-mt-0 overflow-hidden">
        <div className="relative mx-auto grid max-w-7xl gap-10 px-4 py-4 sm:px-6 sm:py-6 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] lg:gap-14 lg:px-8">
          <div>
            <SectionHead eyebrow="Enquiry" title="Send us a" mark="message" body="Tell us what you need help with. We’ll reply to the email address you give here." />
            {email && (
              <p className="mt-8 flex items-center gap-4">
                <span className="ct-icon flex h-12 w-12 shrink-0 items-center justify-center rounded-xl">
                  <Mail aria-hidden className="h-5 w-5" strokeWidth={2.1} />
                </span>
                <span className="min-w-0 text-[15px] text-[#555b60]">
                  Prefer your own email app?
                  <a href={`mailto:${email}`} className="ct-link block font-bold [overflow-wrap:anywhere]">{email}</a>
                </span>
              </p>
            )}
          </div>
          <EnquiryForm />
        </div>
      </section>

      {/* ---- Common questions ---- */}
      <section id="questions" className="ct-light ct-light-2 relative scroll-mt-0 overflow-hidden">
        <div className="relative mx-auto grid max-w-7xl gap-10 px-4 py-4 sm:px-6 sm:py-6 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] lg:gap-14 lg:px-8">
          <SectionHead eyebrow="Questions" title="Asked" mark="often" body="The questions people most often bring to support, answered." />
          <div className="space-y-3.5">
            {faqs.map(({ q, a, icon: Icon }) => (
              <details key={q} name="contact-faq" className="ct-faq group rounded-2xl">
                <summary className="flex min-h-14 cursor-pointer list-none items-center gap-4 px-5 py-4 text-left text-[15px] font-bold text-[#111417] sm:px-6 [&::-webkit-details-marker]:hidden">
                  <Icon aria-hidden className="h-5 w-5 shrink-0 text-[#266569]" strokeWidth={2} />
                  <span className="flex-1">{q}</span>
                  <ChevronDown aria-hidden className="h-5 w-5 shrink-0 text-[#555b60] transition-transform duration-300 group-open:rotate-180 group-open:text-[#266569]" />
                </summary>
                <p className="px-5 pb-5 pl-14 text-[15px] leading-relaxed text-[#555b60] sm:px-6 sm:pl-[3.75rem]">{a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

    </MarketingShell>
  );
}
