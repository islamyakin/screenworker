import { state } from './state.js';
import { store } from './storage.js';

export const myName = () => store.get('name', '').trim().slice(0, 28);

export const coupleName = () => `${myName() || 'You'} & ${state.partner.name || 'Partner'}`;

export const mySprite = () => (state.role === 'view' ? 'a' : 'b');

export const youSprite = () => (state.role === 'view' ? 'b' : 'a');
