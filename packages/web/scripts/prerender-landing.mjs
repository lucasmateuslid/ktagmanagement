// Pré-renderiza a landing em dist/landing.html (HTML pronto para o Google).
// Roda depois do `vite build`. O backend serve landing.html só nos hosts apex;
// os subdomínios de tenant continuam recebendo o index.html do app.
import { createServer } from 'vite';
import { readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

const vite = await createServer({
  root,
  logLevel: 'error',
  appType: 'custom',
  server: { middlewareMode: true, hmr: false, watch: null },
});

try {
  const { default: Landing } = await vite.ssrLoadModule('/pages/Landing/Landing.tsx');
  const { LANDING_SEO: seo } = await vite.ssrLoadModule('/pages/Landing/seo.ts');
  const { FAQS } = await vite.ssrLoadModule('/pages/Landing/components/SalesSections.tsx');
  const React = (await import('react')).default;
  const { renderToString } = await import('react-dom/server');
  const body = renderToString(React.createElement(Landing));

  const shell = await readFile(path.join(root, 'dist/lp.html'), 'utf8');
  const head = [
    `<title>${esc(seo.title)}</title>`,
    `<meta name="description" content="${esc(seo.description)}" />`,
    `<link rel="canonical" href="${seo.siteUrl}" />`,
    `<meta property="og:type" content="website" />`,
    `<meta property="og:locale" content="pt_BR" />`,
    `<meta property="og:site_name" content="${esc(seo.siteName)}" />`,
    `<meta property="og:title" content="${esc(seo.title)}" />`,
    `<meta property="og:description" content="${esc(seo.description)}" />`,
    `<meta property="og:url" content="${seo.siteUrl}" />`,
    `<meta property="og:image" content="${seo.siteUrl}og-image-1200x630.png" />`,
    `<meta property="og:image:width" content="1200" />`,
    `<meta property="og:image:height" content="630" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:image" content="${seo.siteUrl}og-image-1200x630.png" />`,
    `<meta name="twitter:title" content="${esc(seo.title)}" />`,
    `<meta name="twitter:description" content="${esc(seo.description)}" />`,
  ].join('\n    ');

  const ld = [
    { '@context': 'https://schema.org', '@type': 'Organization', name: seo.siteName, url: seo.siteUrl, logo: `${seo.siteUrl}icon-512.png` },
    { '@context': 'https://schema.org', '@type': 'WebSite', name: seo.siteName, url: seo.siteUrl, inLanguage: 'pt-BR' },
    {
      '@context': 'https://schema.org',
      '@type': 'SoftwareApplication',
      name: seo.siteName,
      applicationCategory: 'BusinessApplication',
      operatingSystem: 'Web',
      description: seo.description,
      url: seo.siteUrl,
    },
    {
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: FAQS.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })),
    },
  ]
    .map((o) => `<script type="application/ld+json">${JSON.stringify(o).replace(/</g, '\\u003c')}</script>`)
    .join('\n    ');

  if (!/<title>[^<]*<\/title>/.test(shell)) throw new Error('lp.html sem <title>');
  if (!/<div id="root">\s*<\/div>/.test(shell)) throw new Error('lp.html sem <div id="root"></div> vazio');
  const html = shell
    .replace(/<title>[^<]*<\/title>/, () => `${head}\n    ${ld}`)
    .replace(/<div id="root">\s*<\/div>/, () => `<div id="root">${body}</div>`);
  await writeFile(path.join(root, 'dist/landing.html'), html);
  await rm(path.join(root, 'dist/lp.html'));
  console.log(`[prerender] dist/landing.html (${(html.length / 1024).toFixed(0)} kB, ${body.length} bytes de corpo)`);
} finally {
  await vite.close();
}
