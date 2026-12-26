import '@fontsource/saira-condensed/500.css';
import '@fontsource/saira-condensed/600.css';
import '@fontsource/ibm-plex-mono/400.css';
import '@fontsource/coming-soon/400.css';
import './ui/style.css';
import { Game } from './game';

const game = new Game(document.querySelector<HTMLCanvasElement>('#view')!, document.querySelector<HTMLElement>('#ui')!);
if (import.meta.env.DEV) void import('./dev').then((m) => m.expose(game));
game.boot().catch((e: unknown) => {
  console.error(e);
  game.ui.stop('The valley could not be built', 'Reload the page to try again. If it keeps happening, the browser console has the details.');
});
