import { describe, expect, it } from 'vitest';
import { resolveLocalAuthMode } from './authMode';

describe('resolveLocalAuthMode（认证通道判定，O2）', () => {
  it('服务端渲染（无 window）一律非 localStorage 模式', () => {
    expect(resolveLocalAuthMode('http://localhost:8080', false)).toBe(false);
    expect(resolveLocalAuthMode('', false)).toBe(false);
  });

  it('浏览器 + 绝对 http(s) 地址（本地跨端口开发）→ true', () => {
    expect(resolveLocalAuthMode('http://localhost:8080', true)).toBe(true);
    expect(resolveLocalAuthMode('https://api.example.com', true)).toBe(true);
  });

  it('浏览器 + 空/相对路径（生产同域 /api）→ false', () => {
    expect(resolveLocalAuthMode('', true)).toBe(false);
    expect(resolveLocalAuthMode('/api', true)).toBe(false);
  });

  it('协议头大小写不敏感', () => {
    expect(resolveLocalAuthMode('HTTP://LOCALHOST:8080', true)).toBe(true);
    expect(resolveLocalAuthMode('HtTpS://API.EXAMPLE.COM', true)).toBe(true);
  });

  it('非 http(s) 协议（ftp 等）不进入 localStorage 模式', () => {
    expect(resolveLocalAuthMode('ftp://localhost:8080', true)).toBe(false);
  });
});
