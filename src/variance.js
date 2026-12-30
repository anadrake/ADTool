/*
 * How much the images or videos of one run differ. The model makes each one on its own and never sees the others,
 * so "be different" alone does little: with high variance every one gets its own direction.
 */
export const VARIANCES = ['low', 'medium', 'high'];

const CLOSE = 'Stay as close to this brief as you can. Take the most direct reading of it, and don’t add objects, ideas or effects of your own.';

const DIRECTIONS = [
  'a calm, centered view with the subject seen straight on',
  'a tight close-up, with the subject so large that the edges cut into it',
  'a view from far away, with the subject small and a lot of open space around it',
  'an unusual viewpoint, such as from high above or from down low',
  'an off-center layout, with the subject to one side and open space on the other',
  'a rich, layered scene that fills everything with detail',
  'a bold simplification into a few large shapes',
  'strong movement, with diagonals that lead through the whole picture',
];

/** What to add to the prompt for number `i` of a run. `from` is where the run starts in the list, so another run differs too. */
export function varied(prompt, variance, i, from = 0) {
  if (variance === 'low') return `${prompt}\n\n${CLOSE}`;
  if (variance !== 'high') return prompt;
  const direction = DIRECTIONS[(from + i) % DIRECTIONS.length];
  return `${prompt}\n\nThis is one of several versions that should look clearly different from each other. Direction for this one: ${direction}. Keep the subject, any words, and everything the brief or its references ask for. Where they already fix the layout or viewpoint, keep that and vary the details, light and proportions instead.`;
}
