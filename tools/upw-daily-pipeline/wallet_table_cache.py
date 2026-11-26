"""Private content-addressed cache for raw string tables; never executes data."""
from __future__ import annotations
import gzip
import hashlib
import json
import os
from pathlib import Path
import tempfile
import pandas as pd
import openpyxl


class TableReadCache:
    def __init__(self, directory: Path, parser_source: Path, *, refresh: bool = False):
        self.directory = directory
        self.refresh = refresh
        self.hits = self.misses = self.repairs = 0
        self.version = ':'.join([self.digest(Path(__file__)), self.digest(parser_source), pd.__version__, openpyxl.__version__])

    @staticmethod
    def digest(path: Path) -> str:
        digest = hashlib.sha256()
        with path.open('rb') as stream:
            for chunk in iter(lambda: stream.read(1024 * 1024), b''):
                digest.update(chunk)
        return digest.hexdigest()

    def read(self, path: Path, loader, *, kind: str = 'table') -> pd.DataFrame:
        source_hash = self.digest(path)
        signature = json.dumps([self.version, source_hash, path.suffix.lower(), kind])
        key = hashlib.sha256(signature.encode()).hexdigest()
        target = self.directory / f'{key}.json.gz'
        if not self.refresh:
            try:
                with gzip.open(target, 'rt', encoding='utf-8') as stream:
                    envelope = json.load(stream)
                payload = envelope['payload']
                if envelope['key'] != key or hashlib.sha256(payload.encode()).hexdigest() != envelope['sha256']:
                    raise ValueError('checksum mismatch')
                saved = json.loads(payload)
                columns, rows, index, dtypes = saved['columns'], saved['data'], saved['index'], saved['dtypes']
                if (not isinstance(columns, list) or not all(isinstance(c,str) for c in columns)
                    or not isinstance(dtypes,list) or len(dtypes)!=len(columns) or not all(d in {'object','str','string'} for d in dtypes)
                    or not isinstance(rows,list) or not isinstance(index,list) or len(rows)!=len(index) or not all(type(i) is int for i in index)
                    or not all(isinstance(row,list) and len(row)==len(columns) and all(v is None or isinstance(v,str) for v in row) for row in rows)):
                    raise ValueError('invalid cached table')
                frame = pd.concat([pd.Series([float('nan') if row[i] is None else row[i] for row in rows], index=index, dtype=dtypes[i]) for i in range(len(columns))], axis=1) if columns else pd.DataFrame(index=index)
                frame.columns = columns
                if self.digest(path) != source_hash:
                    raise RuntimeError(f'读取期间源文件发生变化：{path.name}，请重新运行。')
                self.hits += 1
                return frame
            except FileNotFoundError:
                pass
            except (OSError,ValueError,KeyError,TypeError,EOFError):
                self.repairs += 1
                print(f'UPW 文件缓存失效，重新读取：{path.name}', flush=True)
        self.misses += 1
        frame = loader(path)
        if self.digest(path) != source_hash:
            raise RuntimeError(f'读取期间源文件发生变化：{path.name}，请重新运行。')
        payload = json.dumps({'columns':list(frame.columns),'index':[int(i) for i in frame.index],
            'dtypes':[str(d) for d in frame.dtypes], 'data':frame.astype(object).where(frame.notna(),None).values.tolist()},ensure_ascii=False,allow_nan=False,separators=(',',':'))
        content = json.dumps({'key':key,'payload':payload,'sha256':hashlib.sha256(payload.encode()).hexdigest()},ensure_ascii=False)
        temporary = None
        try:
            self.directory.mkdir(parents=True, exist_ok=True, mode=0o700)
            fd, temporary = tempfile.mkstemp(prefix='.wallet-table-', dir=self.directory)
            os.close(fd)
            with gzip.open(temporary,'wt',encoding='utf-8',compresslevel=3) as stream:
                stream.write(content)
            os.replace(temporary,target)
        except OSError as error:
            print(f'UPW 缓存未写入，继续使用原始读取结果：{type(error).__name__}',flush=True)
        finally:
            if temporary is not None:
                Path(temporary).unlink(missing_ok=True)
        return frame
