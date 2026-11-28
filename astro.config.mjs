// @ts-check
import { defineConfig } from 'astro/config';

// 網站目前放在 GitHub Pages：https://alex-zhuang0411.github.io/calligraphy/
// 之後若改用自己的網域，把 site 換成新網址、base 改成 '/' 即可。
export default defineConfig({
  site: 'https://alex-zhuang0411.github.io',
  base: '/calligraphy',
  trailingSlash: 'ignore',
});
