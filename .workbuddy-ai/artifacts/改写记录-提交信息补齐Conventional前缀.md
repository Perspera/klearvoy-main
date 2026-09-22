# 改写记录：本批 20 笔提交信息补齐 Conventional 前缀

**日期**：2026-09-22　**范围**：待推送区间的 `44cd3e6..HEAD`（20 笔）　**性质**：**只改提交信息，不改任何内容**

---

## 一、起因

提交后被告知"不符合历史规范，没有 fix / chore / feat 等修饰规范"。核对历史发现：仓库一直在用
**Conventional Commits + scope**，且前缀后**仍保留**"改前 → 改后"句式，例如：

```
feat(web): 首页转化数据带的文案早已齐备却从未渲染 → 补上 home.statistics 数据带
fix(backend): 请求 Accept 协商失败被兜底改写成 401 → 补 406 handler 并绕开二次协商
chore(memory): 记下"写错误响应体时二次抛出"这条模式，以及两条与成员协作的坑
docs(artifacts): 交付报告只记到"发现文件库越权" → 补本批"修复与收口"的交付报告
```

而前缀风格**从 `d9209e0` 起断掉**（其后 20 笔全部没有前缀），**此前无人发现**。

**根因**：记忆里的提交约定写成"subject 写'改前 → 改后'、**不带**优先级标签/批次号/OP 编号"，
被读成"不要 `fix:` / `feat:` 前缀"。已改正为 `type(scope): 改前 → 改后`，并加一条
"改完随手 `git log --oneline -5` 对一眼近期风格"。

---

## 二、做法

没用 `filter-branch`（它会引入 `.git-rewrite/` 与 `refs/original`，且脚本要走一层 shell）。
改用更可控的路径：

1. 固化改前状态：`git log --format='%H %T'` 与含 `%an/%ae/%aI/%cn/%ce/%cI` 的完整 log 各存一份；
2. 逐笔读 `git cat-file commit <sha>` 的**原始字节**，只替换 `\n\n` 之后的 message 段，
   headers（tree / author / committer / 其余 parent）**原样保留**；
3. 第一行 `parent ` 换成**上一笔改写后的新 sha**，`git hash-object -t commit -w --stdin` 写回；
4. 20 笔全部写完、**先核对再** `git update-ref refs/heads/main <新 HEAD>`。

按 **short sha** 索引，不按中文 subject 匹配（引号全半角、不可见字符都会让匹配失败）。

---

## 三、旧 → 新 sha 对照（旧对象仍在对象库里，`git show <旧 sha>` 暂时仍可解析）

| # | 旧 sha | 新 sha | 前缀 |
|---|---|---|---|
| 1 | `d9209e0` | `25841b2` | `chore(memory):` |
| 2 | `02100d7` | `0082d62` | `refactor(web):` |
| 3 | `c27ea2e` | `cdc4d8a` | `docs:` |
| 4 | `29f593b` | `ec4eca8` | `fix(web):` |
| 5 | `5d62076` | `f27d9fd` | `docs:` |
| 6 | `61981ca` | `6995f6d` | `chore(memory):` |
| 7 | `6a11100` | `7967c82` | `docs:` |
| 8 | `a6e6ec3` | `a35f374` | `fix(web):` |
| 9 | `a990304` | `7b8040c` | `docs:` |
| 10 | `5c99cf6` | `7d2157b` | `feat(i18n):` |
| 11 | `c67146f` | `0d1f23f` | `style(web):` |
| 12 | `406f760` | `dd1ab5c` | `docs:` |
| 13 | `b9e8401` | `5dc6549` | `chore(memory):` |
| 14 | `42c2e4b` | `82c8295` | `docs(artifacts):` |
| 15 | `e6000d8` | `4d90700` | `fix(web):` |
| 16 | `6d103a3` | `5f80ccf` | `fix(web):` |
| 17 | `fb9a412` | `34ace57` | `docs:` |
| 18 | `2db0542` | `d5aabf5` | `test(web):` |
| 19 | `43c96ac` | `603e723` | `docs(artifacts):` |
| 20 | `94dc4a3` | `519a57c` | `chore(memory):` |

其下 3 笔（`ce39ce6` / `d38ca57` / `44cd3e6`）**本来就带前缀，未参与改写、sha 未变**。

**type 分配依据**（主改动落在哪类就归哪类）：生产代码真缺陷 = `fix(web)`（**即使同时加了守卫**，
与历史 `fix(backend): … → 收敛出唯一实现点并追加主键兜底键` 那几笔一致）；纯加/改守卫 = `test(web)`；
散落实现收敛到单一来源 = `refactor(web)`；只改样式配色 = `style(web)`；改文案（含 i18n）= `feat(i18n)`；
改记忆 = `chore(memory)`；改交付报告 = `docs(artifacts)`；改 `docs/`、`CODE_WIKI.md`、跟踪表 = `docs:`。

---

## 四、验证（逐项当场跑）

| 检查 | 结果 |
|---|---|
| 去掉前缀后 message 与旧 message | **20/20 逐字节相同** |
| tree / author / committer | **20/20 逐笔相等**（含时区与时间戳） |
| parent 数量 | 20/20 相等（无合并提交被误改） |
| parent 链 | 首笔指向 `44cd3e6` 完整 sha，其后逐笔串上 |
| tree 哈希序列 | 与改前 `diff` **20/20 一致** |
| `HEAD` 的 tree | **不变**（`b67c37d2…`） |
| 工作区 | `git status` **干净** |
| 待推送 25 笔里无前缀的 | **0 笔** |

---

## 五、连带修正

改写让 **20 个旧 sha 全部失效**，全仓 `grep -rl` 找出 2 个文件硬编码了旧号，已同步：

| 文件 | 处数 |
|---|---|
| `.workbuddy-ai/memory/2026-09-22.md` | 13 |
| `.workbuddy-ai/artifacts/交付报告-两条口径守卫补齐与守卫形态升级.md` | 8 |

改完复查旧 sha **残留为零**。

---

## 六、踩过的坑

- ⚠️ **commit 对象的 `parent` 行必须是完整 40 位 sha**。第一版脚本写的是 7 位短 sha，git 直接拒绝
  （`badParentSha1: invalid 'parent' line format`），而 `--literally` 兜底**会把它写进去**。
  现象是 `git rev-parse <新 sha>^{tree}` 取空 → 断言报"tree 变了"这种**假象**，很容易误判成
  "内容被改了"。已把 `--literally` 写下的那个无效对象（`f5b4909…`）从松散对象库里删除。
- ⚠️ 改写后 **sha 会变**，所以任何硬编码提交号的地方（日志、交付报告、PR 描述、终端记录）都会失效
  ——改写前先 `grep -rl <每个旧 sha>` 找全。
- 旧提交对象仍在对象库里（reflog 保留），所以 `git show <旧 sha>` 暂时仍可解析；`git gc` 之后失效。
