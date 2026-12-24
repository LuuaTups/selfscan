/** The emotional words of our headlines. The ad hooks and concern headlines live in lib/config.ts as plain strings, so they are matched here. */
const PHRASES = [
  'never forgot you.',
  'still has on you.',
  'still buried.',
  'still online about you.',
  'buried behind your email?',
  'unredacted.',
  'turned up?',
  'search you.',
  '30 days apart.',
  'removal path.',
  'its own file short.',
  'hard to find',
  'about you',
  'hide better?',
  'in 30 seconds.',
  'still online.',
  'never forgets.',
  'private online.',
  'fully exposed.',
  'yours is one.',
  'sees you online.',
  'internet answer.',
  'see it first.',
  'they find.',
  'has your data.',
  'they see.',
  'can find.',
  'of you online?',
  'under your email?',
  'a data leak?',
  'public online?',
  'finds.',
  'digital footprint.',
  'from google.',
  'from data brokers.',
  'from spokeo.',
  'compared.',
];

/** Sets one phrase of a headline in the italic. A headline without a known phrase stays plain. */
export function Accent({ children: text }: { children: string }) {
  const lower = text.toLowerCase();
  const phrase = PHRASES.find((p) => lower.includes(p));
  if (!phrase) return <>{text}</>;
  const at = lower.lastIndexOf(phrase);
  // Keep the full stop with the phrase, so it is set in the same face.
  const end = at + phrase.length + (/[.?]/.test(text[at + phrase.length] ?? '') ? 1 : 0);
  return (
    <>
      {text.slice(0, at)}
      <em className="italic">{text.slice(at, end)}</em>
      {text.slice(end)}
    </>
  );
}
