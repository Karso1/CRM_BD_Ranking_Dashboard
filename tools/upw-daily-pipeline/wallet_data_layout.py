"""One UPW raw-data layout for calculation, import and coverage discovery.

Legacy flat folders stay readable; organized folders use explicit categories.
"""
from pathlib import Path

TRANSACTIONS='01-交易数据'
CARDS='02-用户卡片'
RELATIONSHIPS='03-代理关系'
CONFIGURATION='04-关系与目标'
CATEGORIES=(TRANSACTIONS,CARDS,RELATIONSHIPS,CONFIGURATION)


def organized(data: Path) -> bool:
    return (data/TRANSACTIONS).is_dir()


def category(data: Path,name: str) -> Path:
    return data/name if organized(data) else data


def tables(folder: Path, *, recursive: bool=False) -> list[Path]:
    paths=folder.rglob('*') if recursive else folder.iterdir()
    return [p for p in paths if p.is_file() and p.suffix.lower() in {'.csv','.xlsx'}
            and not any(part.startswith(('.', '~$')) for part in p.relative_to(folder).parts)]


def cards_files(data: Path) -> list[Path]:
    return [p for p in tables(category(data,CARDS)) if '用户卡片' in p.name]


def relationship_files(data: Path) -> list[Path]:
    return [p for p in tables(category(data,RELATIONSHIPS)) if '代理关系查询' in p.name]


def transaction_candidates(data: Path) -> list[Path]:
    return tables(category(data,TRANSACTIONS),recursive=organized(data))


def relationship_updates(data: Path) -> Path:
    return category(data,RELATIONSHIPS)/'代理关系增量.jsonl'


def mapping_workbook(data: Path) -> Path:
    return category(data,CONFIGURATION)/'代理关系及月份目标.xlsx'


def new_cards(data: Path) -> Path:
    return category(data,CARDS)/'金融卡三方 - 用户卡片最新.csv'


def transaction_destination(data: Path,day,index: int) -> Path:
    folder=category(data,TRANSACTIONS)
    if organized(data):folder=folder/'每日自动下载'/str(day)[:7]
    return folder/f'三方金融卡-交易记录-{day}-part{index:02d}.csv'
