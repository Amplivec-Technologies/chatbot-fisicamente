import { describe, expect, it } from 'vitest';

import page from '../index.html?raw';

describe('FisicaMente profile', () => {
  it('uses the official name and displays the updated profile and attribution', () => {
    const profile = new DOMParser().parseFromString(page, 'text/html');
    const normalizedPage = page.replace(/\s+/g, ' ');

    expect(profile.title).toBe('FisicaMente | Tutor conversacional de física');
    expect(
      profile
        .querySelector('meta[name="description"]')
        ?.getAttribute('content'),
    ).toMatch(/^FisicaMente:/);
    expect(profile.querySelector('.brand-name')?.textContent).toBe(
      'FisicaMente',
    );
    expect(profile.querySelector('.brand')?.getAttribute('aria-label')).toBe(
      'FisicaMente, inicio',
    );
    expect(profile.querySelector('#conversation-title')?.textContent).toBe(
      'FisicaMente',
    );
    expect(profile.querySelector('.message-author')?.textContent).toBe(
      'FisicaMente',
    );
    expect(normalizedPage).toContain(
      'Te ayudo a resolver problemas de física construyendo sentido conceptual juntos.',
    );
    expect(profile.querySelector('.message-bubble p')?.textContent).toBe(
      '¿En qué puedo ayudarte?',
    );
    expect(profile.querySelector('.attribution a')?.getAttribute('href')).toBe(
      'https://amplivec.com/',
    );
    expect(
      profile.querySelector('link[rel="icon"]')?.getAttribute('href'),
    ).toBe('/favicon.ico');
  });
});
