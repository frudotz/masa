import type { GameUi } from '../types';
import Final from './Final.svelte';
import { outcome } from './outcome';
import Table from './Table.svelte';

export const ui: GameUi = { Table, Final, outcome };
