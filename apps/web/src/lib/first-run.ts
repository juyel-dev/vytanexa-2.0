/** Marks first-run welcome as seen (localStorage + the cookie older builds read). */
export function markFirstRunDone(): void {
  try {
    localStorage.setItem('vytanexa_first_run', 'done');
    document.cookie = 'vytanexa_first_run=done; path=/; max-age=31536000';
  } catch {
    /* private mode: welcome may show again, harmless */
  }
}
