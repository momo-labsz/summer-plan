import { render } from 'preact';
import '@fontsource/atkinson-hyperlegible-next/latin-400.css';
import '@fontsource/atkinson-hyperlegible-next/latin-700.css';
import './ui/theme.css';
import { App } from './ui/App';

render(<App />, document.getElementById('app')!);
