import assert from 'node:assert/strict';
import { test } from 'node:test';
import { configureSite, renderHead, robots, sitemap } from '../server/seo.ts';

test('the public site has one canonical origin shared by metadata, robots, and sitemap', () => {
  const site = configureSite({ production: true, siteUrl: 'https://scribblr.example' });
  assert.equal(site.url, 'https://scribblr.example/');
  assert.equal(site.indexable, true);
  const head = renderHead(site);
  assert.equal((head.match(/rel="canonical"/g) ?? []).length, 1);
  assert.match(head, /href="https:\/\/scribblr.example\/"/);
  assert.match(head, /index, follow, max-image-preview:large/);
  assert.match(head, /https:\/\/scribblr.example\/social-card.png/);
  const data = JSON.parse(head.match(/<script type="application\/ld\+json">(.*?)<\/script>/)![1]);
  assert.equal(data['@type'], 'WebApplication');
  assert.equal(data.url, site.url);
  assert.match(robots(site), /Sitemap: https:\/\/scribblr.example\/sitemap.xml/);
  assert.match(sitemap(site)!, /<loc>https:\/\/scribblr.example\/<\/loc>/);
  assert.doesNotMatch(sitemap(site)!, /lastmod/);
});

test('development, previews, and unconfigured hosts are excluded from indexing', () => {
  for (const options of [
    { production: false, siteUrl: 'https://scribblr.example' },
    { production: true },
    { production: true, siteUrl: 'https://scribblr.example', indexing: 'disabled' },
  ]) {
    const site = configureSite(options);
    assert.equal(site.indexable, false);
    assert.match(renderHead(site), /noindex, follow/);
    assert.equal(robots(site), 'User-agent: *\nDisallow: /\n');
    assert.equal(sitemap(site), null);
  }
  const head = renderHead(configureSite({ production: true }));
  assert.doesNotMatch(head, /rel="canonical"|og:url|application\/ld\+json/);
});

test('invalid site URLs and indexing settings fail explicitly', () => {
  for (const siteUrl of [
    'scribblr.example',
    'javascript:alert(1)',
    'https://name:password@scribblr.example',
    'https://scribblr.example/editor',
    'https://scribblr.example/?preview=true',
    'https://scribblr.example/#editor',
    'https://scribblr.example/?',
    'https://scribblr.example/#',
  ])
    assert.throws(() => configureSite({ production: true, siteUrl }), /SITE_URL/);
  assert.throws(() => configureSite({ production: true, indexing: 'enable' }), /INDEXING/);
});
