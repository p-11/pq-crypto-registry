/* eslint-disable no-console */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { compile } from '@mdx-js/mdx';
import { parse as parseYaml } from 'yaml';
import { z } from 'zod';

// ── Allowlists ──────────────────────────────────────────────────────
// These MUST stay in sync with lib/schema.ts.

const ALLOWED_ASSUMPTIONS = [
  'lattice',
  'hash-based',
  'code-based',
  'isogeny-based'
];

const ALLOWED_TAGS = [
  'lattice',
  'module-lwe',
  'ring-lwe',
  'hash-based',
  'code-based',
  'isogeny-based',
  'fips-203',
  'fips-204',
  'fips-205',
  'kem',
  'digital-signature',
  'stateful',
  'stateless',
  'ntru',
  'qcsd',
  'bitcoin',
  'ethereum'
];

const ALLOWED_CAPABILITIES = [
  'batch-verification',
  'threshold-signatures',
  'aggregation',
  'hedged-signing',
  'hardware-friendly',
  'hybrid-mode',
  'forward-secrecy',
  'key-agreement',
  'snark-aggregation'
];

// ── Schema ──────────────────────────────────────────────────────────

const riskLevel = z.enum(['low', 'medium', 'high']);
const qualitative = z.enum(['fast', 'medium', 'slow']);
const assumptionEnum = z.enum(ALLOWED_ASSUMPTIONS);
const tag = z.enum(ALLOWED_TAGS);
const capability = z.enum(ALLOWED_CAPABILITIES);

const implementationSchema = z.object({
  name: z.string(),
  language: z.string(),
  href: z
    .string()
    .url()
    .refine(u => u.startsWith('https:'), 'implementation link must use https'),
  audited: z.boolean()
});

const standardizationSchema = z.object({
  status: z.string(),
  body: z.string(),
  reference: z.string()
});

const benchmarkEntry = z.object({
  parameter_set: z.string(),
  keygen_us: z.number()
});

const benchmarksSchema = z.object({
  platform: z.string(),
  source: z.string(),
  entries: z.array(benchmarkEntry).min(1)
});

const signatureParamSet = z.object({
  name: z.string(),
  nist_level: z.number(),
  sizes: z.object({
    pk_bytes: z.number(),
    sk_bytes: z.number(),
    sig_bytes: z.number()
  })
});

const kemParamSet = z.object({
  name: z.string(),
  nist_level: z.number(),
  sizes: z.object({
    pk_bytes: z.number(),
    sk_bytes: z.number(),
    ct_bytes: z.number(),
    ss_bytes: z.number()
  })
});

const signatureBenchmarkEntry = benchmarkEntry.extend({
  sign_us: z.number(),
  verify_us: z.number()
});

const kemBenchmarkEntry = benchmarkEntry.extend({
  encaps_us: z.number(),
  decaps_us: z.number()
});

const referenceSchema = z
  .string()
  .url()
  .refine(u => u.startsWith('https:'), 'reference link must use https');

const glossaryEntrySchema = z.object({
  term: z.string().min(1),
  slug: z.string().min(1),
  definition: z.string().min(1),
  aliases: z.array(z.string().min(1)).default([])
});

const glossarySchema = z.array(glossaryEntrySchema);

const baseFields = {
  id: z.string(),
  name: z.string(),
  assumption: assumptionEnum,
  standardization: standardizationSchema.optional(),
  security: z.object({
    assumption: z.string(),
    security_notion: z.string(),
    deterministic: z.boolean(),
    statefulness: z.string()
  }),
  risk: z.object({
    assumption: riskLevel,
    implementation: riskLevel,
    side_channel: riskLevel
  }),
  implementations: z.array(implementationSchema).default([]),
  tags: z.array(tag).min(1),
  capabilities: z.array(capability).default([]),
  references: z.array(referenceSchema).optional()
};

const algorithmSchema = z.discriminatedUnion('primitive', [
  z.object({
    ...baseFields,
    primitive: z.literal('digital-signature'),
    performance: z.object({
      relative: z.object({
        keygen: qualitative,
        sign: qualitative,
        verify: qualitative
      }),
      benchmarks: benchmarksSchema
        .extend({ entries: z.array(signatureBenchmarkEntry).min(1) })
        .optional()
    }),
    parameter_sets: z.array(signatureParamSet).min(1)
  }),
  z.object({
    ...baseFields,
    primitive: z.literal('kem'),
    performance: z.object({
      relative: z.object({
        keygen: qualitative,
        encaps: qualitative,
        decaps: qualitative
      }),
      benchmarks: benchmarksSchema
        .extend({ entries: z.array(kemBenchmarkEntry).min(1) })
        .optional()
    }),
    parameter_sets: z.array(kemParamSet).min(1)
  })
]);

// ── Validate ────────────────────────────────────────────────────────

const __dirname = dirname(fileURLToPath(import.meta.url));
const contentDir = resolve(__dirname, '../content/algorithms');
const glossaryPath = resolve(__dirname, '../content/glossary.yaml');

if (!existsSync(contentDir)) {
  console.error(`Error: ${contentDir} not found. Run sync-content first.`);
  process.exit(1);
}

if (!existsSync(glossaryPath)) {
  console.error(`Error: ${glossaryPath} not found. Run sync-content first.`);
  process.exit(1);
}

const yamlFiles = readdirSync(contentDir)
  .filter(f => f.endsWith('.yaml'))
  .sort();
const mdxFiles = readdirSync(contentDir)
  .filter(f => f.endsWith('.mdx'))
  .sort();

if (yamlFiles.length === 0) {
  console.error('Error: No .yaml files found in content/algorithms/');
  process.exit(1);
}

let failed = false;

const glossaryRaw = readFileSync(glossaryPath, 'utf-8');
const glossaryResult = glossarySchema.safeParse(parseYaml(glossaryRaw));

if (!glossaryResult.success) {
  failed = true;
  console.error('\n✗ glossary.yaml');
  for (const issue of glossaryResult.error.issues) {
    console.error(`  ${issue.path.join('.')}: ${issue.message}`);
  }
} else {
  let glossaryFailed = false;
  const seenSlugs = new Map();
  const seenTerms = new Map();

  for (const entry of glossaryResult.data) {
    if (seenSlugs.has(entry.slug)) {
      failed = true;
      glossaryFailed = true;
      console.error(
        `\n✗ glossary.yaml: duplicate slug "${entry.slug}" for "${entry.term}" and "${seenSlugs.get(entry.slug)}"`
      );
    } else {
      seenSlugs.set(entry.slug, entry.term);
    }

    for (const term of [entry.term, ...entry.aliases]) {
      if (seenTerms.has(term)) {
        failed = true;
        glossaryFailed = true;
        console.error(
          `\n✗ glossary.yaml: duplicate term or alias "${term}" for "${entry.slug}" and "${seenTerms.get(term)}"`
        );
      } else {
        seenTerms.set(term, entry.slug);
      }
    }
  }

  if (!glossaryFailed) {
    console.log('✓ glossary.yaml');
  }
}

const yamlStems = new Set(yamlFiles.map(file => file.replace(/\.yaml$/, '')));
const mdxStems = new Set(mdxFiles.map(file => file.replace(/\.mdx$/, '')));

for (const stem of yamlStems) {
  if (!mdxStems.has(stem)) {
    failed = true;
    console.error(`\n✗ ${stem}.yaml: missing corresponding ${stem}.mdx`);
  }
}

for (const stem of mdxStems) {
  if (!yamlStems.has(stem)) {
    failed = true;
    console.error(`\n✗ ${stem}.mdx: missing corresponding ${stem}.yaml`);
  }
}

const seenIds = new Map();

for (const file of yamlFiles) {
  const stem = file.replace(/\.yaml$/, '');
  const raw = readFileSync(resolve(contentDir, file), 'utf-8');
  const data = parseYaml(raw);
  const result = algorithmSchema.safeParse(data);
  let fileFailed = false;

  if (!result.success) {
    failed = true;
    console.error(`\n✗ ${file}`);
    for (const issue of result.error.issues) {
      console.error(`  ${issue.path.join('.')}: ${issue.message}`);
    }
    continue;
  }

  const algo = result.data;

  if (algo.id !== stem) {
    failed = true;
    fileFailed = true;
    console.error(
      `\n✗ ${file}: id "${algo.id}" must match filename stem "${stem}"`
    );
  }

  if (seenIds.has(algo.id)) {
    failed = true;
    fileFailed = true;
    console.error(
      `\n✗ ${file}: duplicate id "${algo.id}" already used by ${seenIds.get(algo.id)}`
    );
  } else {
    seenIds.set(algo.id, file);
  }

  const parameterSetNames = new Set(algo.parameter_sets.map(ps => ps.name));
  const benchmarkEntries = algo.performance.benchmarks?.entries ?? [];
  const benchmarkNames = new Set();

  for (const entry of benchmarkEntries) {
    benchmarkNames.add(entry.parameter_set);
    if (!parameterSetNames.has(entry.parameter_set)) {
      failed = true;
      fileFailed = true;
      console.error(
        `\n✗ ${file}: benchmark entry "${entry.parameter_set}" is not declared in parameter_sets`
      );
    }
  }

  if (benchmarkEntries.length > 0) {
    const missingBenchmarks = algo.parameter_sets
      .map(ps => ps.name)
      .filter(name => !benchmarkNames.has(name));

    if (missingBenchmarks.length > 0) {
      failed = true;
      fileFailed = true;
      console.error(
        `\n✗ ${file}: missing benchmark rows for ${missingBenchmarks.join(', ')}`
      );
    }
  }

  const mdxPath = resolve(contentDir, `${stem}.mdx`);

  if (existsSync(mdxPath)) {
    const mdxSource = readFileSync(mdxPath, 'utf-8');

    if (!/^##\s+Overview\b/m.test(mdxSource)) {
      failed = true;
      fileFailed = true;
      console.error(`\n✗ ${stem}.mdx: missing required "## Overview" section`);
    }

    try {
      await compile(mdxSource, { outputFormat: 'function-body' });
    } catch (error) {
      failed = true;
      fileFailed = true;
      const message = error instanceof Error ? error.message : String(error);
      console.error(`\n✗ ${stem}.mdx: MDX compile failed`);
      console.error(`  ${message}`);
    }
  }

  if (!fileFailed) {
    console.log(`✓ ${file}`);
  }
}

if (failed) {
  console.error('\nValidation failed. Fix the errors above and retry.');
  process.exit(1);
}

console.log(`\nAll ${yamlFiles.length} algorithm(s) valid.\n`);
