/** The dashboard's three question groups. The page, the skeletons and the error states all read these strings. */
export const GROUPS = {
  have: {
    id: 'group-have',
    title: 'What do we have?',
    subtitle: 'Products in the catalogue, by lifecycle stage and application.',
  },
  who: {
    id: 'group-who',
    title: 'Who makes it?',
    subtitle: 'Suppliers, the capabilities they run and where they are.',
  },
  changed: {
    id: 'group-changed',
    title: 'What changed?',
    subtitle: 'Additions over the last twelve months, and the latest edits.',
  },
} as const;
