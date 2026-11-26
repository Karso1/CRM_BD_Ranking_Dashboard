#!/usr/bin/env python3
"""Reorganize UPW files without changing contents, names or version times."""
from __future__ import annotations
import argparse
from contextlib import ExitStack
from datetime import datetime
import fcntl
import json
from pathlib import Path
import re
import shutil
import sys

ROOT=Path(__file__).resolve().parents[2]
sys.path.insert(0,str(ROOT/'tools/upw-daily-pipeline'))
import backfill_wallet_history as wallet
import wallet_data_layout as layout
from migrate_raw_data import digest


def organize(data: Path, backup: Path) -> dict:
    if layout.organized(data):raise ValueError('UPW 已经分类，未重复整理。')
    relation,cards,transactions=wallet.source_files(data)
    mapping=layout.mapping_workbook(data)
    if not mapping.is_file():raise ValueError('找不到关系与目标配置表，整理未执行。')
    plan=[(relation,data/layout.RELATIONSHIPS/relation.name),(cards,data/layout.CARDS/cards.name),
          (mapping,data/layout.CONFIGURATION/mapping.name)]
    updates=layout.relationship_updates(data)
    if updates.exists():plan.append((updates,data/layout.RELATIONSHIPS/updates.name))
    for path in transactions:
        frame=wallet.read_table(path)
        parsed=wallet.parse_datetime(frame['交易提交时间']).dropna()
        if parsed.empty:raise ValueError(f'{path.name} 没有可识别交易日期，整理未执行。')
        first,last=parsed.min().date(),parsed.max().date()
        daily=re.fullmatch(r'三方金融卡-交易记录-(\d{4}-\d{2}-\d{2})-part\d+\.csv',path.name)
        if daily and str(first)==str(last)==daily.group(1):
            folder=data/layout.TRANSACTIONS/'每日自动下载'/str(first)[:7]
        else:
            label=str(first)[:7] if str(first)[:7]==str(last)[:7] else f'{first}至{last}'
            folder=data/layout.TRANSACTIONS/'历史导出'/label
        plan.append((path,folder/path.name))
    known={a for a,_ in plan}
    unknown=[p.name for p in data.iterdir() if p.is_file() and p.name!='.DS_Store' and p not in known]
    if unknown:raise ValueError(f'发现未分类文件，请先核对：{unknown}')
    before={str(a):{'sha256':digest(a),'mtime_ns':a.stat().st_mtime_ns} for a,_ in plan}
    if len({b for _,b in plan})!=len(plan) or any(b.exists() for _,b in plan):raise ValueError('目标文件冲突，未整理。')
    backup.mkdir(parents=True,exist_ok=False,mode=0o700)
    report={'status':'planned','files':[{'from':str(a),'to':str(b),**before[str(a)]} for a,b in plan]}
    journal=backup/'migration.json'
    def save():journal.write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf-8')
    save();moved=[];created=[]
    try:
        for name in layout.CATEGORIES:
            directory=data/name;directory.mkdir();created.append(directory)
        for source,target in plan:
            target.parent.mkdir(parents=True,exist_ok=True)
            source.rename(target);moved.append((source,target))
        for source,target in moved:
            original=before[str(source)]
            if target.is_symlink() or digest(target)!=original['sha256'] or target.stat().st_mtime_ns!=original['mtime_ns']:
                raise RuntimeError(f'{target.name} 内容或版本时间校验失败。')
        report.update(status='verified',completed_at=datetime.now().astimezone().isoformat());save()
        return report
    except BaseException as error:
        for source,target in reversed(moved):target.rename(source)
        for directory in reversed(created):
            for child in sorted(directory.rglob('*'),key=lambda p:len(p.parts),reverse=True):
                if child.is_dir():child.rmdir()
            directory.rmdir()
        report.update(status='rolled_back',error=str(error));save()
        raise


def main():
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('--apply',action='store_true');args=parser.parse_args()
    if not args.apply:print('将 UPW total data 分类为交易数据、用户卡片、代理关系、关系与目标；不改文件内容。');return
    with ExitStack() as stack:
        for name in ['tools/upw-download/.local/download.lock','tools/daily-operations/.production.lock','tools/daily-operations/.staging.lock']:
            handle=stack.enter_context((ROOT/name).open('a'))
            try:fcntl.flock(handle,fcntl.LOCK_EX|fcntl.LOCK_NB)
            except BlockingIOError:raise RuntimeError('下载或更新正在运行，整理未执行。') from None
        data=(ROOT/'tools/daily-operations/03-原始数据/UPW每日数据/total data').resolve(strict=True)
        stamp=datetime.now().strftime('%Y%m%d-%H%M%S-%f')
        backup=ROOT/'outputs/operations/upw-layout-migration'/stamp
        result=organize(data,backup)
        # Existing legacy local commands also receive the structured reader.
        legacy=data.parent/'upw-daily-pipeline'
        for name in ['backfill_wallet_history.py','wallet_table_cache.py','wallet_data_layout.py']:
            target=legacy/name
            if target.exists():shutil.copy2(target,backup/('legacy-'+name))
            shutil.copy2(ROOT/'tools/upw-daily-pipeline'/name,target)
        guide=data/'00-目录说明.txt'
        guide.write_text('UPW 原始数据\n\n01-交易数据：每日自动下载按月份存放；早期跨月原件放在历史导出日期范围目录，不拆分、不改原始内容。\n02-用户卡片：只保留当前成功卡片快照，导入时自动备份替换。\n03-代理关系：历史底表与代理关系增量；增量由导入程序维护。\n04-关系与目标：代理关系及月份目标.xlsx，需要调整 BD/目标时修改。\n\n每天通过操作中心导入，新交易将自动归入对应月份，不需要手动移动。\n',encoding='utf-8')
        print(json.dumps({'status':result['status'],'files_verified':len(result['files']),'location':str(data)},ensure_ascii=False))


if __name__=='__main__':
    try:main()
    except (OSError,ValueError,RuntimeError) as error:print(f'整理未完成：{error}',file=sys.stderr);raise SystemExit(1)
