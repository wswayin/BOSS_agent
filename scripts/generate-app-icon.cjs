const { mkdir, writeFile } = require("node:fs/promises");
const { join, resolve } = require("node:path");
const { deflateSync } = require("node:zlib");

const root = process.cwd();
const outputDir = resolve(root, "assets");
const icoSizes = [16, 24, 32, 48, 64, 128, 256];

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});

async function main() {
  await mkdir(outputDir, { recursive: true });

  const frames = icoSizes.map((size) => ({
    size,
    png: renderIconPng(size)
  }));

  await writeFile(join(outputDir, "app-icon.png"), frames.at(-1).png);
  await writeFile(join(outputDir, "app-icon.ico"), encodeIco(frames));
  console.log(`Generated ${join(outputDir, "app-icon.ico")} and app-icon.png`);
}

function renderIconPng(size) {
  const scale = size < 48 ? 8 : 4;
  const canvas = createCanvas(size * scale, size * scale);
  const unit = canvas.width / 256;

  drawRoundedRect(canvas, 18 * unit, 18 * unit, 220 * unit, 220 * unit, 48 * unit, (x, y) => {
    const gx = x / canvas.width;
    const gy = y / canvas.height;
    return mixColor([7, 31, 43, 255], [15, 118, 110, 255], gx * 0.42 + gy * 0.58);
  });

  drawRoundedRect(canvas, 36 * unit, 38 * unit, 184 * unit, 180 * unit, 36 * unit, [255, 255, 255, 20]);
  drawRoundedRect(canvas, 174 * unit, 49 * unit, 34 * unit, 34 * unit, 13 * unit, [245, 176, 66, 255]);
  drawRoundedRect(canvas, 68 * unit, 58 * unit, 31 * unit, 140 * unit, 15 * unit, [245, 250, 252, 255]);
  drawRoundedRect(canvas, 88 * unit, 59 * unit, 87 * unit, 62 * unit, 31 * unit, [245, 250, 252, 255]);
  drawRoundedRect(canvas, 88 * unit, 132 * unit, 96 * unit, 66 * unit, 33 * unit, [245, 250, 252, 255]);
  drawRoundedRect(canvas, 112 * unit, 81 * unit, 39 * unit, 21 * unit, 11 * unit, [10, 58, 66, 255]);
  drawRoundedRect(canvas, 112 * unit, 154 * unit, 47 * unit, 23 * unit, 12 * unit, [9, 70, 76, 255]);
  drawRoundedRect(canvas, 42 * unit, 205 * unit, 172 * unit, 10 * unit, 5 * unit, [245, 176, 66, 255]);

  return encodePng(size, size, downsample(canvas, size, size));
}

function createCanvas(width, height) {
  return {
    width,
    height,
    data: Buffer.alloc(width * height * 4)
  };
}

function drawRoundedRect(canvas, x, y, width, height, radius, colorOrFn) {
  const left = Math.max(0, Math.floor(x));
  const top = Math.max(0, Math.floor(y));
  const right = Math.min(canvas.width, Math.ceil(x + width));
  const bottom = Math.min(canvas.height, Math.ceil(y + height));

  for (let py = top; py < bottom; py += 1) {
    for (let px = left; px < right; px += 1) {
      if (insideRoundedRect(px + 0.5, py + 0.5, x, y, width, height, radius)) {
        const color = typeof colorOrFn === "function" ? colorOrFn(px, py) : colorOrFn;
        blendPixel(canvas, px, py, color);
      }
    }
  }
}

function insideRoundedRect(px, py, x, y, width, height, radius) {
  const innerLeft = x + radius;
  const innerRight = x + width - radius;
  const innerTop = y + radius;
  const innerBottom = y + height - radius;

  if ((px >= innerLeft && px <= innerRight) || (py >= innerTop && py <= innerBottom)) {
    return true;
  }

  const cx = px < innerLeft ? innerLeft : innerRight;
  const cy = py < innerTop ? innerTop : innerBottom;
  const dx = px - cx;
  const dy = py - cy;
  return dx * dx + dy * dy <= radius * radius;
}

function blendPixel(canvas, x, y, color) {
  const index = (y * canvas.width + x) * 4;
  const sourceAlpha = color[3] / 255;
  const targetAlpha = canvas.data[index + 3] / 255;
  const outAlpha = sourceAlpha + targetAlpha * (1 - sourceAlpha);

  if (outAlpha <= 0) {
    return;
  }

  for (let channel = 0; channel < 3; channel += 1) {
    const source = color[channel] * sourceAlpha;
    const target = canvas.data[index + channel] * targetAlpha * (1 - sourceAlpha);
    canvas.data[index + channel] = Math.round((source + target) / outAlpha);
  }

  canvas.data[index + 3] = Math.round(outAlpha * 255);
}

function downsample(canvas, width, height) {
  const output = Buffer.alloc(width * height * 4);
  const scaleX = canvas.width / width;
  const scaleY = canvas.height / height;

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const startX = Math.floor(x * scaleX);
      const endX = Math.floor((x + 1) * scaleX);
      const startY = Math.floor(y * scaleY);
      const endY = Math.floor((y + 1) * scaleY);
      const totals = [0, 0, 0, 0];
      let count = 0;

      for (let py = startY; py < endY; py += 1) {
        for (let px = startX; px < endX; px += 1) {
          const sourceIndex = (py * canvas.width + px) * 4;
          for (let channel = 0; channel < 4; channel += 1) {
            totals[channel] += canvas.data[sourceIndex + channel];
          }
          count += 1;
        }
      }

      const targetIndex = (y * width + x) * 4;
      for (let channel = 0; channel < 4; channel += 1) {
        output[targetIndex + channel] = Math.round(totals[channel] / count);
      }
    }
  }

  return output;
}

function mixColor(start, end, amount) {
  const t = Math.max(0, Math.min(1, amount));
  return start.map((value, index) => Math.round(value + (end[index] - value) * t));
}

function encodePng(width, height, rgba) {
  const raw = Buffer.alloc((width * 4 + 1) * height);

  for (let y = 0; y < height; y += 1) {
    const rowStart = y * (width * 4 + 1);
    raw[rowStart] = 0;
    rgba.copy(raw, rowStart + 1, y * width * 4, (y + 1) * width * 4);
  }

  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk("IHDR", createIhdr(width, height)),
    pngChunk("IDAT", deflateSync(raw)),
    pngChunk("IEND", Buffer.alloc(0))
  ]);
}

function createIhdr(width, height) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  return ihdr;
}

function pngChunk(type, data) {
  const typeBuffer = Buffer.from(type, "ascii");
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuffer, data])), 0);
  return Buffer.concat([length, typeBuffer, data, crc]);
}

function encodeIco(frames) {
  const header = Buffer.alloc(6 + frames.length * 16);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(frames.length, 4);

  let imageOffset = header.length;
  frames.forEach((frame, index) => {
    const entryOffset = 6 + index * 16;
    header[entryOffset] = frame.size >= 256 ? 0 : frame.size;
    header[entryOffset + 1] = frame.size >= 256 ? 0 : frame.size;
    header[entryOffset + 2] = 0;
    header[entryOffset + 3] = 0;
    header.writeUInt16LE(1, entryOffset + 4);
    header.writeUInt16LE(32, entryOffset + 6);
    header.writeUInt32LE(frame.png.length, entryOffset + 8);
    header.writeUInt32LE(imageOffset, entryOffset + 12);
    imageOffset += frame.png.length;
  });

  return Buffer.concat([header, ...frames.map((frame) => frame.png)]);
}

const crcTable = Array.from({ length: 256 }, (_, index) => {
  let value = index;
  for (let bit = 0; bit < 8; bit += 1) {
    value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
  }
  return value >>> 0;
});

function crc32(buffer) {
  let crc = 0xffffffff;
  for (const byte of buffer) {
    crc = crcTable[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}
