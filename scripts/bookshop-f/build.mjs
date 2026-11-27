// From the repository root: node scripts/bookshop-f/build.mjs
import {readFile, writeFile} from 'node:fs/promises';

const resource = name => new URL(name, import.meta.url);
const catalog = JSON.parse(await readFile(resource('catalog.json'), 'utf8'));
const artworks = {};
const ids = ['empty', ...catalog.flatMap(store => [store.id, ...store.books.map(book => book.id)])];
for (const id of ids) {
  const picture = await readFile(resource('art/' + id + '.webp'));
  if (picture.toString('ascii', 0, 4) !== 'RIFF' || picture.toString('ascii', 8, 12) !== 'WEBP') {
    throw Error('Invalid WebP for ' + id);
  }
  artworks[id] = 'data:image/webp;base64,' + picture.toString('base64');
}
const embed = value => JSON.stringify(value).replaceAll('<', '\\u003c');
const sources = {
  STYLES: await readFile(resource('bookshop.css'), 'utf8'),
  APP: await readFile(resource('bookshop.js'), 'utf8'),
  CATALOG: embed(catalog), ART: embed(artworks)
};
const template = await readFile(resource('bookshop.html'), 'utf8');
const html = template.replace(/\{\{(STYLES|APP|CATALOG|ART)\}\}/g, (_, key) => sources[key]);
await writeFile(resource('../../dist/samples/design-methods/app-f.txt'), html);
