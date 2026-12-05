import { themes as prismThemes } from 'prism-react-renderer';

export default {
  title: 'Feuer',
  tagline: 'Cost-aware caching in memory and on disk',
  url: 'https://feuer-rs.github.io',
  baseUrl: '/',
  organizationName: 'feuer-rs',
  projectName: 'feuer-rs.github.io',
  onBrokenLinks: 'throw',
  presets: [
    ['classic', {
      docs: {
        routeBasePath: '/',
        sidebarPath: './sidebars.js',
        editUrl: 'https://github.com/feuer-rs/feuer/edit/main/website/',
      },
      blog: false,
      theme: {
        customCss: './src/css/custom.css',
      },
    }],
  ],
  themeConfig: {
    colorMode: {
      defaultMode: 'dark',
      respectPrefersColorScheme: false,
    },
    navbar: {
      title: 'Feuer',
      logo: {
        alt: 'Feuer flaming horse',
        src: 'https://raw.githubusercontent.com/feuer-rs/feuer/main/horse_logo.svg',
      },
      items: [
        { to: '/', label: 'Introduction', position: 'left', activeBaseRegex: '^/$' },
        { to: '/architecture', label: 'Architecture', position: 'left' },
        { to: '/queues', label: 'I/O Queues', position: 'left' },
        { href: 'https://docs.rs/feuer', label: 'API', position: 'right' },
        { href: 'https://github.com/feuer-rs/feuer', label: 'GitHub', position: 'right' },
      ],
    },
    prism: {
      theme: prismThemes.github,
      darkTheme: prismThemes.nightOwl,
      additionalLanguages: ['rust', 'toml'],
    },
  },
};
