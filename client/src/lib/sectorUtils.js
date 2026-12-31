import { CORPORATEMART_SERVICES_CATALOG } from '../constants/servicesCatalog';

export const SECTOR_LABELS = {
  CERTIFICATION: 'Certifications',
  PITCH_DECK: 'Pitch Deck',
  DIGITAL: 'Digital',
  OTHER: 'Other',
};

export const SECTOR_KEYWORDS = {
  CERTIFICATION: ['iso', 'certification', 'halal', 'ce', 'gmp', 'startup', 'dsc', 'msme', 'udyam', 'gst', 'compliance', 'audit', 'trademark', 'incorporation', 'gem'],
  PITCH_DECK: [
    'pitch',
    'deck',
    'valuation',
    'financial model',
    'cma',
    'business plan',
    'projection',
    'investor',
    'dpr',
    'fundraising',
    'funding',
    'grant',
    'loan',
    'seed',
    'tide',
    'pmegp',
    'naif',
    'mudra',
    'cgtmse',
    'cgss',
    'credit guarantee',
    'samridh',
    'evolve-tech',
    'greenovation',
    'womenpreneur',
    'svanidhi',
    'chipmat',
    'afbic',
    'rkvy',
    'raabi',
    'bizlabs',
    'accelerator',
    'incubation',
    'innovators',
    'impact fund',
    'avaana',
    'deep tech',
    'startup league',
    'startup scheme',
    'subsidy',
    'angel',
    'venture',
  ],
  DIGITAL: ['digital', 'web', 'development', 'website', 'portal', 'app', 'domain', 'hosting', 'tech', 'software', 'ui', 'seo', 'marketing'],
};

// Dynamic funding scheme names synced from /deals/services-catalog
export const dynamicFundingSchemeSet = new Set();

/**
 * Categorize a service name into an Expertise Sector ID.
 * Unlisted / custom services that do not match catalog items or sector keywords default to 'OTHER'.
 */
export function detectSectorId(serviceName = '') {
  const lower = String(serviceName || '').trim().toLowerCase();
  if (!lower) return 'OTHER';

  if (dynamicFundingSchemeSet.has(lower)) {
    return 'PITCH_DECK';
  }

  const catalogItem = CORPORATEMART_SERVICES_CATALOG.find(
    (item) => item.name.toLowerCase() === lower
  );
  if (catalogItem) {
    if (catalogItem.category === 'Fundraising & Government Grants' || lower.includes('pitch deck')) {
      return 'PITCH_DECK';
    }
    if (catalogItem.category === 'Digital, Web & Branding Solutions') {
      return 'DIGITAL';
    }
    return 'CERTIFICATION';
  }

  // Check Pitch Deck (including funding/grant/loan keywords) & Digital before Certifications
  const checkOrder = ['PITCH_DECK', 'DIGITAL', 'CERTIFICATION'];
  for (const sectorId of checkOrder) {
    if (SECTOR_KEYWORDS[sectorId].some((kw) => lower.includes(kw))) {
      return sectorId;
    }
  }

  return 'OTHER';
}

export function detectSectorName(serviceName = '') {
  const id = detectSectorId(serviceName);
  return SECTOR_LABELS[id] || 'Other';
}
