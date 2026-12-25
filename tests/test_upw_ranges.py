from datetime import date, timedelta
from decimal import Decimal
from pathlib import Path
import sys
import unittest

sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'tools/upw-download'))
from staging_crm import date_ranges


class RangeTest(unittest.TestCase):
    def test_every_window(self):
        first=date(2026,11,1)
        days=[first+timedelta(days=i) for i in range(60)]
        daily={d:dict(users={str(i%5):[1,2,3],'repeat':[1]},
                      amounts={str(i%5):Decimal('3.20'),'repeat':Decimal('1.10')})
               for i,d in enumerate(days)}
        ranges=date_ranges(daily)
        self.assertEqual(len(ranges),1830)
        for start,d in enumerate(days):
            for stop in range(start,60):
                n=stop-start+1
                row=ranges[f'{d}/{days[stop]}']
                self.assertEqual(row['orders'],4*n)
                self.assertEqual(row['users'],1+min(n,5))
                self.assertEqual(row['amount'],float(Decimal('4.30')*n))
                self.assertEqual(sum(row['frequency']),row['users'])
                self.assertEqual('previous' in row,start>=n)
                if start>=n:
                    self.assertEqual(row['both'],1+min(5,max(0,2*n-5)))
                    self.assertEqual(row['review'],row['paused'])
        daily.pop(days[10])
        with self.assertRaises(ValueError):
            date_ranges(daily)
