export type DetectedLanguage = 'en' | 'ta' | 'tanglish';

const TAMIL_REGEX = /[\u0B80-\u0BFF]/;

const TANGLISH_MAP: Record<string, string> = {
  saapadu: 'meals tiffin food',
  sapadu: 'meals tiffin food',
  unavu: 'food meals',
  kadai: 'shop stall eatery',
  kada: 'shop stall',
  mittai: 'sweets halwa laddu',
  inippu: 'sweets',
  kaaram: 'spicy snacks',
  kaapi: 'filter coffee',
  coffee: 'filter coffee',
  pattu: 'silk saree',
  saree: 'silk cotton saree',
  selai: 'saree',
  vilakku: 'brass lamp pooja',
  kuthuvilakku: 'brass lamp',
  kolusu: 'silver anklet',
  parotta: 'parotta',
  porotta: 'parotta',
  briyani: 'biryani',
  biriyani: 'biryani',
  dosai: 'dosa',
  idly: 'idli',
  kovai: 'coimbatore',
  nellai: 'tirunelveli',
  tanjore: 'thanjavur',
  trichy: 'tiruchirappalli',
  madurai: 'madurai',
  chennai: 'chennai',
  salem: 'salem',
  ooty: 'ooty',
  kodai: 'kodaikanal',
  karur: 'karur',
  erode: 'erode',
  hosur: 'hosur',
  vellore: 'vellore',
  kanchipuram: 'kanchipuram',
  kanchi: 'kanchipuram',
  karaikudi: 'karaikudi',
  chettinad: 'karaikudi chettinad',
  kumbakonam: 'kumbakonam',
  nagercoil: 'nagercoil',
  tuticorin: 'thoothukudi',
  thoothukudi: 'thoothukudi',
  sivakasi: 'sivakasi',
  dindigul: 'dindigul',
  pollachi: 'pollachi',
  tiruppur: 'tiruppur',
  tirupur: 'tiruppur',
  cuddalore: 'cuddalore',
  chidambaram: 'cuddalore chidambaram',
  nagapattinam: 'nagapattinam',
  pudukkottai: 'pudukkottai',
  enga: 'where',
  nalla: 'authentic traditional',
  pazhaya: 'heritage old iconic',
  palaya: 'heritage old iconic',
  theru: 'street roadside',
  karupatti: 'palm jaggery karupatti',
  murukku: 'murukku',
  halwa: 'halwa',
  alwa: 'halwa',
  jigarthanda: 'jigarthanda',
  kaalan: 'kaalan mushroom',
  kalan: 'kaalan mushroom',
  thattuvadai: 'thattuvadai',
  'இட்லி': 'idli',
  'தோசை': 'dosa',
  'பரோட்டா': 'parotta',
  'பிரியாணி': 'biryani',
  'அல்வா': 'halwa',
  'முறுக்கு': 'murukku',
  'பட்டு': 'silk saree',
  'காபி': 'filter coffee',
  'மதுரை': 'madurai',
  'சென்னை': 'chennai',
  'கோவை': 'coimbatore',
  'திருச்சி': 'tiruchirappalli',
  'திருநெல்வேலி': 'tirunelveli',
  'தஞ்சாவூர்': 'thanjavur',
  'காஞ்சிபுரம்': 'kanchipuram',
  'கும்பகோணம்': 'kumbakonam',
  'சேலம்': 'salem',
  'ஊட்டி': 'ooty',
  'மிட்டாய்': 'sweets',
  'உணவு': 'food meals',
  'கடை': 'shop stall',
  'விளக்கு': 'brass lamp',
};

const TANGLISH_MARKERS = new Set([
  'saapadu',
  'sapadu',
  'unavu',
  'kadai',
  'kada',
  'mittai',
  'inippu',
  'kaaram',
  'kaapi',
  'pattu',
  'selai',
  'vilakku',
  'kuthuvilakku',
  'kolusu',
  'kovai',
  'nellai',
  'enga',
  'nalla',
  'pazhaya',
  'palaya',
  'theru',
  'karupatti',
  'irukanga',
  'kedaikum',
  'venum',
  'la',
]);

export interface NormalizedQuery {
  original: string;
  language: DetectedLanguage;
  normalizedText: string;
  expandedTerms: string[];
}

export function normalizeMultilingualQuery(query: string): NormalizedQuery {
  const trimmed = query.trim();
  const hasTamil = TAMIL_REGEX.test(trimmed);
  const tokens = trimmed
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter(Boolean);

  let tanglishHits = 0;
  const expanded = new Set<string>();

  for (const tok of tokens) {
    expanded.add(tok);
    if (TANGLISH_MARKERS.has(tok)) {
      tanglishHits++;
    }
    const mapped = TANGLISH_MAP[tok];
    if (mapped) {
      for (const word of mapped.split(/\s+/)) {
        expanded.add(word);
      }
    }
  }

  let language: DetectedLanguage = 'en';
  if (hasTamil) language = 'ta';
  else if (tanglishHits > 0) language = 'tanglish';

  return {
    original: trimmed,
    language,
    normalizedText: Array.from(expanded).join(' '),
    expandedTerms: Array.from(expanded),
  };
}
