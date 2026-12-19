import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const images = fileURLToPath(new URL('../../../assets/images/', import.meta.url));

test('launch and platform PNGs have the required dimensions and alpha channels', () => {
  for (const [name, size, alpha] of [
    ['icon.png', 1024, false],
    ['splash-icon.png', 1024, true],
    ['android-icon-foreground.png', 1024, true],
    ['android-icon-background.png', 1024, false],
    ['android-icon-monochrome.png', 1024, true],
    ['favicon.png', 48, false],
  ]) {
    const png = fs.readFileSync(new URL(name, new URL(`file://${images}`)));
    assert.equal(png.toString('hex', 0, 8), '89504e470d0a1a0a', name);
    assert.equal(png.readUInt32BE(16), size, name);
    assert.equal(png.readUInt32BE(20), size, name);
    assert.equal(png[25] === 6 || png[25] === 4, alpha, name);
  }
});
