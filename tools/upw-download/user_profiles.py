"""Private UPW user index. Publish only the file digest and coverage counts."""
import hashlib
import json
import sqlite3
import sys
from collections import Counter, defaultdict
from contextlib import closing
from pathlib import Path

from lifecycle import WALLET_FILES, card_snapshot
from segments import segment_rows

sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'upw-daily-pipeline'))
import backfill_wallet_history as wallet


def save_profiles(daily, end, summary, db_path):
    root = WALLET_FILES.parent
    sources = wallet.layout.relationship_files(root)
    if len(sources) != 1:
        raise ValueError('需要唯一的代理关系底表')
    mapping, _, _ = wallet.load_configuration(wallet.layout.mapping_workbook(root))
    population = wallet.resolve_population(sources[0],mapping).fillna('')
    # Tuple fields: UID, registration day, BD, agent, match, card, segments, spend days, applications.
    users = {}
    for r in population.itertuples():
        uid = r.user_uid
        if r.registered_at.date() > end:
            continue
        if not uid.isascii() or not uid.isdecimal():
            raise ValueError('代理关系 UID 格式异常')
        source = 'parent' if r.parent_bd else 'master' if r.master_bd else 'unmapped'
        if r.bd and r.bd != (r.parent_bd or r.master_bd):
            source = 'exception'
        if uid in users:
            raise ValueError("重复归属，请检查代理配置")
        users[uid] = [uid,str(r.registered_at.date()),r.bd,r.agent,source]
    with closing(sqlite3.connect(db_path.as_uri()+'?mode=ro',uri=True)) as db:
        for uid,reg in db.execute('select uid,registered_at from registrations'):
            if reg[:10]<=str(end):
                users.setdefault(uid,[uid,reg[:10],'','','missing'])
        coverage = [d for d, in db.execute("select day from coverage where source='applications' and day<=? order by day",(str(end),))]
        apps = defaultdict(list)
        for uid,applied,status,updated in db.execute('select uid,applied_at,status,updated_at from applications order by applied_at'):
            if applied[:10]<=str(end):
                apps[uid].append([applied[:10],status if updated[:10]<=str(end) else '—'])
    cards = card_snapshot(end,Path.home()/'Downloads')
    history = defaultdict(list)
    for d,item in sorted(daily.items()):
        for uid,times in item['users'].items():
            history[uid].append([str(d),len(times),float(item['amounts'][uid])])
    tags = defaultdict(list)
    for i,group in enumerate(segment_rows(daily,end)):
        for row in group:
            tags[row[0]].append(i)
    for uid in sorted(set(history)|set(apps)|set(cards or {})):
        users.setdefault(uid,[uid,'','','','missing'])
    rows = []
    for uid,base in users.items():
        rows.append(base+[cards.get(uid,0) if cards is not None else None,tags.get(uid,[]),history.get(uid,[]),apps.get(uid,[])])
    rows.sort(key=lambda r: (bool(r[6]),sum(x[2] for x in r[7]),r[1],r[0]),reverse=True)
    payload = json.dumps(dict(end=str(end),applicationDays=coverage,rows=rows),ensure_ascii=False,allow_nan=False,separators=(',',':')).encode()
    folder=db_path.parent/'UPW用户分群'
    folder.mkdir(mode=0o700,exist_ok=True)
    path=folder/f'UPW-360-{end}.json'
    tmp=path.with_suffix('.tmp')
    tmp.write_bytes(payload)
    tmp.chmod(0o600)
    tmp.replace(path)
    summary['profiles']=dict(batch=hashlib.sha256(payload).hexdigest(),count=len(rows),matched=sum(bool(r[2]) for r in rows))
    print('Profiles',len(rows),'sources',Counter(r[4] for r in rows),'payers',len(history),'payer sources',Counter(users[u][4] for u in history),'card users',len(cards or {}),'application users',len(apps))
