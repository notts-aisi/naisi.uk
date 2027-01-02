/**
 * A DOWNLOADED PICTURE IS READ FOR NAMES WHERE A PNG CAN CARRY WORDS, never
 * in its compressed pixel data.
 *
 * A browser spec that downloads a chart's picture proves it names nobody.
 * Searching the whole file as text cannot prove that (a name drawn in the
 * picture is pixels, not letters) and fails by chance: compressed pixel data
 * is as good as random bytes, and a three-letter first name standing between
 * two bytes that are not letters turns up about once in every thirty million
 * places, which is once in a few hundred pictures. So the spec searches what
 * `pngTextOutsideImageData` returns: every byte outside the image data, with
 * compressed text chunks inflated.
 *
 * Held here, each with the case that would fail without it:
 *   1. a name in a text chunk of every kind is in what is returned, a
 *      compressed one included (the old search could not see those);
 *   2. the same letters in the image data are not (the chance match);
 *   3. a file it cannot read whole is refused, never read as saying nothing;
 *   4. nothing in the browser suite (its specs, its helpers, its fixtures)
 *      reads a downloaded file's bytes whole as text.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { crc32, deflateSync } from "node:zlib";
import { pngTextOutsideImageData } from "../scripts/e2e/lib/pngText.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const NAME = "Robin";
const named = (text) => new RegExp(`\\b${NAME}\\b`).test(text);

/** One chunk: its length, its type, its data and its checksum. */
function chunk(type, data = Buffer.alloc(0)) {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(data.length, 0);
  head.write(type, 4, "latin1");
  const sum = Buffer.alloc(4);
  sum.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), data])), 0);
  return Buffer.concat([head, data, sum]);
}

/** A one-pixel picture's header. */
const IHDR = chunk("IHDR", Buffer.from([0, 0, 0, 1, 0, 0, 0, 1, 8, 2, 0, 0, 0]));
const IEND = chunk("IEND");
/** Image data that is NOT compressed pixels but the name itself between two bytes that are not letters: the chance match, made certain. */
const IDAT_SPELLING_THE_NAME = chunk("IDAT", Buffer.from(`\x00\x01 ${NAME} \xff\xfe`, "latin1"));
const IDAT = chunk("IDAT", deflateSync(Buffer.from([0, 255, 255, 255])));

const png = (...chunks) => Buffer.concat([SIGNATURE, IHDR, ...chunks, IEND]);
const zero = Buffer.from([0]);

test("a name in a plain text chunk is in what is returned", () => {
  const file = png(chunk("tEXt", Buffer.concat([Buffer.from("Author"), zero, Buffer.from(`${NAME} Hale`)])), IDAT);
  assert.ok(named(pngTextOutsideImageData(file)));
});

test("a name in a compressed text chunk is in what is returned, though the file's own bytes do not spell it", () => {
  const file = png(chunk("zTXt", Buffer.concat([Buffer.from("Comment"), zero, zero, deflateSync(Buffer.from(`made for ${NAME} Hale`))])), IDAT);
  assert.ok(!named(file.toString("latin1")), "the compressed bytes do not spell the name, so a search of the whole file missed it");
  assert.ok(named(pngTextOutsideImageData(file)));
});

test("a name in an international text chunk is in what is returned, compressed or not", () => {
  const head = (flag) => Buffer.concat([Buffer.from("Title"), zero, Buffer.from([flag, 0]), Buffer.from("en"), zero, Buffer.from("Titre"), zero]);
  const plain = png(chunk("iTXt", Buffer.concat([head(0), Buffer.from(`${NAME}, week 2`, "utf8")])), IDAT);
  const squeezed = png(chunk("iTXt", Buffer.concat([head(1), deflateSync(Buffer.from(`${NAME}, week 2`, "utf8"))])), IDAT);
  assert.ok(named(pngTextOutsideImageData(plain)));
  assert.ok(named(pngTextOutsideImageData(squeezed)));
});

test("a name in a chunk of a kind nobody has heard of, and after the end of the picture, is in what is returned", () => {
  assert.ok(named(pngTextOutsideImageData(png(chunk("prVt", Buffer.from(`for ${NAME}`)), IDAT))));
  assert.ok(named(pngTextOutsideImageData(Buffer.concat([png(IDAT), Buffer.from(` ${NAME} `)]))));
});

test("a name at the very start of a chunk's data is in what is returned, which a search of the whole file could never see", () => {
  // In the file, a chunk's four-letter type stands straight before its data, so a name that BEGINS the data has a
  // letter in front of it and the whole-file search's word boundary never matched it.
  const file = png(chunk("prVt", Buffer.from(`${NAME} was here`)), IDAT);
  assert.ok(!named(file.toString("latin1")), "the whole file, read as text, runs the chunk's type into the name");
  assert.ok(named(pngTextOutsideImageData(file)));
  const keyword = png(chunk("tEXt", Buffer.concat([Buffer.from(NAME), zero, Buffer.from("a keyword that is a name")])), IDAT);
  assert.ok(named(pngTextOutsideImageData(keyword)));
});

test("the same letters inside the image data are not in what is returned", () => {
  const file = png(IDAT_SPELLING_THE_NAME);
  assert.ok(named(file.toString("latin1")), "the whole file, read as text, spells the name: the chance match");
  assert.ok(!named(pngTextOutsideImageData(file)));
  const animated = png(IDAT, chunk("fdAT", Buffer.from(`\x00\x00\x00\x01 ${NAME} \xff`, "latin1")));
  assert.ok(!named(pngTextOutsideImageData(animated)), "an animated picture's frame data is image data too");
});

test("a picture with nothing in words says nothing of anybody", () => {
  assert.ok(!named(pngTextOutsideImageData(png(IDAT))));
});

test("a file it cannot read whole is refused, never read as saying nothing", () => {
  const whole = png(chunk("tEXt", Buffer.concat([Buffer.from("Author"), zero, Buffer.from(NAME)])), IDAT);
  assert.throws(() => pngTextOutsideImageData(Buffer.from("not a picture at all")), /not a PNG/);
  assert.throws(() => pngTextOutsideImageData("a string"), /not a buffer/);
  assert.throws(() => pngTextOutsideImageData(whole.subarray(0, whole.length - 20)), /runs past the end|no end chunk/);
  assert.throws(() => pngTextOutsideImageData(Buffer.concat([SIGNATURE, IHDR, IDAT])), /no end chunk/);
  assert.throws(() => pngTextOutsideImageData(png()), /no image data/);
  const broken = png(chunk("zTXt", Buffer.concat([Buffer.from("Comment"), zero, zero, Buffer.from("not deflated")])), IDAT);
  assert.throws(() => pngTextOutsideImageData(broken), /does not inflate/);
  assert.throws(() => pngTextOutsideImageData(png(chunk("zTXt", Buffer.from("no zero byte")), IDAT)), /no end to its keyword/);
});

test("nothing in the browser suite reads a downloaded file's bytes whole as text", () => {
  /** Every .mjs file under a folder, by its path from the repository's root. */
  const filesUnder = (folder) =>
    readdirSync(join(ROOT, folder), { withFileTypes: true }).flatMap((entry) =>
      entry.isDirectory() ? filesUnder(join(folder, entry.name)) : entry.name.endsWith(".mjs") ? [join(folder, entry.name)] : [],
    );
  const specs = filesUnder(join("tests", "e2e"));
  assert.ok(specs.length > 10, "the walk found the browser specs");
  const walked = [...specs, ...filesUnder(join("scripts", "e2e")), ...filesUnder(join("scripts", "e2e-fixtures"))];
  /** The one file that reads bytes as Latin-1 on purpose: the reader itself, chunk by chunk, never the image data. */
  const READS_BYTES_AS_TEXT = new Set([join("scripts", "e2e", "lib", "pngText.mjs")]);
  /** Bytes read whole as Latin-1 or binary text, from a buffer or straight off the disk: the search this file replaces. */
  const wholeAsText = /\.toString\(\s*["'](?:latin1|binary)["']\s*\)|readFileSync\([^)]*["'](?:latin1|binary)["']/;
  const found = walked.filter((file) => !READS_BYTES_AS_TEXT.has(file) && wholeAsText.test(readFileSync(join(ROOT, file), "utf8")));
  assert.deepEqual(found, [], "a file of the browser suite reads bytes whole as text: a picture goes through pngTextOutsideImageData");
  for (const file of READS_BYTES_AS_TEXT) assert.ok(walked.includes(file), `${file} is still there to be listed`);
  assert.ok(wholeAsText.test('png.toString("latin1")'), "the pattern sees a buffer read whole");
  assert.ok(wholeAsText.test('readFileSync(path, "latin1")'), "the pattern sees a file read whole");
  const survey = readFileSync(join(ROOT, "tests", "e2e", "course-hub-survey-admin.spec.mjs"), "utf8");
  assert.ok(survey.includes("pngTextOutsideImageData(png)"), "the chart's picture is read through the one reader");
});
