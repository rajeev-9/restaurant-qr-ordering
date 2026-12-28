// Login and sound shared by the kitchen and manager screens.
import { core } from './core.js'; import { $, connect, field, formData, html, render } from './lib.js';
export const api = await connect(core); export const app = $('#app');
let audio; export const soundOn = () => { audio ||= new (window.AudioContext || window.webkitAudioContext)(); audio.resume(); beep(); };
export const hasSound = () => !!audio;
export function beep() { if (!audio) return; [0, .18].forEach(d => { const o = audio.createOscillator(), g = audio.createGain(); o.frequency.value = 880; g.gain.setValueAtTime(.25, audio.currentTime + d); g.gain.exponentialRampToValueAtTime(.001, audio.currentTime + d + .15); o.connect(g).connect(audio.destination); o.start(audio.currentTime + d); o.stop(audio.currentTime + d + .16); }); }
export const demoLogin = l => api.login({ login: l, password: l + '-demo' });
export function login(title, demos, done) {
  render(app, html`<main class="login"><h1>${title}</h1><form class="card" id="lf">${field('Login name', 'login', 'required autocomplete="username" autocapitalize="none"')}${field('Password', 'password', 'type="password" required autocomplete="current-password"')}<button class="btn pri full">Log in</button><p class="err" role="alert"></p></form>${api.demo && html`<p class="mut">Demo logins</p><div class="row">${demos.map(d => html`<button class="btn sm" data-demo="${d}">${d[0].toUpperCase() + d.slice(1)}</button>`)}</div>`}</main>`);
  $('#lf').onsubmit = async e => { e.preventDefault(); try { await api.login(formData(e.target)); done(); } catch (x) { $('.err').textContent = x.message; } };
  app.querySelectorAll('[data-demo]').forEach(b => { b.onclick = async () => { await demoLogin(b.dataset.demo); done(); }; });
}
export async function start(load) { const want = new URLSearchParams(location.search).get('demo'); if (want && api.demo) { try { await demoLogin(want); } catch { /* shows login */ } } api.watch(load); await load(); }
