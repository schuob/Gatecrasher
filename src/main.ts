import { App } from './client/app';
import { Loader } from './client/hud/loader';

const root = document.getElementById('game');
if (!root) throw new Error('missing #game');
const loader = new Loader(document.getElementById('loader'));
App.boot(root, loader).then(
  () => loader.done(),
  (err: unknown) => {
    loader.fail(err);
    throw err;
  },
);
