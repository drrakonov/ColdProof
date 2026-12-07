const STOPWORDS = new Set([
  'the', 'and', 'for', 'with', 'from', 'that', 'this', 'into', 'across', 'over',
  'about', 'after', 'before', 'between', 'during', 'through', 'under', 'within',
  'using', 'built', 'build', 'builds', 'building', 'worked', 'work', 'years',
  'in', 'on', 'at', 'to', 'of', 'by', 'as', 'or', 'an', 'is', 'it', 'be',
  'we', 'he', 'my', 'up', 'so', 'no', 'do', 'if', 'me', 'us', 'am', 'pm',
  'are', 'was', 'were', 'has', 'have', 'had', 'can', 'will', 'all', 'its',
  'their', 'our', 'your', 'they', 'who', 'what', 'when', 'where', 'how',
  'which', 'more', 'most', 'some', 'such', 'also', 'than', 'then', 'only',
  'very', 'well', 'both', 'each', 'while', 'since', 'not', 'but', 'per',
  'via', 'new', 'out', 'one', 'two', 'three', 'go',
]);

const FIELD_LABEL_PREFIX_RE =
  /^(?:Company|Founder|Stage|Location|Sectors|Tech Stack|Education|Past Companies|Bio|Recent Hook|Target Roles|Preferred Stages|Preferred Locations|Target Sectors|Skills|Projects|Resume Summary):\s*/gmi;

const SINGLE_TOKEN_ALIASES: Record<string, string> = {
  postgres: 'postgresql',
  postgresql: 'postgresql',
  pg: 'postgresql',
  ts: 'typescript',
  typescript: 'typescript',
  js: 'javascript',
  javascript: 'javascript',
  nodejs: 'node_js',
  nextjs: 'next_js',
  reactjs: 'react',
  vuejs: 'vue_js',
  k8s: 'kubernetes',
  kubernetes: 'kubernetes',
  golang: 'golang',
  llms: 'llm',
  llm: 'llm',
  genai: 'llm',
  aws: 'aws',
  gcp: 'gcp',
  py: 'python',
  python: 'python',
  pytorch: 'pytorch',
  torch: 'pytorch',
  tf: 'tensorflow',
  tensorflow: 'tensorflow',
  cpp: 'cpp',
  csharp: 'csharp',
  springboot: 'spring_boot',
  tailwindcss: 'tailwind',
  tailwind: 'tailwind',
  ml: 'machine_learning',
  bangalore: 'bengaluru',
  bengaluru: 'bengaluru',
  blr: 'bengaluru',
  delhi: 'delhi_ncr',
  ncr: 'delhi_ncr',
  gurgaon: 'delhi_ncr',
  gurugram: 'delhi_ncr',
  noida: 'delhi_ncr',
  faridabad: 'delhi_ncr',
  ghaziabad: 'delhi_ncr',
  mumbai: 'mumbai',
  bombay: 'mumbai',
  thane: 'mumbai',
  hyderabad: 'hyderabad',
  hyd: 'hyderabad',
  secunderabad: 'hyderabad',
  pune: 'pune',
  poona: 'pune',
  chennai: 'chennai',
  madras: 'chennai',
  remote: 'remote',
  wfh: 'remote',
  anywhere: 'remote',
};

export function tokenizeForRetrieval(
  text: string,
  options: { stripFieldLabels?: boolean } = {}
): string[] {
  let processed = text;
  if (options.stripFieldLabels !== false) {
    processed = processed.replace(FIELD_LABEL_PREFIX_RE, '');
  }

  // Case-sensitive handling before lowercasing so 'Go' (language) expands without catching lowercase prose 'go'.
  processed = processed
    .replace(/\bGo\b/g, 'golang')
    .replace(/(?:^|(?<=[\s(/,|]))C\+\+(?=$|[\s)/,|.;:])/gi, 'cpp')
    .replace(/(?:^|(?<=[\s(/,|]))C#(?=$|[\s)/,|.;:])/gi, 'csharp');

  processed = processed
    .toLowerCase()
    .replace(/\bc\s+(?:language|programming)\b/g, 'c_lang')
    .replace(/\bembedded[- ]c\b/g, 'embedded_c')
    .replace(/\bnode\.?js\b/g, 'node_js')
    .replace(/\bnext\.?js\b/g, 'next_js')
    .replace(/\breact\.?js\b/g, 'react')
    .replace(/\bvue\.?js\b/g, 'vue_js')
    .replace(/\breact[- ]native\b/g, 'react_native')
    .replace(/\bspring[- ]boot\b/g, 'spring_boot')
    .replace(/\bamazon\s+web\s+services\b/g, 'aws')
    .replace(/\bgoogle\s+cloud(?:\s+platform)?\b/g, 'gcp')
    .replace(/\bmicrosoft\s+azure\b/g, 'azure')
    .replace(/\bmachine\s+learning\b/g, 'machine_learning')
    .replace(/\bgenerative\s+ai\b|\bgen\s+ai\b/g, 'llm')
    .replace(/\blarge\s+language\s+models?\b/g, 'llm')
    .replace(/\btailwind\s+css\b/g, 'tailwind')
    .replace(
      /\b(?:delhi\s+ncr|new\s+delhi|greater\s+noida|gurgaon|gurugram|noida|faridabad|ghaziabad)\b/g,
      'delhi_ncr'
    )
    .replace(/\b(?:bangalore|bengaluru|blr)\b/g, 'bengaluru')
    .replace(/\b(?:navi\s+mumbai|mumbai|bombay|thane)\b/g, 'mumbai')
    .replace(/\b(?:hyderabad|secunderabad|hyd)\b/g, 'hyderabad')
    .replace(/\b(?:pune|poona)\b/g, 'pune')
    .replace(/\b(?:chennai|madras)\b/g, 'chennai')
    .replace(/\bremote[- ]friendly\b|\bwfh\b/g, 'remote');

  const rawTokens = processed.split(/[^a-z0-9_]+/);
  const tokens: string[] = [];

  for (const raw of rawTokens) {
    const trimmed = raw.replace(/^_+|_+$/g, '');
    if (!trimmed) continue;

    const mapped = SINGLE_TOKEN_ALIASES[trimmed] ?? trimmed;
    // Drop 1-char prose tokens (e.g. 'c' in 'Series C', 'a' in 'Series A') and stopwords.
    if (mapped.length < 2 || STOPWORDS.has(mapped)) {
      continue;
    }

    tokens.push(mapped);
  }

  return tokens;
}

export interface BM25DocumentInput {
  id: string;
  text: string;
}

export interface BM25ScoredResult {
  id: string;
  score: number;
  rank: number;
}

export function scoreOkapiBM25(
  documents: BM25DocumentInput[],
  queryText: string,
  params: { k1?: number; b?: number } = {}
): BM25ScoredResult[] {
  if (documents.length === 0) {
    return [];
  }

  const k1 = params.k1 ?? 1.5;
  const b = params.b ?? 0.75;
  const queryTerms = Array.from(new Set(tokenizeForRetrieval(queryText)));

  const tokenizedDocs = documents.map((doc) => {
    const tokens = tokenizeForRetrieval(doc.text);
    const tf = new Map<string, number>();
    for (const token of tokens) {
      tf.set(token, (tf.get(token) ?? 0) + 1);
    }
    return {
      id: doc.id,
      length: tokens.length,
      tf,
    };
  });

  const N = tokenizedDocs.length;
  const totalLength = tokenizedDocs.reduce((sum, d) => sum + d.length, 0);
  const avgdl = totalLength / N;

  if (queryTerms.length === 0 || avgdl <= 0) {
    return documents.map((doc) => ({ id: doc.id, score: 0, rank: 1 }));
  }

  const df = new Map<string, number>();
  for (const term of queryTerms) {
    let count = 0;
    for (const doc of tokenizedDocs) {
      if (doc.tf.has(term)) count += 1;
    }
    df.set(term, count);
  }

  const scored = tokenizedDocs.map((doc) => {
    let score = 0;
    const lengthNorm = 1 - b + b * (doc.length / avgdl);

    for (const term of queryTerms) {
      const freq = doc.tf.get(term) ?? 0;
      if (freq === 0) continue;

      const docFreq = df.get(term) ?? 0;
      const idf = Math.log(1 + (N - docFreq + 0.5) / (docFreq + 0.5));
      const numerator = freq * (k1 + 1);
      const denominator = freq + k1 * lengthNorm;
      score += idf * (numerator / denominator);
    }

    return {
      id: doc.id,
      score,
    };
  });

  scored.sort((a, bItem) => bItem.score - a.score || a.id.localeCompare(bItem.id));

  // Assign 1-based competition ranks so tied continuous scores (e.g., 0) never introduce tie bias.
  let currentRank = 1;
  return scored.map((item, idx) => {
    if (idx > 0 && Math.abs(scored[idx - 1].score - item.score) > 1e-12) {
      currentRank = idx + 1;
    }
    return {
      id: item.id,
      score: item.score,
      rank: currentRank,
    };
  });
}
