// The contract between the app and whatever search backend you plug in.
// Implement `SearchProvider` for a real provider and register it in lib/search/index.ts.

export type Category = 'social' | 'mention' | 'photo' | 'old_account' | 'broker';

export const CATEGORY_LABEL: Record<Category, string> = {
  social: 'Social profiles',
  mention: 'Mentions',
  photo: 'Photo-site pages',
  old_account: 'Old accounts',
  broker: 'Data-broker listings',
};

export type SourceInfo = { id: string; name: string; domain: string };

export type Candidate = {
  id: string;
  name: string;
  location?: string;
  headline?: string;
  /** Only set if the provider returns a real public photo URL. */
  photoUrl?: string;
  /** Domains this person was found on, shown as favicons on the "Which one is you?" card. */
  sources: string[];
};

/**
 * How surely a finding is about the person: their address or own username ('sure'), the full name their address spells
 * out ('likely'), or only a variant of either ('possible': a similar username, a guessed name). Possible matches are shown
 * as such, weigh half in the score, and never count as findings where money or an alert email depends on it.
 */
export type Confidence = 'sure' | 'likely' | 'possible';

/**
 * What kind of evidence a finding is, when it isn't a page the search returned.
 *   'breach', 'password_breach': the address is in a known data breach (the second kind included passwords).
 *   'coverage': a people-search directory that could list them. No listing was matched, so it is never counted as one:
 *   see matched() and confirmed() in lib/scoring.ts.
 */
export type Signal = 'breach' | 'password_breach' | 'coverage';

export type Finding = {
  id: string;
  /** Which candidate this belongs to. null = couldn't be attributed (shown for every candidate). */
  candidateId: string | null;
  category: Category;
  sourceName: string;
  sourceDomain: string;
  title: string;
  snippet?: string;
  url?: string;
  /** 0..1, how surprising/sensitive this is. Used to pick the 2 teaser findings. */
  surprise: number;
  /** Absent on findings from before this was recorded, which all passed the strict match. */
  confidence?: Confidence;
  signal?: Signal;
};

export type SourceEvent =
  | { type: 'plan'; sources: SourceInfo[] }
  | { type: 'source_start'; source: SourceInfo }
  | { type: 'source_done'; source: SourceInfo; hits: number }
  | { type: 'candidate'; candidate: Candidate }
  | { type: 'finding'; finding: Finding }
  /** Public https image URLs the search returned. Not attributed to a person: they may show someone or something else. */
  | { type: 'images'; urls: string[] }
  | { type: 'done' };

export type SearchQuery = {
  name: string;
  city?: string;
  extra?: string;
  /** The paid Deep Archive & Image Scan: every query, at the backend's thorough setting, plus Wayback Machine lookups. */
  deep?: boolean;
};

export interface SearchProvider {
  id: string;
  /** Mock data must never reach paying customers — the app refuses payments in production when this is true. */
  isMock: boolean;
  searchPerson(query: SearchQuery, signal?: AbortSignal): AsyncIterable<SourceEvent>;
}

// ---- Search backends (lib/search/web.ts, lib/search/free.ts) ---------------------------------

export type WebResult = {
  url: string;
  title: string;
  snippet: string;
  /** looked up by the target's own username or domain, so no text match is needed */
  exact?: boolean;
  /** the backend's own relevance, 0..1 */
  score?: number;
  /** this page's own images, when the backend gives them */
  images?: string[];
};
export type WebResponse = { results: WebResult[]; images: string[] };
/** Finding nothing is an answer (no results); not being able to look is an error. */
export type Backend = {
  name: string;
  search: (q: string, domains: string[] | null, n: number, deep: boolean) => Promise<WebResponse>;
  /** false while it is cooling down after a block, so it is skipped. Absent: always. */
  available?: () => boolean;
};
