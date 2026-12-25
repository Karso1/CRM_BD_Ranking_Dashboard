import sys
import unittest
from datetime import date, timedelta
from pathlib import Path

sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'tools/upw-download'))
from segments import segment_rows


class SegmentTest(unittest.TestCase):
    def test_boundaries(self):
        end=date(2026,12,24)
        days={end-timedelta(days=i):dict(users={},amounts={}) for i in range(60)}
        def add(age,uid,n,total):
            day=days[end-timedelta(days=age)]
            day['users'][uid]=[None]*n
            day['amounts'][uid]=total
        add(13,'01',3,30)
        add(7,'02',4,20)
        add(6,'02',2,10)
        add(31,'03',1,10)
        add(0,'03',1,30)
        add(30,'04',1,10)
        add(0,'04',1,30)
        groups=segment_rows(days,end)
        self.assertEqual([[r[0] for r in g] for g in groups],[['01'],['02'],['02'],['01','02','03','04'],['03']])
        self.assertEqual(groups[4][0][-1],30)
        days.pop(end)
        with self.assertRaises(ValueError):
            segment_rows(days,end)
