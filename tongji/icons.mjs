const shapes = {
  external:'M6 18 18 6M7 6h11v11',
  grid:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  table:'M4 4h16q1 0 1 1v14q0 1-1 1H4q-1 0-1-1V5q0-1 1-1ZM3 9h18M3 14.5h18M9 9v11',
  help:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM9 9a3 3 0 1 1 4.7 2.5Q12 12.5 12 14M12 17v.1',
  info:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM12 11v5M12 7.5v.1',
  lock:'M6 10h12q2 0 2 2v7q0 2-2 2H6q-2 0-2-2v-7q0-2 2-2ZM7 10V8a5 5 0 0 1 10 0v2M12 14v3',
  calendar:'M5 5h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2ZM7 3v4M17 3v4M3 10h18M8 15h2M14 15h2',
  filters:'M3 7h4m5 0h9M3 17h9m5 0h4M12 7a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0ZM17 17a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0Z',
  refresh:'M20 10a8 8 0 1 0-1 7M20 4v6h-6',
  search:'M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 0 1 15 0ZM16 16l5 5',
  download:'M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4',
  arrow:'M4 12h16m-7-7 7 7-7 7',
  left:'m15 5-7 7 7 7', right:'m9 5 7 7-7 7', x:'M6 6l12 12M6 18 18 6',
  eye:'M2 12Q12-4 22 12 12 28 2 12ZM15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z',
  users:'M13 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0ZM2 20v-1a6 5 0 0 1 6-5h2a6 5 0 0 1 6 5v1M17 5a3.5 3.5 0 0 1 0 7M18 15q4 1 4 5',
  clock:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM12 6v6l4 3',
  mail:'M4 5h16q2 0 2 2v10q0 2-2 2H4q-2 0-2-2V7q0-2 2-2ZM3 6l9 7 9-7',
  home:'M2 11 12 3l10 8M5 9v12h14V9M10 21v-7h4v7',
  work:'M4 7h16q1 0 1 1v11q0 1-1 1H4q-1 0-1-1V8q0-1 1-1ZM8 7V4h8v3M3 12q9 4 18 0M12 12v3',
  click:'M5 4l6 17 3-7 7-3ZM15 15l5 5'
};
export function icon(key) {
  return `<i aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75"
    stroke-linecap="round" stroke-linejoin="round"><path d="${shapes[key]}"/></svg></i>`;
}
document.querySelectorAll('[data-icon]').forEach(el => { el.outerHTML = icon(el.dataset.icon); });
