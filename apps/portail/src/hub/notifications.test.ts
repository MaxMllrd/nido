import { describe, expect, it } from 'vitest';
import { notifActive, prefsNotifs } from './Notifications';
import { DEFAULT_PREFS } from './portail';

describe('réglages des notifications', () => {
  it('tout est actif par défaut', () => {
    const p = prefsNotifs(DEFAULT_PREFS);
    expect(['messages', 'amis', 'groupes', 'jeux', 'trophees'].every((t) => notifActive(p, t as never))).toBe(true);
  });
  it('un genre coupé reste coupé, les autres non', () => {
    const p = prefsNotifs({ ...DEFAULT_PREFS, notifications: { jeux: false } });
    expect(notifActive(p, 'jeux')).toBe(false);
    expect(notifActive(p, 'messages')).toBe(true);
  });
  it('la coupure générale l’emporte sur chaque genre', () => {
    const p = prefsNotifs({ ...DEFAULT_PREFS, notifications: { actives: false, messages: true } });
    expect(notifActive(p, 'messages')).toBe(false);
    expect(notifActive(p, 'trophees')).toBe(false);
  });
});
