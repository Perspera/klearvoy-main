import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { PROJECT_ROOT, stripComments } from './sourceScan';
import { parseCompanyCodeParam, parseProductId } from './product-route';

describe('产品详情路径：数字 id 与 companyCode', () => {
  it('非零十进制整数是主键，0 与带格式的数字不是', () => {
    expect(parseProductId('229')).toBe(229);
    expect(parseProductId('0')).toBeNull();
    expect(parseProductId('1.5')).toBeNull();
    expect(parseProductId('1e3')).toBeNull();
    expect(parseProductId(' 1 ')).toBeNull();
    expect(parseProductId('0x10')).toBeNull();
    expect(parseProductId('FI.0166')).toBeNull();
  });

  it('人类 SKU 原样返回，纯数字与非法路径段不拿去当编码', () => {
    expect(parseCompanyCodeParam('FI.0166')).toBe('FI.0166');
    expect(parseCompanyCodeParam('KV-001')).toBe('KV-001');
    expect(parseCompanyCodeParam('229')).toBeNull();
    expect(parseCompanyCodeParam('..')).toBeNull();
    expect(parseCompanyCodeParam('a/b')).toBeNull();
    expect(parseCompanyCodeParam(' has space ')).toBeNull();
    expect(parseCompanyCodeParam('')).toBeNull();
    expect(parseCompanyCodeParam('C'.repeat(51))).toBeNull();
  });

  it('详情页用编码接口解析非数字路径，数字 id 仍走主键', () => {
    const source = stripComments(readFileSync(join(PROJECT_ROOT, 'app/products/[id]/page.tsx'), 'utf8'));
    expect(source).toContain('parseProductId');
    expect(source).toContain('parseCompanyCodeParam');
    expect(source).toContain('/api/products/code/');
    expect(source).toContain('notFound()');
  });
});
