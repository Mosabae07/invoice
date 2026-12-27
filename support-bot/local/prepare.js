// Works out the sample shop's vectors once, so the page is ready straight away. Run: npm run prepare-shop
import fs from 'node:fs'; import { SHOP } from '../public/shop.js'; import { units, pack } from '../public/bot.js'; import { embed } from '../core/models.js';
const o = {}; for (const a of SHOP.articles) o[a.id] = (await embed(units(a))).map(pack); fs.writeFileSync(new URL('../public/shop-vectors.json', import.meta.url), JSON.stringify(o)); console.log('Saved', Object.keys(o).length, 'answers');
