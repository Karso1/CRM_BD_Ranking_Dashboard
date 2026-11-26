#!/usr/bin/env python3
"""Move the two real data directories into the Desktop operations console."""
from __future__ import annotations
import argparse
from contextlib import ExitStack
from datetime import datetime
import fcntl
import hashlib
import json
import os
from pathlib import Path
import sys

ROOT=Path(__file__).resolve().parents[2]


def digest(path: Path) -> str:
    value=hashlib.sha256()
    with path.open('rb') as stream:
        for chunk in iter(lambda:stream.read(1024*1024),b''):value.update(chunk)
    return value.hexdigest()


def inventory(root: Path) -> dict:
    files={}; links={}; directories=[]
    for path in sorted(root.rglob('*')):
        if path.name=='.DS_Store':continue
        relative=str(path.relative_to(root))
        if path.is_symlink():links[relative]=os.readlink(path)
        elif path.is_file():files[relative]=digest(path)
        elif path.is_dir():directories.append(relative)
    return dict(files=files,links=links,directories=directories)


def rewrite_json(value, replacements):
    if isinstance(value,str):
        for old,new in replacements:value=value.replace(old,new)
        return value
    if isinstance(value,list):return [rewrite_json(v,replacements) for v in value]
    if isinstance(value,dict):return {k:rewrite_json(v,replacements) for k,v in value.items()}
    return value


def migrate(repo: Path, desktop: Path) -> dict:
    destination=desktop/'UPay每日数据操作台/02-原始数据'
    pairs=[(desktop/'upay'/f'{p}每日数据',destination/f'{p}每日数据') for p in ('UPB','UPW')]
    internal=repo/'tools/daily-operations/03-原始数据'
    # Refuse ambiguous partial moves or unrelated links before changing anything.
    for source,target in pairs:
        if source.is_symlink() or not source.is_dir():raise ValueError(f'原目录不是实际文件夹：{source}')
        if not target.is_symlink() or target.resolve()!=source.resolve():raise ValueError(f'目标必须是指向该原目录的旧链接：{target}')
        link=internal/source.name
        if not link.is_symlink() or link.resolve()!=source.resolve():raise ValueError(f'程序原始数据引用不匹配：{link}')
        if source.stat().st_dev!=target.parent.stat().st_dev:raise ValueError('本迁移要求同一磁盘，已停止。')
    stamp=datetime.now().strftime('%Y%m%d-%H%M%S-%f')
    backup=repo/'outputs/operations/raw-data-migration'/stamp
    backup.mkdir(parents=True,mode=0o700)
    before={source.name:inventory(source) for source,_ in pairs}
    (backup/'before.json').write_text(json.dumps(before,ensure_ascii=False,indent=2),encoding='utf-8')
    replacements=[(str(a),str(b)) for a,b in pairs]
    # Only active manifests/configuration are rewritten; old audit logs and
    # business CSV/Excel files remain byte-for-byte unchanged.
    candidates=set()
    for platform in ('upb','upw'):
        state=repo/f'tools/{platform}-download/.local'
        candidates.update(state.glob('*.json'))
        candidates.update((repo/f'tools/{platform}-daily-pipeline').glob('sync*.local.json'))
    originals=[]; moves=[]; removed=[]; relinked=[]
    report={'status':'running','started_at':datetime.now().astimezone().isoformat(),
        'moves':[{'from':str(a),'to':str(b)} for a,b in pairs],
        'internal_references':{str(internal/a.name):os.readlink(internal/a.name) for a,_ in pairs},
        'file_counts':{name:len(value['files']) for name,value in before.items()},'changed_active_files':[]}
    journal=backup/'migration.json'
    def save_report():journal.write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf-8')
    save_report()
    try:
        for source,target in pairs:
            for path in (source/(source.name[:3].lower()+'-daily-pipeline')).glob('*'):
                if path.is_file() and not path.is_symlink() and path.suffix in {'.json','.py','.command'}:
                    candidates.add(path)
            removed.append((target,os.readlink(target)))
            target.unlink() # Remove the old link only, never its target.
            source.rename(target)
            moves.append((source,target))
            report.setdefault('moved',[]).append(str(target));save_report()
        # Translate candidate locations inside the folders that have just moved.
        translated=[]
        for path in sorted(candidates):
            actual=path
            for source,target in pairs:
                if path.is_relative_to(source):actual=target/path.relative_to(source)
            if actual.is_symlink():raise ValueError(f'活动配置不能是链接：{actual}')
            raw=actual.read_bytes()
            if actual.suffix=='.json':
                value=json.loads(raw.decode('utf-8')); rewritten=rewrite_json(value,replacements)
                if rewritten==value:continue
                updated=(json.dumps(rewritten,ensure_ascii=False,indent=2)+'\n').encode('utf-8')
            else:
                text=raw.decode('utf-8'); revised=text
                for old,new in replacements:revised=revised.replace(old,new)
                if text==revised:continue
                updated=revised.encode('utf-8')
            saved=backup/f'active-{len(originals):03d}.bin';saved.write_bytes(raw);saved.chmod(0o600)
            originals.append((actual,raw))
            report['changed_active_files'].append({'path':str(actual),'backup':str(saved)})
            save_report()
            actual.write_bytes(updated)
            translated.append(actual)
            for _,target in pairs:
                if actual.is_relative_to(target):before[target.name]['files'][str(actual.relative_to(target))]=digest(actual)
        for source,target in pairs:
            link=internal/source.name
            relinked.append((link,os.readlink(link)))
            link.unlink();link.symlink_to(target,target_is_directory=True)
        for source,target in pairs:
            if target.is_symlink() or not target.is_dir() or source.exists() or source.is_symlink():raise RuntimeError('迁移后目录类型异常')
            if inventory(target)!=before[source.name]:raise RuntimeError(f'{target.name} 迁移前后文件校验不一致')
            if (internal/source.name).resolve()!=target.resolve():raise RuntimeError('程序引用校验失败')
        report.update(status='verified',completed_at=datetime.now().astimezone().isoformat())
        save_report()
        return report
    except BaseException as error:
        errors=[]
        for path,raw in reversed(originals):
            try:path.write_bytes(raw)
            except OSError as e:errors.append(str(e))
        for link,old_target in reversed(relinked):
            try:link.unlink(missing_ok=True);link.symlink_to(old_target,target_is_directory=True)
            except OSError as e:errors.append(str(e))
        for source,target in reversed(moves):
            try:target.rename(source)
            except OSError as e:errors.append(str(e))
        for target,old_target in removed:
            try:
                if not target.exists() and not target.is_symlink():target.symlink_to(old_target,target_is_directory=True)
            except OSError as e:errors.append(str(e))
        report.update(status='rollback_incomplete' if errors else 'rolled_back',error=str(error),rollback_errors=errors)
        save_report()
        raise


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--apply',action='store_true',help='执行已授权的实际目录迁移；默认仅列出位置。')
    args=parser.parse_args()
    desktop=Path.home()/'Desktop'
    if not args.apply:
        print('将移动两个实际文件夹，从 Desktop/upay 到 Desktop/UPay每日数据操作台/02-原始数据。')
        return
    os.umask(0o077)
    with ExitStack() as stack:
        for path in [ROOT/'tools/upb-download/.local/download.lock',ROOT/'tools/upw-download/.local/download.lock',
                     ROOT/'tools/daily-operations/.production.lock',ROOT/'tools/daily-operations/.staging.lock']:
            path.parent.mkdir(parents=True,exist_ok=True)
            handle=stack.enter_context(path.open('a'))
            try:fcntl.flock(handle,fcntl.LOCK_EX|fcntl.LOCK_NB)
            except BlockingIOError:raise RuntimeError('下载或数据更新仍在运行，迁移未执行；请等待完成。') from None
        report=migrate(ROOT,desktop)
        print(json.dumps({k:report[k] for k in ('status','moves','file_counts')},ensure_ascii=False,indent=2))
        print('活动记录更新：',len(report['changed_active_files']))


if __name__=='__main__':
    try:main()
    except (OSError,ValueError,RuntimeError) as error:
        print(f'迁移未完成：{error}',file=sys.stderr);raise SystemExit(1)
