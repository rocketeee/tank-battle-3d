import './styles.css';
import { Game } from './game/Game';

const app = document.getElementById('app')!;

const loading = document.createElement('div');
loading.className = 'loading';
loading.innerHTML =
  '<div class="spin"></div><div class="load-label">正在装配 3D 卡通战车与战场……</div><div class="load-pct" style="font-weight:800;opacity:.85;font-size:14px">0%</div>';
app.appendChild(loading);
const pctEl = loading.querySelector('.load-pct') as HTMLElement;

async function boot() {
  try {
    const game = new Game(app);
    (window as unknown as { __tankGame?: Game }).__tankGame = game;
    await game.init((ratio) => {
      if (pctEl) pctEl.textContent = `${Math.round(ratio * 100)}%`;
    });
  } catch (err) {
    loading.innerHTML = `<div style="color:#ff8a8a;max-width:82%;text-align:center">加载失败:<br/>${(err as Error).message}</div>`;
    console.error(err);
    return;
  }
  loading.remove();
}

requestAnimationFrame(() => requestAnimationFrame(() => void boot()));

// Prevent context menu / iOS pinch zoom during intense mobile play
window.addEventListener('contextmenu', (e) => e.preventDefault());
document.addEventListener('gesturestart', (e) => e.preventDefault());
