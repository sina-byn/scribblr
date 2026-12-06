import { SITE_DESCRIPTION, SITE_TITLE } from '../src/lib/site.ts';

type Options = { production: boolean; siteUrl?: string; indexing?: string };
export type Site = { url: string | null; indexable: boolean };

export function configureSite({ production, siteUrl, indexing }: Options): Site {
  if (indexing !== undefined && indexing !== 'enabled' && indexing !== 'disabled')
    throw new Error('INDEXING must be "enabled" or "disabled".');
  let url: URL | null = null;
  if (siteUrl) {
    try {
      url = new URL(siteUrl);
    } catch {
      throw new Error('SITE_URL must be an absolute HTTP(S) site origin.');
    }
    if (
      !['http:', 'https:'].includes(url.protocol) ||
      url.username ||
      url.password ||
      url.href !== `${url.origin}/`
    )
      throw new Error(
        'SITE_URL must be an HTTP(S) origin without credentials, a path, or a query.',
      );
  }
  return {
    url: url?.href ?? null,
    indexable: production && url !== null && indexing !== 'disabled',
  };
}

function escape(value: string) {
  return value.replaceAll(/[&<>"']/g, character => {
    const entities: Record<string, string> = {
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;',
    };
    return entities[character];
  });
}

export function renderHead(site: Site) {
  const tags = [
    `<title>${escape(SITE_TITLE)}</title>`,
    `<meta name="description" content="${escape(SITE_DESCRIPTION)}">`,
    `<meta name="robots" content="${site.indexable ? 'index, follow, max-image-preview:large' : 'noindex, follow'}">`,
    '<meta property="og:type" content="website">',
    '<meta property="og:site_name" content="Scribblr">',
    `<meta property="og:title" content="${escape(SITE_TITLE)}">`,
    `<meta property="og:description" content="${escape(SITE_DESCRIPTION)}">`,
    `<meta name="twitter:card" content="${site.url ? 'summary_large_image' : 'summary'}">`,
    `<meta name="twitter:title" content="${escape(SITE_TITLE)}">`,
    `<meta name="twitter:description" content="${escape(SITE_DESCRIPTION)}">`,
  ];
  if (site.url) {
    const image = new URL('social-card.png', site.url).href;
    tags.push(
      `<link rel="canonical" href="${escape(site.url)}">`,
      `<meta property="og:url" content="${escape(site.url)}">`,
      `<meta property="og:image" content="${escape(image)}">`,
      '<meta property="og:image:width" content="1200">',
      '<meta property="og:image:height" content="630">',
      '<meta property="og:image:alt" content="Scribblr. Draw, animate, and export your handwritten signature.">',
      `<meta name="twitter:image" content="${escape(image)}">`,
    );
    const application = {
      '@context': 'https://schema.org',
      '@type': 'WebApplication',
      '@id': `${site.url}#app`,
      name: 'Scribblr',
      url: site.url,
      description: SITE_DESCRIPTION,
      applicationCategory: 'DesignApplication',
      operatingSystem: 'Any',
      browserRequirements: 'Requires JavaScript for drawing and exporting.',
      isAccessibleForFree: true,
      sameAs: 'https://github.com/sina-byn/scribblr',
    };
    tags.push(
      `<script type="application/ld+json">${JSON.stringify(application).replaceAll('<', '\\u003c')}</script>`,
    );
  }
  return tags.join('\n');
}

export function robots(site: Site) {
  return site.indexable
    ? `User-agent: *\nAllow: /\n\nSitemap: ${new URL('sitemap.xml', site.url!).href}\n`
    : 'User-agent: *\nDisallow: /\n';
}

export function sitemap(site: Site) {
  if (!site.indexable || !site.url) return null;
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>${escape(site.url)}</loc></url></urlset>\n`;
}
