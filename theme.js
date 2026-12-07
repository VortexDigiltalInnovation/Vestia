const key = 'vestia.theme';
const root = document.documentElement;
const system = matchMedia('(prefers-color-scheme: dark)');
let choice;
try { choice = localStorage.getItem(key); } catch {}
if (choice !== 'dark' && choice !== 'light') choice = null;
function apply() {
  const dark = choice ? choice === 'dark' : system.matches;
  root.dataset.theme = dark ? 'dark' : 'light';
  const button = document.getElementById('themeToggle');
  if (button) button.setAttribute('aria-pressed', String(dark));
}
apply();
document.addEventListener('DOMContentLoaded', () => {
  apply();
  document.getElementById('themeToggle').addEventListener('click', () => {
    choice = root.dataset.theme === 'dark' ? 'light' : 'dark';
    try { localStorage.setItem(key, choice); } catch {}
    apply();
  });
});
system.addEventListener('change', apply);
