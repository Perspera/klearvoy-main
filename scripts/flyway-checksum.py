#!/usr/bin/env python3
"""Flyway 迁移文件 checksum 计算 / 比对（零依赖）。

## 这是干什么的

Flyway 在 `flyway_schema_history.checksum` 里记下每个迁移文件的**内容指纹**。默认
`validate-on-migrate=true`：启动时会拿磁盘上的文件重算一次，与表里的值比对，不一致就
`Migration checksum mismatch for migration version N` **拒绝启动**。

于是有一个陷阱：**改动一个「已经被应用过」的迁移文件，会让那个库启动即失败**。
本项目 `V8~V11`（多语言数据搬迁）为了修幂等性被改过，所以**凡是已经跑过 V8~V11 的库**
都需要把表里的 checksum 更新成新文件的值。

## 只适用于"已经跑过 V8~V11"的库

- **生产库**：V8~V11 **从未执行过**（本项上线时才第一次跑）→ **不需要**跑本脚本。
- **本机 dev 库 / 任何已应用过 V8~V11 的库**：编辑完迁移文件后、重启后端**之前**跑一次。
- 不确定某库有没有跑过？先查：
  `SELECT version, success FROM flyway_schema_history WHERE version IN ('8','9','10','11');`
  —— 查到 success=1 的行才需要修。

## 算法

复刻 Flyway 的 `ChecksumCalculator`：对文件**逐行**做 CRC32，行尾（`\\r\\n`/`\\r`/`\\n`）
不参与计算，首行若带 BOM 先去掉，最后取有符号 int32。
（该算法已对本项目 V8~V11 的四个文件实测复现，与库里读到的值**逐位相同**。）

## 用法

    # 默认：打印可直接管道给 mysql 的 4 条 UPDATE
    python scripts/flyway-checksum.py | mysql -uroot -p klearvoy_db

    # 只比对、不输出 SQL（连库读 checksum 逐条核对，不一致则退出码 1）
    python scripts/flyway-checksum.py --verify --user root --password xxx

    # 指定迁移目录（测试/变异用）
    python scripts/flyway-checksum.py --dir /path/to/db/migration

退出码：0 正常 / 1 有比对不一致或输入有误。
"""
from __future__ import annotations

import argparse
import glob
import os
import subprocess
import sys
import zlib

#: 需要维护 checksum 的版本（改过文件的那些迁移）。
DEFAULT_VERSIONS = (8, 9, 10, 11)
DEFAULT_DIR = os.path.join(
    "klearvoy-backend", "src", "main", "resources", "db", "migration"
)


def flyway_checksum(path: str) -> int:
    """复刻 Flyway 的 checksum 算法（见模块 docstring）。"""
    with open(path, "rb") as fh:
        text = fh.read().decode("utf-8")
    if text.startswith("\ufeff"):  # 首行 BOM 不算内容
        text = text[1:]
    # Java BufferedReader.readLine() 把 \r\n / \r / \n 都当行界；行尾不参与 CRC。
    lines = text.replace("\r\n", "\n").replace("\r", "\n").split("\n")
    if text.endswith(("\n", "\r")):  # 末尾换行不产生一个空行
        lines = lines[:-1]
    crc = 0
    for line in lines:
        crc = zlib.crc32(line.encode("utf-8"), crc)
    return crc - 2**32 if crc >= 2**31 else crc


def find_migration(base: str, version: int) -> str:
    matches = sorted(glob.glob(os.path.join(base, f"V{version}__*.sql")))
    if not matches:
        raise SystemExit(f"✗ 在 {base} 找不到 V{version}__*.sql")
    return matches[0]


def compute_all(base: str, versions) -> dict:
    return {v: flyway_checksum(find_migration(base, v)) for v in versions}


def print_updates(base: str, versions) -> None:
    for version, checksum in compute_all(base, versions).items():
        print(
            "UPDATE `flyway_schema_history` SET `checksum` = "
            f"{checksum} WHERE `version` = '{version}';"
        )


def read_db_checksums(args) -> dict:
    """连库读出 V8~V11 的 checksum（缺失的版本记 None）。"""
    versions = ",".join(f"'{v}'" for v in args.versions)
    sql = (
        "SELECT version, checksum FROM flyway_schema_history "
        f"WHERE version IN ({versions}) ORDER BY installed_rank;"
    )
    env = dict(os.environ)
    if args.password is not None:
        # 与 deploy/release.sh 一致：口令只经环境变量传，不落命令行。
        env["MYSQL_PWD"] = args.password
    cmd = [
        args.mysql,
        f"-h{args.host}",
        f"-P{args.port}",
        f"-u{args.user}",
        "-N",
        "-B",
        "-e",
        sql,
        args.database,
    ]
    try:
        out = subprocess.run(
            cmd, env=env, capture_output=True, text=True, check=True
        ).stdout
    except FileNotFoundError:
        raise SystemExit(f"✗ 找不到 mysql 客户端：{args.mysql}（用 --mysql 指定）")
    except subprocess.CalledProcessError as exc:
        raise SystemExit(f"✗ 查库失败：{exc.stderr.strip() or exc}")

    found = {}
    for line in out.splitlines():
        line = line.strip()
        if not line:
            continue
        version, _, checksum = line.partition("\t")
        found[version.strip()] = None if checksum.strip() in ("", "NULL") else int(checksum)
    return found


def verify(args) -> int:
    expected = compute_all(args.dir, args.versions)
    actual = read_db_checksums(args)
    bad = 0
    for version in args.versions:
        want = expected[version]
        got = actual.get(str(version))
        if got is None:
            print(f"  ? V{version}: 库里没有该版本（未应用？）—— 期望 {want}")
            continue
        if got == want:
            print(f"  ok V{version}: {got}")
        else:
            bad += 1
            print(f"  FAIL V{version}: 库里 {got} ≠ 文件 {want}（需要 UPDATE）")
    if bad:
        print(f"\n✗ {bad} 个版本 checksum 不一致 —— 跑本脚本（不带 --verify）生成 UPDATE 后执行。")
        return 1
    print("\n✓ 库里的 V8~V11 checksum 与当前文件全部一致。")
    return 0


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(
        description="Flyway 迁移文件 checksum 计算/比对（只针对已应用过 V8~V11 的库）"
    )
    parser.add_argument("--dir", default=DEFAULT_DIR, help="迁移目录")
    parser.add_argument(
        "--verify",
        action="store_true",
        help="只连库比对、不输出 SQL（不一致退出码 1）",
    )
    parser.add_argument(
        "--versions",
        default=",".join(str(v) for v in DEFAULT_VERSIONS),
        help="要处理的版本号，逗号分隔（默认 8,9,10,11）",
    )
    parser.add_argument("--mysql", default="mysql", help="mysql 客户端路径")
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", default="3306")
    parser.add_argument("--user", default="root")
    parser.add_argument("--password", default=None, help="只经 MYSQL_PWD 传递，不落命令行")
    parser.add_argument("--database", default="klearvoy_db")
    args = parser.parse_args(argv)
    args.versions = tuple(int(x) for x in args.versions.split(",") if x.strip())

    if not os.path.isdir(args.dir):
        raise SystemExit(f"✗ 迁移目录不存在：{args.dir}")

    if args.verify:
        return verify(args)

    print_updates(args.dir, args.versions)
    return 0


if __name__ == "__main__":
    sys.exit(main())
