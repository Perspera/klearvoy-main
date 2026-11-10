#!/usr/bin/env node
/**
 * 计算 Flyway 12.4（Spring Boot 4.1.1 / 4.1.2 的 flyway-core）写入
 * flyway_schema_history.checksum 的有符号 32 位整数。
 *
 * 与 org.flywaydb.core.internal.resolver.ChecksumCalculator 一致：
 *   - 按 BufferedReader.readLine 切行（只认 \\n、\\r、\\r\\n），丢掉行尾，不另加空行；
 *   - 只去掉第一行开头的 U+FEFF；
 *   - 把各行 UTF-8 字节顺序拼起来做 CRC32；
 *   - 存成 Java int（有符号）。无符号值和有符号值不是同一个数。
 *
 * 用法：
 *   node scripts/flyway-checksum.mjs <sql 文件>
 *   node scripts/flyway-checksum.mjs --jar <后端 jar> [--version 24]
 *
 * 标准输出只有那个整数，方便放进 UPDATE。找不到文件或 jar 里没有对应脚本时退出码 1。
 */
import { readFileSync } from 'node:fs';
import { inflateRawSync } from 'node:zlib';
import { pathToFileURL } from 'node:url';

export function checksumBytes(data) {
  const text = Buffer.isBuffer(data) ? data.toString('utf8') : String(data);
  const lines = splitLines(text);
  if (lines.length > 0 && lines[0].charCodeAt(0) === 0xfeff) {
    lines[0] = lines[0].slice(1);
  }
  return toSigned(crc32(Buffer.from(lines.join(''), 'utf8')));
}

export function checksumFile(path) {
  return checksumBytes(readFileSync(path));
}

export function checksumJarEntry(jarPath, version = '24') {
  const entry = findMigration(readFileSync(jarPath), version);
  return checksumBytes(entry);
}

function splitLines(text) {
  const lines = [];
  let start = 0;
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i);
    if (ch !== 10 && ch !== 13) continue;
    lines.push(text.slice(start, i));
    if (ch === 13 && text.charCodeAt(i + 1) === 10) i += 1;
    start = i + 1;
  }
  if (start < text.length) lines.push(text.slice(start));
  return lines;
}

function crc32(buf) {
  let c = -1;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
    }
  }
  return (~c) >>> 0;
}

function toSigned(unsigned) {
  return unsigned > 0x7fffffff ? unsigned - 0x100000000 : unsigned;
}

function findMigration(buf, version) {
  const want = `V${version}__`;
  const eocd = findEocd(buf);
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  const matches = [];
  for (let n = 0; n < count; n++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) {
      throw new Error('jar 的中央目录损坏');
    }
    const method = buf.readUInt16LE(p + 10);
    const compSize = buf.readUInt32LE(p + 20);
    const nameLen = buf.readUInt16LE(p + 28);
    const extraLen = buf.readUInt16LE(p + 30);
    const commentLen = buf.readUInt16LE(p + 32);
    const localOff = buf.readUInt32LE(p + 42);
    const name = buf.subarray(p + 46, p + 46 + nameLen).toString('utf8');
    const base = name.split('/').pop();
    if (base.startsWith(want) && base.endsWith('.sql')) {
      matches.push(readLocal(buf, localOff, method, compSize, name));
    }
    p += 46 + nameLen + extraLen + commentLen;
  }
  if (matches.length !== 1) {
    throw new Error(`jar 里 V${version} 迁移脚本有 ${matches.length} 份，期望 1 份`);
  }
  return matches[0];
}

function findEocd(buf) {
  const min = Math.max(0, buf.length - 22 - 0xffff);
  for (let i = buf.length - 22; i >= min; i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) return i;
  }
  throw new Error('不是 zip/jar，或是本脚本不读的 ZIP64');
}

function readLocal(buf, localOff, method, compSize, name) {
  if (buf.readUInt32LE(localOff) !== 0x04034b50) {
    throw new Error(`本地文件头损坏：${name}`);
  }
  const nameLen = buf.readUInt16LE(localOff + 26);
  const extraLen = buf.readUInt16LE(localOff + 28);
  const start = localOff + 30 + nameLen + extraLen;
  const comp = buf.subarray(start, start + compSize);
  if (method === 0) return comp;
  if (method === 8) return inflateRawSync(comp);
  throw new Error(`${name} 的压缩方式 ${method} 不支持`);
}

function main() {
  const args = process.argv.slice(2);
  try {
    if (args[0] === '--jar') {
      const jar = args[1];
      let version = '24';
      for (let i = 2; i < args.length; i++) {
        if (args[i] === '--version') version = args[++i];
      }
      if (!jar || !version) throw new Error('用法：--jar <jar> [--version 24]');
      process.stdout.write(`${checksumJarEntry(jar, version)}\n`);
      return;
    }
    if (args.length !== 1 || args[0].startsWith('-')) {
      throw new Error('用法：node scripts/flyway-checksum.mjs <sql 文件> | --jar <jar> [--version 24]');
    }
    process.stdout.write(`${checksumFile(args[0])}\n`);
  } catch (err) {
    process.stderr.write(`${err.message}\n`);
    process.exitCode = 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
