/**
 * WHAT A PNG CAN SAY IN WORDS, for a spec that has to prove a downloaded
 * picture names nobody.
 *
 * A PNG is a signature and a list of chunks. The picture itself is in the
 * IDAT chunks (and fdAT, in an animated one): compressed pixel data, which
 * carries no text. A name drawn in the picture is not in those bytes as
 * letters, so reading them as text can prove nothing, and a short name can
 * turn up in them by chance (any three bytes in a row spell a three-letter
 * name about once in sixteen million places). So a spec never searches the
 * whole file: it searches what this returns.
 *
 * `pngTextOutsideImageData` returns, as one string, every byte of the file
 * that is not compressed pixel data: each chunk's type and its data, for
 * every chunk but IDAT and fdAT. That is where a file can carry words: its
 * text chunks (tEXt, zTXt, iTXt), its EXIF, a profile's name, a chunk of a
 * kind nobody has heard of. A compressed text chunk's words are returned
 * inflated as well as raw, so a name inside one is found.
 *
 * It refuses, by throwing, anything it cannot read whole: a file that is not
 * a PNG, a chunk that runs past the end of the file, a file with no IEND, a
 * file with no image data, and a compressed text chunk that does not
 * inflate. A picture that cannot be read is never read as naming nobody.
 */
import { inflateSync } from "node:zlib";

const SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

/** The chunks that hold compressed pixel data and nothing else. */
const IMAGE_DATA = new Set(["IDAT", "fdAT"]);

/** The place of the first zero byte at or after `from`, or a refusal naming the chunk. */
function zeroFrom(data, from, type) {
  const at = data.indexOf(0, from);
  if (at === -1) throw new Error(`a ${type} chunk has no end to its keyword`);
  return at;
}

/** A compressed text chunk's words, inflated, as Latin-1 and as UTF-8 (a name in ASCII reads the same in both). */
function inflated(bytes, type) {
  let out;
  try {
    out = inflateSync(bytes);
  } catch (error) {
    throw new Error(`a ${type} chunk's compressed text does not inflate: ${error.message}`);
  }
  return `${out.toString("latin1")}\n${out.toString("utf8")}`;
}

/** What a compressed text chunk says once inflated, or "" for a chunk that is not one. */
function inflatedTextOf(type, data) {
  if (type === "zTXt") {
    // keyword, a zero, the compression method (one byte), then the compressed text.
    const end = zeroFrom(data, 0, type);
    return inflated(data.subarray(end + 2), type);
  }
  if (type === "iTXt") {
    // keyword, a zero, a compression flag, a compression method, a language tag, a zero,
    // a translated keyword, a zero, then the text (compressed when the flag is 1).
    const keywordEnd = zeroFrom(data, 0, type);
    const compressed = data[keywordEnd + 1] === 1;
    const languageEnd = zeroFrom(data, keywordEnd + 3, type);
    const translatedEnd = zeroFrom(data, languageEnd + 1, type);
    const text = data.subarray(translatedEnd + 1);
    return compressed ? inflated(text, type) : text.toString("utf8");
  }
  return "";
}

/**
 * Every byte of a PNG outside its compressed pixel data, as text, with the
 * words of its compressed text chunks inflated beside them.
 *
 * @param {Buffer} bytes the whole file
 * @returns {string}
 */
export function pngTextOutsideImageData(bytes) {
  if (!Buffer.isBuffer(bytes)) throw new Error("the picture's bytes are not a buffer");
  if (bytes.length < SIGNATURE.length || SIGNATURE.some((byte, index) => bytes[index] !== byte)) {
    throw new Error("the picture is not a PNG");
  }
  const parts = [];
  let at = SIGNATURE.length;
  let imageData = 0;
  let ended = false;
  while (at < bytes.length) {
    if (at + 12 > bytes.length) throw new Error("a chunk of the picture runs past the end of the file");
    const length = bytes.readUInt32BE(at);
    const type = bytes.subarray(at + 4, at + 8).toString("latin1");
    const dataStart = at + 8;
    const dataEnd = dataStart + length;
    // The four bytes after the data are the chunk's checksum.
    if (dataEnd + 4 > bytes.length) throw new Error(`a ${type} chunk of the picture runs past the end of the file`);
    const data = bytes.subarray(dataStart, dataEnd);
    if (IMAGE_DATA.has(type)) {
      imageData += 1;
    } else {
      parts.push(type, data.toString("latin1"));
      const words = inflatedTextOf(type, data);
      if (words) parts.push(words);
    }
    at = dataEnd + 4;
    if (type === "IEND") {
      ended = true;
      break;
    }
  }
  if (!ended) throw new Error("the picture has no end chunk");
  if (imageData === 0) throw new Error("the picture has no image data");
  // Anything after the end chunk is not part of the picture, and is where somebody could append words.
  if (at < bytes.length) parts.push("after the end", bytes.subarray(at).toString("latin1"));
  return parts.join("\n");
}
