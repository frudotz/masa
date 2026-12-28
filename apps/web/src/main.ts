import '@masa/ui/tokens.css';
import '@masa/ui/base.css';
import { mount } from 'svelte';
import App from './App.svelte';
import './lib/sound';

const target = document.getElementById('app');
if (!target) throw new Error('Missing application mount point');
mount(App, { target });
