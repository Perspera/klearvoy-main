import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { deflateRawSync } from 'node:zlib';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checksumBytes, checksumFile, checksumJarEntry } from './flyway-checksum.mjs';

const V24 = 'klearvoy-backend/src/main/resources/db/migration/V24__cleanup_indexes_and_foreign_keys.sql';

test('空文件和只有换行的文件都是 0', () => {
  assert.equal(checksumBytes(Buffer.alloc(0)), 0);
  assert.equal(checksumBytes(Buffer.from('\n')), 0);
  assert.equal(checksumBytes(Buffer.from('\r\n')), 0);
});

test('换行符不进入 CRC，CRLF 与 LF 同值', () => {
  const lf = checksumBytes(Buffer.from('a\nb\n'));
  const crlf = checksumBytes(Buffer.from('a\r\nb\r\n'));
  const bare = checksumBytes(Buffer.from('ab'));
  assert.equal(lf, crlf);
  assert.equal(lf, bare);
  // 空行被丢掉，不改变 checksum。内容不同才会变。
  assert.equal(checksumBytes(Buffer.from('a\n\nb')), bare);
  assert.notEqual(checksumBytes(Buffer.from('a b\n')), bare);
});

test('第一行 BOM 被去掉', () => {
  assert.equal(checksumBytes(Buffer.from('\uFEFFselect 1\n')), checksumBytes(Buffer.from('select 1\n')));
});

test('#167 之后的 V24 是有符号 checksum -1082971391', () => {
  assert.equal(checksumFile(V24), -1082971391);
});

test('改写前的 V24 是现网 history 记下的 620691257', () => {
  const blob = execFileSync('git', [
    'show',
    '93625e4b019f3a3041ee4e47a26329135d9282af:klearvoy-backend/src/main/resources/db/migration/V24__cleanup_indexes_and_foreign_keys.sql',
  ]);
  assert.equal(checksumBytes(blob), 620691257);
});

function storedJar(name, method, body) {
  const nameBuf = Buffer.from(name);
  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(method, 8);
  local.writeUInt16LE(nameBuf.length, 26);
  const central = Buffer.alloc(46);
  central.writeUInt32LE(0x02014b50, 0);
  central.writeUInt16LE(method, 10);
  central.writeUInt32LE(body.length, 20);
  central.writeUInt16LE(nameBuf.length, 28);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(1, 8);
  eocd.writeUInt16LE(1, 10);
  const cdStart = local.length + nameBuf.length + body.length;
  eocd.writeUInt32LE(central.length + nameBuf.length, 12);
  eocd.writeUInt32LE(cdStart, 16);
  return Buffer.concat([local, nameBuf, body, central, nameBuf, eocd]);
}

test('--jar 读的是包内那份脚本，存储和 deflate 都一样', () => {
  const payload = readFileSync(V24);
  const name = 'BOOT-INF/classes/db/migration/V24__cleanup_indexes_and_foreign_keys.sql';
  for (const [method, body, path] of [
    [0, payload, '/tmp/klearvoy-v24-checksum-stored.jar'],
    [8, deflateRawSync(payload), '/tmp/klearvoy-v24-checksum-deflate.jar'],
  ]) {
    writeFileSync(path, storedJar(name, method, body));
    assert.equal(checksumJarEntry(path, '24'), -1082971391);
  }
});
