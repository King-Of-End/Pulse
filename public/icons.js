const paths = {
  grid: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
  columns: '<rect x="3" y="4" width="18" height="16" rx="2.5"/><path d="M10 4v16"/>',
  ask: '<path d="M20 13a4 4 0 0 1-4 4H9l-5 4v-5a4 4 0 0 1-1-3V7a4 4 0 0 1 4-4h9a4 4 0 0 1 4 4z"/><path d="M9.6 8a2 2 0 1 1 3.2 1.6l-1.1.9v.4m0 2.4v.1"/>',
  prev: '<path d="M6 5v14M18 5l-9 7 9 7z"/>',
  next: '<path d="M18 5v14M6 5l9 7-9 7z"/>',
  play: '<path d="M7.5 5.3v13.4L19 12z" fill="currentColor" stroke-width="1.3"/>',
  pause: '<path d="M8 6v12m8-12v12" stroke-width="3.3"/>',
  end: '<path d="M4 6l6 6-6 6M11 6l6 6-6 6M21 5v14"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  archive: '<path d="M4 9v11h16V9M3 4h18v5H3zM10 13h4"/>',
  export:
    '<path d="M13 21H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h8l5 5v3M13 3v6h6M11 16h10m-3.5-3.5L21 16l-3.5 3.5"/>',
  box: '<path d="M12 2l9 5v10l-9 5-9-5V7zM3 7l9 5 9-5M12 12v10M7.5 4.5l9 5"/>',
  phone: '<rect x="6" y="2" width="12" height="20" rx="2.5"/><path d="M11 18h2"/>',
  languages: '<path d="M2 5h12M8 2v3M5 8c1 3 4 6 7 7M12 5c-.6 5-4 9-9 12M12 21l5-12 5 12M14 17h6"/>',
  bot: '<rect x="3" y="7" width="18" height="13" rx="4"/><path d="M12 7V3H9M8.5 12v2M15.5 12v2M1 12v3m22-3v3"/>',
  pulse: '<path d="M2 12h5l3-9 4.2 18 3-12 1.8 3h3"/>',
  list: '<path d="M10 6h11M10 12h11M10 18h11M3 6l1.5 1.5L7 4.6M3 12l1.5 1.5L7 10.6M3 18l1.5 1.5L7 16.6"/>',
  chart:
    '<rect x="9" y="2.5" width="6" height="5" rx="1"/><rect x="2" y="16" width="7" height="5" rx="1"/><rect x="15" y="16" width="7" height="5" rx="1"/><path d="M12 8v4M5.5 16v-4h13v4"/>',
  history: '<path d="M3 11a9 9 0 1 1 2 7M3 5v6h6M12 7v5l3 2"/>',
  done: '<path d="M4 12l5.5 5.5L20 6.7"/>',
  ring: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4" fill="currentColor" stroke="none"/>',
  thin: '<circle cx="12" cy="12" r="8" stroke-dasharray="3.2 3.2"/>',
  success: '<circle cx="12" cy="12" r="9"/><path d="M8 12l3 3 5-6"/>',
  failure: '<circle cx="12" cy="12" r="9"/><path d="M9 9l6 6m-6 0 6-6"/>',
  down: '<path d="M6 9l6 6 6-6"/>',
  left: '<path d="M15 5l-7 7 7 7"/>',
  right: '<path d="M9 5l7 7-7 7"/>',
  ipc: '<path d="M4 6h6a3 3 0 0 1 3 3v6a3 3 0 0 0 3 3h4M16 14l4 4-4 4M4 18h2M4 12h2M18 6h2"/>',
  doc: '<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9zM14 3v6h6M8 13h8M8 17h6"/>',
  database:
    '<ellipse cx="12" cy="5.5" rx="8" ry="3"/><path d="M4 5.5v13c0 4 16 4 16 0v-13M4 12c0 4 16 4 16 0"/>',
  filter: '<path d="M3 4h18v3l-7 7v5l-4 2v-7L3 7z"/>',
  eye: '<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  double: '<path d="M2 13l4 4 9-10M10 15l2 2 10-10"/>',
  paperclip:
    '<path d="M19 11l-8 8a5.3 5.3 0 0 1-7.5-7.5l9-9A3.5 3.5 0 0 1 17.4 7.5l-9 9a1.8 1.8 0 0 1-2.5-2.6L14 6"/>',
  link: '<path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.6 1.6M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.6-1.6"/>',
  stream: '<rect x="2" y="5" width="13" height="14" rx="3"/><path d="M15 10l7-4v12l-7-4"/>',
};
export const ic = (k) =>
  '<svg class="pw-ic" viewBox="0 0 24 24" aria-hidden="true">' + (paths[k] || paths.box) + '</svg>';
