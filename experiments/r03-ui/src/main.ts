import './styles/tokens.css';
import './styles/base.css';
import { mount } from 'svelte';
import { preferences } from './lib/preferences.svelte.ts';
import App from './App.svelte';

preferences.applyToDocument();

const target = document.getElementById('app');
if (!target) {
  throw new Error('Root mount element #app not found');
}

mount(App, { target });
