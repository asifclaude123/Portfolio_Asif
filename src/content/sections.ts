import { z } from 'zod';

// One Zod schema per editable section (TRD → Content model).
// Phase 3: names are fixed, schemas are loose placeholders so the content API can be built and tested.
// Phase 4 replaces each placeholder with the exact field schema taken from index.html.
export const SECTION_NAMES = [
  'hero', 'reels-intro', 'services', 'engine', 'process', 'about', 'results', 'contact',
  'lab-hero', 'lab-test', 'lab-tracks', 'lab-curriculum', 'lab-planner', 'lab-who', 'lab-faq', 'lab-waitlist',
  'work-hero', 'work-furniture', 'work-testing', 'work-leads', 'work-course',
  'footer', 'seo',
] as const;
export type SectionName = (typeof SECTION_NAMES)[number];

const placeholder = z.record(z.string(), z.unknown());

export const SECTIONS: Record<SectionName, z.ZodTypeAny> = Object.fromEntries(
  SECTION_NAMES.map((n) => [n, placeholder]),
) as unknown as Record<SectionName, z.ZodTypeAny>;

export const isSection = (s: string): s is SectionName => (SECTION_NAMES as readonly string[]).includes(s);

export const HISTORY_KEEP = 20;
