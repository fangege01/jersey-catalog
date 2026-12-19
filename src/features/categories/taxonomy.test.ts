import { describe, expect, it } from 'vitest';
import { categoryOrigin } from './origin';
import { categoryParentError, standardCategoryTree } from './taxonomy';
import { categoryEnglishName, categorySlugCandidate } from './translationCopy';

describe('FXFSource category structure', () => {
  it('provides a unique English slug and valid parent for every standard category', () => {
    const slugs = [];
    for (const [parent, children] of standardCategoryTree) {
      expect(categoryParentError(parent)).toBeNull();
      slugs.push(categorySlugCandidate(categoryEnglishName(parent)));
      for (const child of children) {
        expect(categoryParentError(child, parent)).toBeNull();
        slugs.push(categorySlugCandidate(categoryEnglishName(child)));
      }
    }
    expect(slugs).not.toContain('');
    expect(new Set(slugs).size).toBe(21);
    expect(slugs).toContain('national-teams');
    expect(slugs).toContain('argentina');
    expect(categoryParentError('曼联', 'Premier League')).toMatch(/俱乐部球队/);
    expect(categoryParentError('曼联', 'Premier League', 'Football Leagues')).toBeNull();
    expect(categoryParentError('曼联', 'Argentina', 'National Teams')).toBeTruthy();
    expect(categoryParentError('复古球衣')).toBeNull();
    expect(categorySlugCandidate('未知分类')).toBe('');
  });

  it('keeps test origins isolated while resolving production worker URLs to the custom domain', () => {
    expect(categoryOrigin('https://jersey-catalog.fxf-1f7.workers.dev')).toBe('https://www.fxfsource.com');
    expect(categoryOrigin('https://test-worker.example.workers.dev')).toBe('https://test-worker.example.workers.dev');
    expect(categoryOrigin('http://localhost:4321')).toBe('http://localhost:4321');
    expect(categoryOrigin('https://jersey-catalog.fxf-1f7.workers.dev', 'https://preflight.example.com')).toBe('https://preflight.example.com');
  });
});
