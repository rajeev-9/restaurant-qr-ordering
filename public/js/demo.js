import { core } from './core.js'; import { connect } from './lib.js';
const api = await connect(core), b = document.getElementById('reset');
if (!api.reset) b.remove(); else b.onclick = () => { if (!confirm('Put the demo restaurant back to its first state?')) return; api.reset(); Object.keys(localStorage).filter(k => k.startsWith('plateqr:orders')).forEach(k => localStorage.removeItem(k)); location.reload(); };
