import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig, type DefaultTheme } from 'vitepress';

// Written by TypeDoc (`npm run docs:api`, typedoc-vitepress-theme). Missing until the reference has
// been generated, which `docs:dev`/`docs:build` always do first.
const typedocSidebarPath = fileURLToPath(
  new URL('../reference/api/typedoc-sidebar.json', import.meta.url),
);
const typedocSidebar: DefaultTheme.SidebarItem[] = existsSync(typedocSidebarPath)
  ? (JSON.parse(readFileSync(typedocSidebarPath, 'utf-8')) as DefaultTheme.SidebarItem[])
  : [];

// https://vitepress.dev/reference/site-config
export default defineConfig({
  title: 'barn-benveg',
  description: 'A simple, async rule engine for TypeScript and JavaScript.',
  lang: 'en-US',
  // Published on GitHub Pages at https://barn-benveg.arvarus.com/.
  base: '/',
  cleanUrls: true,
  lastUpdated: true,
  themeConfig: {
    nav: [
      { text: 'Guide', link: '/guide/getting-started' },
      { text: 'Examples', link: '/guide/examples' },
      { text: 'Reference', link: '/reference/api/' },
    ],
    sidebar: [
      {
        text: 'Guide',
        items: [
          { text: 'Getting started', link: '/guide/getting-started' },
          { text: 'How it works', link: '/guide/how-it-works' },
          { text: 'Examples', link: '/guide/examples' },
        ],
      },
      {
        text: 'Reference (generated)',
        items: [
          {
            text: 'TypeScript API',
            link: '/reference/api/',
            collapsed: true,
            items: typedocSidebar,
          },
        ],
      },
    ],
    search: { provider: 'local' },
    socialLinks: [
      { icon: 'github', link: 'https://github.com/arvarus/barn-benveg' },
      { icon: 'npm', link: 'https://www.npmjs.com/package/@arvarus/barn-benveg' },
    ],
    editLink: {
      pattern: 'https://github.com/arvarus/barn-benveg/edit/master/docs/:path',
      text: 'Edit this page on GitHub',
    },
    footer: { message: 'Released under the GPL-3.0-only License.' },
  },
});
