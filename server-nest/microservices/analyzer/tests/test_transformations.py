import unittest

import os
import sys

sys.path.append(os.path.join(os.path.dirname(__file__), '..'))

from inspect import getmembers, isfunction
from model import transformation

import classification.datagen as datagen

class TestTransformation(unittest.TestCase):
    def test_len_invariance(self):

        data_a = datagen.gaussian_noise(7000,0,3)
        data_b = datagen.gaussian_noise(1000,10,7)

        import numpy as np
        data = np.concatenate((data_a, data_a, data_a, data_b, data_a))
        all_functions = getmembers(transformation, isfunction)

        for fc in all_functions:
            #print(fc[0])
            result = fc[1](data)
            if type(result) == np.ndarray or type(result) == list:
                self.assertTrue(len(result)==len(data), f"{fc[0]}: len(transformed) [{len(result)}] != len(original) [{len(data)}]")
            else:
                print("NOT ARRAY: ", fc[0])

if __name__ == '__main__':
    unittest.main()
