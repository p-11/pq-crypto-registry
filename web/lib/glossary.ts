import fs from 'node:fs';
import path from 'node:path';
import { parse as parseYaml } from 'yaml';
import { z } from 'zod';

export interface GlossaryEntry {
  term: string;
  slug: string;
  definition: string;
  aliases: string[];
}

const GLOSSARY_PATH = path.join(process.cwd(), 'content', 'glossary.yaml');

const glossaryEntrySchema = z.object({
  term: z.string().min(1),
  slug: z.string().min(1),
  definition: z.string().min(1),
  aliases: z.array(z.string().min(1)).default([])
});

const glossarySchema = z.array(glossaryEntrySchema);

export function getGlossary(): GlossaryEntry[] {
  if (!fs.existsSync(GLOSSARY_PATH)) return [];
  const raw = fs.readFileSync(GLOSSARY_PATH, 'utf-8');
  return glossarySchema.parse(parseYaml(raw));
}
