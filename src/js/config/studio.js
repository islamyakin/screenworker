export const BACKGROUNDS = {
  night: {
    r: 1,
    s: [
      ['#3a3d7a', 0],
      ['#0b0b1e', 0.7],
    ],
  },
  dusk: {
    a: 135,
    s: [
      ['#ff9a8b', 0],
      ['#ff6a88', 0.55],
      ['#ff99ac', 1],
    ],
  },
  blush: {
    a: 135,
    s: [
      ['#fbc2eb', 0],
      ['#a6c1ee', 1],
    ],
  },
  gold: {
    a: 135,
    s: [
      ['#f6d365', 0],
      ['#fda085', 1],
    ],
  },
  ocean: {
    a: 135,
    s: [
      ['#2e3192', 0],
      ['#1bffff', 1],
    ],
  },
  forest: {
    a: 160,
    s: [
      ['#134e5e', 0],
      ['#71b280', 1],
    ],
  },
  paper: { s: [['#f7f3f2', 0]] },
  ink: { s: [['#0e0e0e', 0]] },
};

export const LAYOUTS = {
  side: ['1 Frame Studio', 1200, 780, 36, 56, 88, 1, 1, 0],
  strip: ['4-Pose Strip', 640, 1480, 28, 68, 92, 1, 4, 18],
  polaroid: ['Polaroid Duet', 900, 1020, 42, 54, 168, 1, 1, 0],
  grid: ['Grid 2×2', 1080, 1080, 36, 60, 84, 2, 2, 20],
};

export const FRAMES = {
  sodium: ['Sodium Pink', '#F3ACF0', '#0A0A0A', '#0A0A0A', '#2370E8', '#0A0A0A'],
  ink: ['Ink Studio', '#0A0A0A', '#F3ACF0', '#F3ACF0', '#22C98A', '#161616'],
  paper: ['Paper White', '#FFFFFF', '#0A0A0A', '#0A0A0A', '#D873B3', '#0A0A0A'],
  blue: ['Cobalt Grid', '#2370E8', '#FFFFFF', '#0A0A0A', '#F3ACF0', '#0A0A0A'],
  green: ['Mint Booth', '#2BA676', '#0A0A0A', '#0A0A0A', '#FFFFFF', '#0A0A0A'],
};

export const FILTERS = {
  natural: ['Natural', 'none'],
  mono: ['Mono Film', 'grayscale(100%) contrast(116%)'],
  pixel8: ['Pixel 8-Bit', 'none'],
  softpink: ['Soft Pink', 'contrast(104%) saturate(112%) brightness(103%)'],
};
