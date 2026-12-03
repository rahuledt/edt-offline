// SUKI Care-Dry test — the questions and the routine logic.
// Based on edtworld.com "Build your hair care routine" (SUKI). Shared by the
// tablet (to show the routine instantly) and the server (to store it).

export const QUESTIONS = [
  { id: 'type', title: 'What is your hair type?', hint: 'Choose the closest match.',
    options: [['straight', 'Straight'], ['wavy', 'Wavy'], ['curly', 'Curly']] },
  { id: 'length', title: 'How long is your hair?', hint: 'Roughly is fine.',
    options: [['long', 'Long'], ['medium', 'Medium'], ['short', 'Short']] },
  { id: 'concern', title: 'What bothers you most?', hint: 'Pick the one you notice first.',
    options: [['frizz', 'Frizz'], ['breakage', 'Breakage'], ['dryness', 'Dryness']] },
  { id: 'colour', title: 'Is your hair coloured?', hint: 'Colour changes how hair takes heat.',
    options: [['coloured', 'Coloured'], ['natural', 'Natural'], ['coloured_before', 'Coloured before']] },
  { id: 'washFreq', title: 'How often do you wash it?', hint: '',
    options: [['daily', 'Daily'], ['few_times', 'A few times a week'], ['weekly', 'Once a week']] },
  { id: 'wetness', title: 'How wet is your hair when you start drying?', hint: 'Straight after a towel.',
    options: [['quite', 'Quite wet'], ['medium', 'Medium'], ['hardly', 'Hardly wet']] },
  { id: 'outcome', title: 'How do you want it to look?', hint: 'The finish we’ll build towards.',
    options: [['natural', 'Natural'], ['shinier', 'Shinier'], ['styled', 'Styled']] },
];

export const ZONES = [
  { id: 'crown', title: 'Crown', how: 'Part the hair at the top of the head and rest the scope flat on the scalp.' },
  { id: 'hairline', title: 'Hairline', how: 'Rest the scope flat at the front hairline, just above the forehead.' },
  { id: 'temple', title: 'Temple', how: 'Rest the scope just above the ear, at the side of the head.' },
];

const label = (qid, value) => QUESTIONS.find((q) => q.id === qid)?.options.find(([v]) => v === value)?.[1] || '';

// The routine. Readings (from the scope) only add care notes — they never
// change the machine settings the website recommends.
export function recommend(answers = {}, readings = null) {
  const curly = answers.type === 'curly';
  const attachment = curly ? 'Diffuser' : 'Concentrator';
  const steps = [];
  steps.push({ k: 'Attachment', v: attachment, why: curly ? 'Curly hair → diffused airflow keeps the curl pattern' : `${label('type', answers.type) || 'Your'} hair → focused airflow` });
  if (answers.wetness === 'quite') steps.push({ k: 'Start', v: 'Manual 54°C · 22 m/s · 1 min', why: 'Your hair starts quite wet — take the water out first' });
  steps.push({ k: answers.wetness === 'quite' ? 'Then' : 'Start', v: 'CareDry™ mode', why: 'Senses the hair and adapts heat as it dries' });
  if (answers.length === 'long') steps.push({ k: 'Lengths', v: 'Adaptive mode · 1–2 min', why: 'Long hair → a little extra time on the lengths' });
  if (answers.outcome === 'shinier') steps.push({ k: 'Finish', v: 'Brush on 32°C · 18 m/s · 1 min', why: 'For the shinier look you want' });
  if (answers.outcome === 'styled') steps.push({ k: 'Finish', v: 'Brush or curler on 75°C · 15 m/s · 1 min', why: 'Sets the style you want' });

  const notes = [];
  if (answers.colour === 'coloured' || answers.colour === 'coloured_before') notes.push('Coloured hair: let CareDry™ manage the heat instead of high manual settings.');
  if (answers.concern === 'breakage') notes.push('Breakage: dry with the airflow pointing down the lengths, never across.');
  if (answers.concern === 'frizz' && !curly) notes.push('Frizz: finish with a few seconds of cool air to close the cuticle.');
  if (readings) {
    if (readings.oil >= 2) notes.push('Roots looked oily in the close-ups — dry the roots first, then the lengths.');
    if (readings.flaking >= 2) notes.push('Some flaking showed up — keep SUKI about 15 cm from the scalp.');
    if (readings.fine === 'many') notes.push('Lots of fine strands — use the lower airflow when you finish.');
  }

  const profile = [label('type', answers.type), label('length', answers.length), label('wetness', answers.wetness), label('outcome', answers.outcome) && `${label('outcome', answers.outcome)} look`]
    .filter(Boolean).join(' · ');
  return { title: `${attachment} + CareDry™`, attachment, steps, notes: notes.slice(0, 3), profile };
}

// Average the per-zone readings into one summary (levels, never fake numbers).
const LEVEL = { low: 0, medium: 1, high: 2 };
const FINE = { few: 0, some: 1, many: 2 };
export function summarise(zones = []) {
  const ok = zones.filter((z) => z && z.usable !== false);
  if (!ok.length) return null;
  const avg = (f) => ok.reduce((s, z) => s + (Number(f(z)) || 0), 0) / ok.length;
  const pick = (n, names) => names[Math.max(0, Math.min(names.length - 1, Math.round(n)))];
  return {
    density: pick(avg((z) => LEVEL[z.density] ?? 1), ['low', 'medium', 'high']),
    fine: pick(avg((z) => FINE[z.fine] ?? 1), ['few', 'some', 'many']),
    flaking: Math.round(avg((z) => z.flaking)),
    oil: Math.round(avg((z) => z.oil)),
    zones: ok.length,
  };
}

export const LEVEL_WORD = { low: 'Light', medium: 'Medium', high: 'Full', few: 'Few', some: 'Some', many: 'Many' };
export const SCALE_WORD = ['None', 'Light', 'Moderate', 'Visible'];
