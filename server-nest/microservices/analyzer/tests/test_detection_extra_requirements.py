import unittest

import sys, os
sys.path.append(os.path.join(os.path.dirname(__file__), '..'))

import numpy as np
import controller_detection

class TestNanHandling(unittest.TestCase):

    def test_nan_not_reported_basic(self):
        # issue #2630
        base = np.ones((3000))
        empty = [np.nan for i in range(1000)]
        data = np.concatenate((base, empty, base))
        labels, cls = controller_detection.detection_pipeline(data)
        self.assertTrue(sum(labels)==0)

    def test_nan_not_reported_delta(self):
        base = np.ones((3000))
        empty = [np.nan for i in range(1000)]
        data = np.concatenate((base, empty, np.multiply(base,2)))
        labels, cls = controller_detection.detection_pipeline(data)
        self.assertTrue(sum(labels)==0)

if __name__ == '__main__':
    unittest.main()
