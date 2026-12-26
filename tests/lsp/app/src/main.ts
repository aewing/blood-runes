import App from './App.svelte';
import Row from './lib/Row.svelte';
import { make } from './lib/shapes';

export const shapes = [make('main')];
export const parts = [App, Row];
