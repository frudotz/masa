import '@masa/ui/tokens.css';
import '@masa/ui/base.css';
import { mount } from 'svelte';
import App from './App.svelte';
import './lib/sound';
import AssetLoadNotice from '../pwa/AssetLoadNotice.svelte';

const target = document.getElementById('app');
if (!target) throw new Error('Missing application mount point');
mount(AssetLoadNotice, { target: document.body });
mount(App, { target });
