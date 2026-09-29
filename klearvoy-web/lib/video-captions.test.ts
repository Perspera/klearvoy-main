import { describe, expect, it, beforeAll } from 'vitest';
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { PROJECT_ROOT } from './sourceScan';

/**
 * 工厂视频字幕守卫（OP-62）。
 *
 * **守的是什么**：`.vtt` 字幕的**存在性、形态、覆盖率、与源的一致性**，以及 `<track>` 真的接上了。
 *
 * **为什么值得一个测试**：`.vtt` 出错**不会报错**。缺 `WEBVTT` 头、时间戳用逗号而非点、
 * 文件不以空行结尾、`<track>` 的 `src` 拼错——浏览器一律**静默不显示字幕**（页面不崩、
 * 控制台可能只有一条不显眼的提示）。这正是本仓反复强调的 silent 失败。纯人工回归
 * 又要开播放器、点 CC、逐语言核对，实际上没人会做。
 *
 * **为什么"与源一致"要进测试**：字幕是 `captions-source.mjs` 生成的产物。有人手改 `.vtt`
 * 或加了句子忘了重新生成时，页面会少显示一句字幕——没有守卫就只能等用户发现。
 * 本测试调 `gen-captions.mjs --check` 做**逐字节比对**。
 *
 * **为什么断 `<track>` 的存在**：字幕文件齐全但组件里没挂 `<track>` 是最容易发生的
 * "半成品"状态（资产做了、接线忘了）。这里直接扫 `app/HomeClient.tsx` 源码断言。
 * ⚠️ 扫描前**先剥注释**——该文件里正好大段注释在讲这套机制，不剥会假绿/假红。
 *
 * **为什么要断覆盖率**（2026-09-28 造测试数据时实测踩到）：`factory-overview.mp4` 真实时长
 * **82.6s**，而当时那版字幕只铺到 **42.9s** —— **48% 的视频没有字幕**，且完全静默
 * （页面照常播、进度条照常走、`readyState` 照常 `LOADED`）。反方向同理：字幕比视频长，
 * 末尾几句**永远不会显示**。这里双向钉住 90% ~ 105%。
 *
 * **覆盖不到的**（别以为这里绿了就万事大吉）：
 *   - 字幕**文本内容对不对 / 时间轴与实际音轨是否对齐**（当前是本地造的测试数据，见下）；
 *   - 浏览器里 CC 按钮实际能不能点开（需真实浏览器 + 真实媒体解码，本测试不做；
 *     媒体元素行为由 `npm run smoke` 之外的专项验证覆盖）；
 *   - `.vtt` 的响应 `Content-Type`（2026-09-28 已实测 Next 直出为
 *     `text/vtt; charset=UTF-8` **正确**；真实 HTTP 断言属运行时属性，不进单测）。
 *
 * 同族守卫：`lib/manifest-icons.test.ts`（图标资产）、`lib/image-optimization.test.ts`（图片开关）。
 */

const WEB_ROOT = PROJECT_ROOT;
const CAPTION_DIR = join(WEB_ROOT, 'public', 'assets', 'videos', 'captions');
const HOME_SOURCE = join(WEB_ROOT, 'app', 'HomeClient.tsx');
const GEN_SCRIPT = join(WEB_ROOT, 'scripts', 'gen-captions.mjs');

/** 与 captions-source.mjs 的 CAPTION_LANGS 对齐：有意只做 zh + en（原因见源文件注释）。 */
const EXPECTED_LANGS = ['zh', 'en'];
/** 三个视频 id（与 HomeClient 的 videoList[].captions 对齐）。 */
const EXPECTED_VIDEOS = ['factory-overview', 'factory-production-line', 'factory-showcase'];

/**
 * 三个视频的**真实时长（秒）**，与 `scripts/gen-captions.mjs` 的 `VIDEO_DURATION_S` 同源。
 *
 * ⚠️ 两处必须一致 —— 生成脚本用判"覆盖够不够"，本守卫用判"生成脚本的那张表没被改烂"。
 * 之所以两边都写：生成脚本要能在**不依赖测试**的情况下独立跑（CI 里 `--check` 是独立一步），
 * 而测试要能在**不执行生成脚本**的前提下验证（沙箱 spawnSync EBUSY）。
 * 下面有一条用例专门断言两处**逐字相同**，防止它们各自漂移。
 */
const VIDEO_DURATION_S: Record<string, number> = {
  'factory-overview': 82.6,
  'factory-production-line': 22.1,
  'factory-showcase': 54.7,
};
/** 覆盖率允许区间（与生成脚本同口径）。 */
const COVERAGE_MIN = 0.9;
const COVERAGE_MAX = 1.05;

/** 把扫描结果与期望对比，失败时把差异打清楚（而不是只报"不相等"）。 */
function diff(actual: string[], expected: string[]): { missing: string[]; extra: string[] } {
  const a = new Set(actual);
  const e = new Set(expected);
  return {
    missing: expected.filter((x) => !a.has(x)),
    extra: actual.filter((x) => !e.has(x)),
  };
}

/**
 * 从 `src` 里抽出 `anchor`（如 `key={`）之后**花括号配平**的那段内容。
 *
 * 为什么不用正则：JSX 属性值里常嵌模板串（`` `${a}-${b}` ``），内层自带 `}`。
 * 正则的字符类写不出"配平"这个语义 —— `[^}]*` 会在内层第一个 `}` 停（假红），
 * `[\s\S]*?` 也会（只是停在更早的位置、拿到半截字符串，报出更难懂的错）。
 * 手工计数是这里唯一正确且好读的做法。
 */
function extractBalancedBraces(src: string, anchor: string): string | null {
  const at = src.indexOf(anchor);
  if (at < 0) return null;
  let depth = 0;
  for (let i = at + anchor.length - 1; i < src.length; i++) {
    const ch = src[i];
    if (ch === '{') depth++;
    else if (ch === '}') {
      depth--;
      if (depth === 0) return src.slice(at + anchor.length, i);
    }
  }
  return null;
}

describe('工厂视频字幕（OP-62）', () => {
  describe('字幕产物：存在 + 形态合法', () => {
    it('每个视频 × 每个语言的 .vtt 都存在，且没有多余文件', () => {
      expect(existsSync(CAPTION_DIR), `字幕目录不存在：${CAPTION_DIR}`).toBe(true);
      const expected = EXPECTED_VIDEOS.flatMap((v) => EXPECTED_LANGS.map((l) => `${v}.${l}.vtt`));
      // ⚠️ 用 node:fs 而不是 `execFileSync('node', …)`：本仓沙箱里 Node 的 spawnSync
      //    对任何子进程一律 `EBUSY`（见 MEMORY-DETAIL §守卫设计 第 12 条）。
      //    同类守卫一律走内建模块，别调子进程。
      const actual = readdirSync(CAPTION_DIR).filter((f) => f.endsWith('.vtt'));

      const { missing, extra } = diff(actual, expected);
      expect(missing, `缺少字幕文件：${missing.join(', ')}`).toEqual([]);
      expect(extra, `多出未登记的字幕文件：${extra.join(', ')}（改了语言/视频清单要同步本测试）`).toEqual([]);
    });

    it.each(EXPECTED_VIDEOS.flatMap((v) => EXPECTED_LANGS.map((l) => [`${v}.${l}.vtt`] as const)))(
      '%s 的 VTT 形态合法（头 / 时间码 / 结尾空行 / 序号递增）',
      (file) => {
        const abs = join(CAPTION_DIR, file);
        const raw = readFileSync(abs, 'utf8');

        // 1) 必须以 WEBVTT 开头（规范要求第一行是 WEBVTT，可有 BOM）
        expect(raw.replace(/^\uFEFF/, '').startsWith('WEBVTT'), `${file} 未以 WEBVTT 开头`).toBe(true);
        // 2) 不得含逗号时间码（VTT 用点号；逗号是 SRT 写法，浏览器会整条忽略）
        expect(/-->/.test(raw), `${file} 没有任何时间行`).toBe(true);
        expect(/\d,\d{3}\s*-->/.test(raw), `${file} 使用了 SRT 的逗号时间码（需 . 分隔毫秒）`).toBe(false);
        // 3) 必须以换行结尾、且末尾是空行（规范：文件以空行结束）
        expect(raw.endsWith('\n'), `${file} 未以换行结尾`).toBe(true);
        expect(raw.endsWith('\n\n'), `${file} 末尾不是空行（规范要求以空行结束）`).toBe(true);

        // 4) 解析出所有 cue，检查序号连续、时间戳递增且不重叠
        const blocks = raw.split(/\n\n+/).slice(1).filter((b) => b.trim() !== '');
        expect(blocks.length, `${file} 没有解析到任何 cue`).toBeGreaterThan(0);
        let prevEndMs = -1;
        blocks.forEach((block, i) => {
          const lines = block.split('\n');
          // 第一行是序号（本仓生成的产物带序号）
          expect(/^\d+$/.test(lines[0]), `${file} 第 ${i + 1} 个 cue 首行不是序号：${lines[0]}`).toBe(true);
          expect(Number(lines[0]), `${file} 序号不连续`).toBe(i + 1);
          const m = /^(\d{2}):(\d{2}):(\d{2})\.(\d{3}) --> (\d{2}):(\d{2}):(\d{2})\.(\d{3})$/.exec(lines[1] ?? '');
          expect(m, `${file} 第 ${i + 1} 个 cue 时间行不合法：${lines[1]}`).not.toBeNull();
          const ms = (h: string, mm: string, s: string, mss: string) =>
            Number(h) * 3_600_000 + Number(mm) * 60_000 + Number(s) * 1000 + Number(mss);
          const start = ms(m![1], m![2], m![3], m![4]);
          const end = ms(m![5], m![6], m![7], m![8]);
          expect(end, `${file} 第 ${i + 1} 个 cue 的 end 未大于 start`).toBeGreaterThan(start);
          expect(start, `${file} 第 ${i + 1} 个 cue 与上一条重叠`).toBeGreaterThanOrEqual(prevEndMs);
          prevEndMs = end;
          // 5) 文本非空
          expect(lines.slice(2).join('\n').trim(), `${file} 第 ${i + 1} 个 cue 文本为空`).not.toBe('');
        });
      }
    );
  });

  describe('产物与源一致（防空转：源被改而忘记重新生成）', () => {
    it('产物逐字节等于由 captions-source.mjs 现场渲染的结果', async () => {
      // ⚠️ 不用 `execFileSync('node', [gen-captions, '--check'])`：本仓沙箱里 Node 的
      //    spawnSync 一律 EBUSY（MEMORY-DETAIL §守卫设计 第 12 条），子进程路径**在开发机上
      //    根本跑不起来** —— 那样的守卫只有 CI 会红，本地从没验过，是不可信的守卫。
      //    改为进程内直接 import 源模块 + 复现渲染，两端都不依赖外部进程。
      //    （真正的端到端仍由 CI 跑 `node scripts/gen-captions.mjs --check` 覆盖；
      //      两边断言的是同一件事：产物 == 源。）
      expect(existsSync(GEN_SCRIPT), `生成脚本不存在：${GEN_SCRIPT}`).toBe(true);

      const src = (await import('../scripts/captions-source.mjs')) as {
        TIMELINE: Record<string, { start: number; end: number }[]>;
        SCRIPT: Record<string, Record<string, string[]>>;
        CAPTION_LANGS: string[];
      };

      const timecode = (sec: number) => {
        const total = Math.round(sec * 1000);
        const h = Math.floor(total / 3_600_000);
        const m = Math.floor((total % 3_600_000) / 60_000);
        const s = Math.floor((total % 60_000) / 1000);
        const ms = total % 1000;
        const p = (n: number, w = 2) => String(n).padStart(w, '0');
        return `${p(h)}:${p(m)}:${p(s)}.${p(ms, 3)}`;
      };
      const render = (vid: string, lang: string) => {
        const cues = src.TIMELINE[vid];
        const lines = src.SCRIPT[vid][lang];
        const parts = ['WEBVTT', ''];
        cues.forEach((c, i) => {
          parts.push(String(i + 1), `${timecode(c.start)} --> ${timecode(c.end)}`, lines[i], '');
        });
        parts.push(''); // 末尾空行（见 gen-captions.mjs 的注释）
        return parts.join('\n');
      };

      let checked = 0;
      for (const [vid, cues] of Object.entries(src.TIMELINE)) {
        for (const lang of src.CAPTION_LANGS) {
          const lines = src.SCRIPT[vid][lang];
          // 句数与时间轴严格相等（漏译/多译）——这条在生成脚本里是硬校验，这里前置断一次，
          // 免得下面 lines[i] 取到 undefined 后报出难懂的错
          expect(lines.length, `${vid}.${lang} 句数与时间轴条数不等`).toBe(cues.length);
          const onDisk = readFileSync(join(CAPTION_DIR, `${vid}.${lang}.vtt`), 'utf8');
          expect(onDisk, `${vid}.${lang}.vtt 与 captions-source.mjs 不一致 —— 跑 npm run gen:captions`).toBe(
            render(vid, lang)
          );
          checked++;
        }
      }
      // 防空转下限：扫到的组数太少说明源结构变了，不是"全部一致"
      expect(checked, '只核对到 0 个文件，源结构可能被破坏').toBeGreaterThanOrEqual(
        EXPECTED_VIDEOS.length * EXPECTED_LANGS.length
      );
    });
  });

  describe('覆盖率达到视频时长（防空转：字幕比视频短一截 / 长出一截）', () => {
    it('生成脚本里的 VIDEO_DURATION_S 与守卫登记表逐字相同（防两处漂移）', () => {
      // 这张表是"覆盖率判据的前提"。它要是被改了而守卫不知道，判的就是过期前提
      // —— 比没有守卫更危险（会把人引向错误结论）。所以这里断"两处相同"。
      const genSrc = readFileSync(GEN_SCRIPT, 'utf8');
      for (const [vid, dur] of Object.entries(VIDEO_DURATION_S)) {
        const re = new RegExp(`'${vid}'\\s*:\\s*([0-9.]+)`);
        const m = re.exec(genSrc);
        expect(m, `gen-captions.mjs 里找不到 ${vid} 的时长登记`).not.toBeNull();
        expect(Number(m![1]), `${vid} 的时长在生成脚本(${m![1]}) 与守卫(${dur}) 不一致`).toBe(dur);
      }
    });

    it.each(EXPECTED_VIDEOS)('%s 的字幕覆盖 90% ~ 105%', async (vid) => {
      const src = (await import('../scripts/captions-source.mjs')) as {
        TIMELINE: Record<string, { start: number; end: number }[]>;
      };
      const cues = src.TIMELINE[vid];
      expect(cues, `captions-source.mjs 里缺 ${vid} 的时间轴`).toBeTruthy();
      expect(cues.length, `${vid} 的时间轴是空的`).toBeGreaterThan(0);

      const dur = VIDEO_DURATION_S[vid];
      const covered = cues[cues.length - 1].end;
      const ratio = covered / dur;

      // 下界：覆盖太少 = 视频后半段没有字幕，且**静默**（页面照常播）
      expect(
        ratio,
        `${vid} 字幕只覆盖到 ${covered}s / 视频 ${dur}s = ${(ratio * 100).toFixed(0)}%` +
          `（下限 ${COVERAGE_MIN * 100}%）—— 后半段没有字幕，且这是静默的`
      ).toBeGreaterThanOrEqual(COVERAGE_MIN);
      // 上界：覆盖超过视频 = 末尾几句永远不会显示
      expect(
        ratio,
        `${vid} 字幕覆盖到 ${covered}s / 视频 ${dur}s = ${(ratio * 100).toFixed(0)}%` +
          `（上限 ${COVERAGE_MAX * 100}%）—— 末尾几句在视频结束后永远不会显示`
      ).toBeLessThanOrEqual(COVERAGE_MAX);
    });
  });

  describe('行尾契约：.vtt 必须钉成 LF（否则新 clone 上守卫必红）', () => {
    /**
     * 2026-09-29 提交 `8c5a807` 后由 `git commit` 的 "LF will be replaced by CRLF" 提示发现：
     * 本仓 `core.autocrlf=true`，新检出会把 `.vtt` 转成 CRLF ⇒ 文件末尾变成 `\r\n\r\n`，
     * 上面那条 `endsWith('\n\n')` 断言**为假** ⇒ 守卫在**新 clone 上直接变红**，
     * 只有"写下这个文件的机器"是绿的。
     *
     * 这正是 `.gitattributes` 开头那段注释说的"守卫只在作者机器上成立"的绿比没有守卫更糟 ——
     * 而它在 `contract/openapi.json` / `lib/api-types.ts` 上**已经踩过一次**。
     *
     * ⚠️ 为什么这条守卫必要：**本机永远发现不了**。工作区是 LF、测试是绿的，
     * 只有"换台机器 clone 下来"才暴露。所以必须**静态断言 `.gitattributes` 里有这条规则**。
     *
     * 实测（`git checkout-index -a --prefix=…` 走一遍 smudge 转换）：
     *   - 有规则 → 末尾 `\n \n`
     *   - 无规则 → 末尾 `\r \n \r \n`（守卫必红）
     */
    it('.gitattributes 把 captions 目录钉成 text eol=lf', () => {
      const repoRoot = join(WEB_ROOT, '..');
      const gaPath = join(repoRoot, '.gitattributes');
      expect(existsSync(gaPath), `.gitattributes 不存在：${gaPath}`).toBe(true);

      const ga = readFileSync(gaPath, 'utf8');
      // 只要有一条覆盖 captions 的 `text eol=lf` 即可（目录通配或逐文件都算）
      const coversCaptions = ga
        .split('\n')
        .filter((l) => !l.trim().startsWith('#') && l.includes('captions'))
        .some((l) => /text\s+eol=lf/.test(l));

      expect(
        coversCaptions,
        '.gitattributes 里缺「captions 目录 text eol=lf」这条规则 —— ' +
          'core.autocrlf=true 的机器新 clone 后 .vtt 会变成 CRLF，本文件的 `endsWith(\'\\n\\n\')` ' +
          '断言会直接变红（而本机永远是绿的，发现不了）。' +
          ' 补一行：klearvoy-web/public/assets/videos/captions/** text eol=lf'
      ).toBe(true);
    });
  });

  describe('组件接线：<track> 真的挂上了', () => {
    /** 剥掉块注释与整行 //（本文件注释里大段在讲这套机制，不剥会误判）。 */
    const stripComments = (s: string) =>
      s
        .replace(/\{\/\*[\s\S]*?\*\/\}/g, (c) => '\n'.repeat((c.match(/\n/g) ?? []).length))
        .replace(/\/\*[\s\S]*?\*\//g, (c) => '\n'.repeat((c.match(/\n/g) ?? []).length))
        .replace(/^[ \t]*\/\/.*$/gm, '');

    let src = '';
    beforeAll(() => {
      src = stripComments(readFileSync(HOME_SOURCE, 'utf8'));
    });

    it('HomeClient 渲染了 <track kind="captions">', () => {
      // ⚠️ 不能写成 `/<track\b/`：`\b` 在 `-` 前也算词边界，`<track-disabled />` 同样命中。
      //    变异验红时实测过这条 —— 摘掉真 track、换成同名伪元素，旧断言照样绿（**漏报**）。
      //    必须是"标签名后紧跟空白或 `/`"才算真的开标签。
      expect(src, 'HomeClient.tsx 里找不到 <track（字幕资产做了但没接线）').toMatch(/<track[\s/>]/);
      expect(src, '<track 未声明 kind="captions"').toMatch(/kind="captions"/);
    });

    it('<track 的 key 同时含视频与 src（切换时必须重建节点）', () => {
      // React 不会因属性变化重新加载字幕 -> key 必须随 activeVideo 与字幕源变化。
      // ⚠️ 抽取 key 表达式必须**按花括号配平**，正则做不到：key 是模板串
      //    `${activeVideo}-${cs}`，内层还有一对 `}`；`[^}]*` 与 `[\s\S]*?` 都会在
      //    内层的第一个 `}` 处截断（前者假红、后者拿到 `\`${activeVideo`）。
      const keyExpr = extractBalancedBraces(src, 'key={');
      expect(keyExpr, 'HomeClient.tsx 里找不到 <track 的 key 表达式').not.toBeNull();
      expect(keyExpr!, '<track 的 key 未包含 activeVideo（切视频不会换字幕）').toContain('activeVideo');
      expect(keyExpr!, '<track 的 key 未包含字幕源（切语言不会换字幕）').toContain('cs');
    });

    it('videoList 的每条都登记了 captions 前缀，且与产物目录对得上', () => {
      const prefixes = [...src.matchAll(/captions:\s*'([^']+)'/g)].map((m) => m[1]);
      const { missing, extra } = diff(prefixes, EXPECTED_VIDEOS);
      expect(missing, `videoList 里缺 captions 登记：${missing.join(', ')}`).toEqual([]);
      expect(extra, `videoList 里多出未登记字幕的条目：${extra.join(', ')}`).toEqual([]);
    });

    it('字幕语言白名单与产物一致（不多不少）', () => {
      const m = /CAPTION_LANGS\s*=\s*\[([^\]]*)\]/.exec(src);
      expect(m, 'HomeClient.tsx 里找不到 CAPTION_LANGS 常量').not.toBeNull();
      const langs = [...m![1].matchAll(/'([a-z-]+)'/g)].map((x) => x[1]);
      const { missing, extra } = diff(langs, EXPECTED_LANGS);
      expect(missing, `CAPTION_LANGS 缺语言：${missing.join(', ')}`).toEqual([]);
      expect(extra, `CAPTION_LANGS 多出未生成产物的语言：${extra.join(', ')}（会 404 后静默无字幕）`).toEqual([]);
    });

    it('srcLang 直接取自语言码，不得从 .vtt 路径反推', () => {
      // 2026-09-28 真实浏览器探针实测到的静默缺陷：原写法
      //   srcLang={cs.slice(cs.lastIndexOf('.') + 1, -4)}
      // 里 `lastIndexOf('.')` 命中的是扩展名 `.vtt` 的那个点 -> 切片结果恒为空串。
      // 浏览器不报错，但 CC 菜单里那一轨没有语言标识（a11y / 多语言用户都受影响）。
      // 这里钉住"必须有 captionLang 且 srcLang 绑到它"。
      expect(src, 'HomeClient.tsx 里找不到 captionLang()').toMatch(/function\s+captionLang\s*\(/);
      expect(src, 'srcLang 未绑定到 captionLang 的结果').toMatch(/srcLang=\{lang\}/);
      // 负向：不允许再出现"从 src 切扩展名反推语言"的写法
      expect(src, 'srcLang 又变回了从路径反推（会得到空串）').not.toMatch(/srcLang=\{[^}]*lastIndexOf/);
    });
  });
});
