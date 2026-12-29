/**
 * Kinu's mark: a silk moth from the side as it opens its wings, three leaves of silk from one point, on a 100-unit grid.
 * The site, its tab, the computer's desktop and the phone app all draw these. Each leaf's silk runs `from` its tip `to`
 * its root, in even steps.
 */
export const MARK = [
  // The far wing, in shade.
  { d: 'M15.6 74.2C3.1 52.5 6.4 24.2 26.5 8.6C33.6 3.4 41.8 6.4 43.1 14.9C44 20.5 44 26.4 42.9 32.5C30.3 43.3 21.2 57.5 15.6 74.2Z', from: [36.8, 9], to: [17.3, 74.2], silk: ['#B587C6', '#5E57B4'] },
  // The near wing, in the light.
  { d: 'M19.9 78.1C26.6 47.7 48.1 22.5 77.7 14.7C86.8 12.3 93.3 18.3 91.4 27.5C85.1 56.8 54.9 77.3 19.9 78.1Z', from: [86.8, 15.5], to: [21.6, 78.6], silk: ['#FFE3CF', '#F3B49E', '#B587C6'] },
  // The small wing under it.
  { d: 'M22.3 83.1C40.7 82.5 56 78.6 69 71.4C76.4 71.6 80.7 77.5 78.1 84C72.7 96.4 43.3 98.6 22.3 83.1Z', from: [80.3, 76.4], to: [22.7, 85.1], silk: ['#F3B49E', '#B587C6', '#5E57B4'] },
] as const;
