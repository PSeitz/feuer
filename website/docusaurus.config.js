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
    }],
  ],
  themeConfig: {
    navbar: {
      title: 'Feuer',
      logo: {
        alt: 'Feuer flaming horse',
        src: 'https://raw.githubusercontent.com/feuer-rs/feuer/main/horse_logo.svg',
      },
      items: [
        { to: '/', label: 'Guide', position: 'left', activeBaseRegex: '^/(?!architecture|queues)' },
        { to: '/architecture', label: 'Architecture', position: 'left' },
        { to: '/queues', label: 'I/O Queues', position: 'left' },
        { href: 'https://docs.rs/feuer', label: 'API', position: 'right' },
        { href: 'https://github.com/feuer-rs/feuer', label: 'GitHub', position: 'right' },
      ],
    },
    prism: {
      additionalLanguages: ['rust', 'toml'],
    },
  },
};
