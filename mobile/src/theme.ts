export const theme = {
  bg: '#080b12',
  panel: '#111620',
  panelAlt: '#151b27',
  border: 'rgba(205,215,240,0.11)',
  text: '#f0f1f6',
  muted: '#929aaa',
  faint: '#697385',
  pink: '#ff5d8f',
  mint: '#45e0cf',
  violet: '#a78bfa',
  amber: '#f2c078',
  danger: '#ff8398',
};

export const platformColor = {
  youtube: theme.pink,
  google_news: theme.mint,
  instagram: theme.violet,
} as const;

export const platformLabel = {
  youtube: 'YouTube',
  google_news: 'Google News',
  instagram: 'Instagram',
} as const;
