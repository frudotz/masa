import '@masa/ui/tokens.css';
import '@masa/ui/base.css';
import { mount } from 'svelte';
import App from './App.svelte';
import Framed from './components/Framed.svelte';
import { isFramedByOthers } from './lib/dom';
import './lib/sound';
import AssetLoadNotice from '../pwa/AssetLoadNotice.svelte';

const target = document.getElementById('app');
if (!target) throw new Error('Missing application mount point');
mount(AssetLoadNotice, { target: document.body });
// Buttons that nobody sees in a foreign page could take clicks meant for that page.
mount(isFramedByOthers() ? Framed : App, { target });
